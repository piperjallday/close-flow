import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { pullLiveMatchesForZipDrip } from "@/lib/zipDripEngine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { leadId, city, state, zipCodesRaw } = await request.json();
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required" }, { status: 400 });
    }

    const supabase = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: lead } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .maybeSingle();
    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const cleanCity = String(city || "").trim();
    const cleanState = String(state || "").trim().toUpperCase();
    const cleanZips = String(zipCodesRaw || "")
      .split(/[,\s]+/)
      .map((z) => z.trim())
      .filter((z) => /^\d{5}$/.test(z));

    const cityStateQueries =
      cleanCity && cleanState ? [`${cleanCity}, ${cleanState}`] : [];

    if (cleanZips.length === 0 && cityStateQueries.length === 0) {
      return NextResponse.json(
        { error: "Please enter a City & State or at least one 5-digit ZIP code." },
        { status: 400 }
      );
    }

    const qd = (lead.qualification_data || {}) as Record<string, any>;
    const zd = (qd.zip_drip || {}) as Record<string, any>;
    const wantLand = (zd.keywords || []).some((k: string) => /land/i.test(k));

    const matches = await pullLiveMatchesForZipDrip({
      supabase,
      tenantId: lead.tenant_id,
      zipCodes: cleanZips,
      cityStateQueries,
      maxPrice: Number(zd.maxPrice || 0) || undefined,
      minBeds: Number(zd.minBeds || 0) || undefined,
      minBaths: Number(zd.minBaths || 0) || undefined,
      sortCheapest: Boolean(zd.sortCheapest),
      wantLand,
      limit: 16,
    });

    // Derive discovered ZIP codes from returned city/state matches so future drips know their ZIPs too
    const discoveredZips = Array.from(
      new Set([
        ...cleanZips,
        ...matches.map((m) => m.zipCode).filter((z) => /^\d{5}$/.test(z)),
      ])
    ).slice(0, 6);

    const nowIso = new Date().toISOString();
    const nextTowns =
      cityStateQueries.length > 0 ? cityStateQueries : zd.towns || [];

    const updatedZd = {
      ...zd,
      enabled: true,
      confirmed: true,
      confirmedAt: nowIso,
      towns: nextTowns,
      zipCodes: discoveredZips,
      cityStateQueries,
      cachedMatches: matches,
      lastPulledAt: nowIso,
    };

    await supabase
      .from("leads")
      .update({
        location: cityStateQueries[0] || `ZIP ${discoveredZips.join(", ")}`,
        qualification_data: {
          ...qd,
          location: cityStateQueries[0] || `ZIP ${discoveredZips.join(", ")}`,
          zip_drip: updatedZd,
        },
        last_activity_label: `Updated Search Area (${cityStateQueries[0] || discoveredZips.join(", ")})`,
        last_activity_at: nowIso,
      })
      .eq("id", lead.id);

    await supabase.from("lead_messages").insert([
      {
        lead_id: lead.id,
        direction: "INBOUND",
        body: `[Link Opened] Lead updated home search area to ${
          cityStateQueries[0] || `ZIPs ${discoveredZips.join(", ")}`
        }`,
      },
    ]);

    return NextResponse.json({
      ok: true,
      matches,
      zipCodes: discoveredZips,
      towns: nextTowns,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Could not update search area" },
      { status: 500 }
    );
  }
}