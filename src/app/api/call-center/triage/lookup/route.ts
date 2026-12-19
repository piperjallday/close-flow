import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const args = body.args || body;
    const callObj = body.call || {};

    const rawPhone =
      args.caller_phone || callObj.from_number || body.from_number || "";
    const callerPhone = formatE164(rawPhone) || String(rawPhone).trim();
    const digits10 = callerPhone.replace(/\D/g, "").slice(-10);

    const dialedPhone = formatE164(callObj.to_number || "") || "";
    const dialed10 = dialedPhone.replace(/\D/g, "").slice(-10);

    const propertyQuery = String(
      args.property_address || args.address_query || ""
    ).trim();
    const tenantId =
      args.tenant_id ||
      callObj.metadata?.tenantId ||
      callObj.retell_llm_dynamic_variables?.tenant_id ||
      "";

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    // 1. Resolve exact agent workspace dynamically
    let tenant: any = null;
    if (tenantId) {
      const { data } = await supabase
        .from("tenants")
        .select("*")
        .eq("id", tenantId)
        .maybeSingle();
      tenant = data;
    }

    if (!tenant) {
      const { data: allTenants } = await supabase
        .from("tenants")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(100);
      const list = allTenants || [];

      if (dialed10) {
        tenant =
          list.find((t: any) =>
            [
              t.mainline_phone_number,
              t.retell_phone_number,
              t.twilio_phone_number,
            ]
              .filter(Boolean)
              .some((n: string) =>
                String(n).replace(/\D/g, "").endsWith(dialed10)
              )
          ) || null;
      }
      if (!tenant && list.length > 0) tenant = list[0];
    }

    const cfg = tenant?.mainline_config || {};
    const activeRoster = (
      Array.isArray(cfg.team_roster) ? cfg.team_roster : []
    )
      .filter((m: any) => m && m.active !== false && m.name)
      .map((m: any) => ({
        name: m.name,
        role: m.role || "Team Member",
        transfer_phone: formatE164(m.phone) || m.phone || null,
        handles: m.handles || "General inquiries",
      }));

    if (activeRoster.length === 0 && tenant) {
      activeRoster.push({
        name: tenant.agent_name || "Lead Agent",
        role: "Lead Agent",
        transfer_phone:
          formatE164(
            tenant.agent_transfer_phone || tenant.agent_alert_phone
          ) || null,
        handles: "All seller, buyer, and agent inquiries",
      });
    }

    // 2. Caller ID verification against this workspace's leads
    let knownLead: any = null;
    if (digits10 && tenant?.id) {
      const { data: leads } = await supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", tenant.id)
        .or(`phone.eq.${callerPhone},phone.ilike.%${digits10}`)
        .order("created_at", { ascending: false })
        .limit(1);
      knownLead = leads?.[0] || null;
    }

    // 3. Listing + 4-Point Mechanics lookup with smart fallback for misheard addresses
    let matchedListings: any[] = [];
    let usedFallbackListings = false;

    const formatListing = (item: any) => ({
      address: item.address,
      status: item.status,
      price: item.price
        ? `$${Number(item.price).toLocaleString()}`
        : "Call for price",
      beds: item.beds,
      baths: item.baths,
      sqft: item.sqft,
      property_type: item.property_type || "Residential",
      year_built: item.year_built || "Not specified",
      four_point_mechanics: {
        roof_age: item.roof_age || "Not listed — offer team callback to confirm",
        hvac_age: item.hvac_age || "Not listed — offer team callback to confirm",
        water_heater_age: item.water_heater_age || "Not listed",
        electrical_panel: item.electrical_panel || "Not listed",
        plumbing_type: item.plumbing_type || "Not listed",
      },
      hoa_cdd_notes: item.hoa_cdd_notes || "None noted",
      showing_instructions:
        item.showing_instructions ||
        "Showings by appointment — offer live transfer or callback.",
      highlights: item.description || "",
    });

    if (tenant?.id) {
      let listings: any[] = [];

      if (propertyQuery) {
        const streetToken = propertyQuery.split(",")[0].trim();
        const { data: exactMatches } = await supabase
          .from("listings")
          .select("*")
          .eq("tenant_id", tenant.id)
          .ilike("address", `%${streetToken}%`)
          .order("created_at", { ascending: false })
          .limit(5);
        listings = exactMatches || [];
      }

      // If no exact match (e.g. voice-to-text misheard "2121 Flesher" as "1221 Fletcher"),
      // return top 10 active listings so the AI can spot the closest-sounding property.
      if (listings.length === 0) {
        usedFallbackListings = Boolean(propertyQuery);
        const { data: fallbackList } = await supabase
          .from("listings")
          .select("*")
          .eq("tenant_id", tenant.id)
          .order("created_at", { ascending: false })
          .limit(10);
        listings = fallbackList || [];
      }

      matchedListings = listings.map(formatListing);
    }

    return NextResponse.json({
      workspace_name:
        cfg.business_display_name ||
        tenant?.brokerage ||
        tenant?.name ||
        "Real Estate Team",
      caller_recognized: Boolean(knownLead),
      caller_profile: knownLead
        ? {
            name: knownLead.full_name,
            role:
              knownLead.lead_role ||
              knownLead.qualification_data?.asset_type ||
              knownLead.tag ||
              "Contact",
            pipeline_stage: knownLead.status,
            property_or_area: knownLead.location || null,
            recent_notes: knownLead.notes
              ? String(knownLead.notes).split("\n").slice(0, 2).join(" | ")
              : null,
          }
        : null,
      active_team_roster: activeRoster,
      listings_on_file: matchedListings,
      listing_match_note: usedFallbackListings
        ? `No exact match for "${propertyQuery}". Check listings_on_file for similar-sounding street names or numbers (voice-to-text often mishears street names) and ask the caller to confirm if they meant one of those properties.`
        : "Listings matched successfully.",
      prospecting_callback_guidance:
        "If an agent calls asking about a neighborhood voicemail left for their seller, explain warmly that our team prospects neighborhoods where we have active buyer demand, ask for the property address and price range to check buyer fit, and offer to route or log a callback with the appropriate active team member.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Triage lookup failed" },
      { status: 500 }
    );
  }
}