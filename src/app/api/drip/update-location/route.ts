import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { pullLiveMatchesForZipDrip, isLandDrip } from "@/lib/zipDripEngine";
import {
  licensedStatesFromTenant,
  evaluateLicensedStateGuard,
  applyLicensedGuardToZipDrip,
  buildLocationConfirmationMessage,
  ensureLicensedStateTask,
} from "@/lib/licensedStateGuard";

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
    const wantLand = isLandDrip(zd);

    // Licensed-state guardrail for area changes made from the match page.
    const { data: tenant } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", lead.tenant_id)
      .maybeSingle();
    const licensedStates = licensedStatesFromTenant(tenant);
    const guard = evaluateLicensedStateGuard({
      licensedStates,
      zipDrip: { zipCodes: cleanZips, cityStateQueries },
    });
    if (guard.status === "out-of-area") {
      const flaggedZd = {
        ...applyLicensedGuardToZipDrip(
          { ...zd, zipCodes: cleanZips, cityStateQueries },
          guard
        ),
        confirmationSentAt: zd.confirmationSentAt || new Date().toISOString(),
      };
      await supabase
        .from("leads")
        .update({
          qualification_data: { ...qd, zip_drip: flaggedZd },
        })
        .eq("id", lead.id);
      await ensureLicensedStateTask(supabase, {
        tenantId: lead.tenant_id,
        lead,
        detectedState: guard.outStates[0],
        licensedStates,
        stage: "confirmation-sent",
      });
      return NextResponse.json({
        ok: false,
        blocked: true,
        matches: [],
        zipCodes: cleanZips,
        towns: cityStateQueries,
        error: buildLocationConfirmationMessage({
          detectedState: guard.outStates[0],
          licensedStates,
        }),
      });
    }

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
      wantLand,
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