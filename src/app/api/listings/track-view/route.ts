import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function getAdminDb() {
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
  }
  return null;
}

// POST /api/listings/track-view -> Public landing page view counter
export async function POST(req: NextRequest) {
  try {
    const ua = (req.headers.get("user-agent") || "").toLowerCase();
    if (/bot|crawler|spider|facebookexternalhit|preview|headless/i.test(ua)) {
      return NextResponse.json({ ok: true, skipped: "bot" });
    }

    const body = await req.json().catch(() => ({}));
    const listingId = String(body.listingId || "").trim();
    if (!listingId) {
      return NextResponse.json({ error: "Missing listingId" }, { status: 400 });
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ ok: false }, { status: 200 });
    }

    const { data: row } = await db
      .from("listings")
      .select("id, views_count")
      .eq("id", listingId)
      .maybeSingle();

    if (!row) {
      return NextResponse.json({ ok: false }, { status: 404 });
    }

    const nextViews = Number(row.views_count || 0) + 1;
    await db
      .from("listings")
      .update({ views_count: nextViews })
      .eq("id", listingId);

    return NextResponse.json({ ok: true, viewsCount: nextViews });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

// GET /api/listings/track-view -> Syncs live Views (Page Views + Meta Ad Impressions) & Leads per listing
export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = getAdminDb() || supabase;

    let tenantId = "";
    const { data: profile } = await db
      .from("users")
      .select("tenant_id")
      .eq("id", user.id)
      .maybeSingle();
    tenantId = profile?.tenant_id || "";

    if (!tenantId && user.email) {
      const { data: byEmail } = await db
        .from("users")
        .select("tenant_id")
        .eq("email", user.email)
        .maybeSingle();
      tenantId = byEmail?.tenant_id || "";
    }

    if (!tenantId) {
      return NextResponse.json({ stats: {} });
    }

    const [
      { data: listings },
      { data: leads },
      { data: campaigns },
      { data: tenant },
    ] = await Promise.all([
      db
        .from("listings")
        .select("id, address, slug, views_count, leads_count")
        .eq("tenant_id", tenantId),
      db
        .from("leads")
        .select("id, location, source, notes, qualification_data")
        .eq("tenant_id", tenantId),
      db
        .from("ad_campaigns")
        .select(
          "id, listing_id, name, meta_campaign_id, meta_form_id, impressions_count, leads_count"
        )
        .eq("tenant_id", tenantId),
      db
        .from("tenants")
        .select("meta_access_token")
        .eq("id", tenantId)
        .maybeSingle(),
    ]);

    const metaToken =
      tenant?.meta_access_token || process.env.META_SYSTEM_USER_TOKEN || "";

    // Pull live Meta impressions & leads for any campaign linked to a listing
    const campaignMetrics: Record<
      string,
      { impressions: number; leads: number; formId?: string | null }
    > = {};

    await Promise.all(
      (campaigns || []).map(async (camp: any) => {
        let imp = Number(camp.impressions_count || 0);
        let lds = Number(camp.leads_count || 0);

        if (camp.meta_campaign_id && metaToken) {
          try {
            const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(
              String(camp.meta_campaign_id)
            )}?fields=${encodeURIComponent(
              "insights.date_preset(maximum){impressions,actions}"
            )}&access_token=${encodeURIComponent(metaToken)}`;
            const r = await fetch(url, { cache: "no-store" });
            const j = await r.json().catch(() => ({}));
            const row = j?.insights?.data?.[0];
            if (row) {
              imp = Math.max(imp, Number(row.impressions || 0));
              if (Array.isArray(row.actions)) {
                const leadAct = row.actions.find(
                  (a: any) =>
                    a?.action_type === "lead" ||
                    a?.action_type === "onsite_conversion.lead_grouped"
                );
                if (leadAct) {
                  lds = Math.max(lds, Number(leadAct.value || 0));
                }
              }
            }
          } catch {}
        }

        campaignMetrics[camp.id] = {
          impressions: imp,
          leads: lds,
          formId: camp.meta_form_id,
        };
      })
    );

    const stats: Record<string, { views: number; leads: number }> = {};

    for (const item of listings || []) {
      const streetOnly = String(item.address || "")
        .split(",")[0]
        .trim()
        .toLowerCase();
      const fullAddr = String(item.address || "").trim().toLowerCase();

      // Sum Meta impressions & form IDs from campaigns tied to this listing
      const linkedCamps = (campaigns || []).filter(
        (c: any) =>
          c.listing_id === item.id ||
          (streetOnly.length >= 5 &&
            String(c.name || "").toLowerCase().includes(streetOnly))
      );

      let adImpressions = 0;
      let adLeads = 0;
      const linkedFormIds = new Set<string>();

      for (const c of linkedCamps) {
        const m = campaignMetrics[c.id];
        if (m) {
          adImpressions += m.impressions;
          adLeads += m.leads;
          if (m.formId) linkedFormIds.add(String(m.formId));
        }
      }

      // Count CRM leads matching listing_id, slug, street address, or Meta Instant Form ID
      let crmLeadMatches = 0;
      for (const l of leads || []) {
        const q = (l.qualification_data as any) || {};
        const qListingId = String(q.listing_id || q.listingId || "");
        const qSlug = String(q.listing_slug || q.slug || "");
        const qFormId = String(q.form_id || q.meta_form_id || "");
        const hay = [
          q.property_address,
          q.address,
          l.location,
          l.notes,
          l.source,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        if (
          qListingId === item.id ||
          (item.slug && qSlug === item.slug) ||
          (qFormId && linkedFormIds.has(qFormId)) ||
          (fullAddr && hay.includes(fullAddr)) ||
          (streetOnly.length >= 6 && hay.includes(streetOnly))
        ) {
          crmLeadMatches += 1;
        }
      }

      const pageViews = Number(item.views_count || 0);
      const totalViews = Math.max(pageViews, adImpressions);
      const totalLeads = Math.max(
        crmLeadMatches,
        adLeads,
        Number(item.leads_count || 0)
      );

      stats[item.id] = { views: totalViews, leads: totalLeads };
    }

    return NextResponse.json({ ok: true, stats });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Sync failed" },
      { status: 500 }
    );
  }
}