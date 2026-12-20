import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

const TENANT_SELECT =
  "id, name, brokerage, agent_name, agent_transfer_phone, agent_alert_phone, mainline_phone_number, retell_phone_number, retell_from_number, twilio_phone_number, retell_inbound_agent_id, retell_agent_id, mainline_config";

const LEAD_SELECT =
  "id, full_name, phone, lead_role, status, location, tag, notes, qualification_data";

const LISTING_SELECT =
  "id, address, status, price, beds, baths, sqft, year_built, roof_age, hvac_age, water_heater_age, electrical_panel, plumbing_type, hoa_cdd_notes, showing_instructions, description";

// Module-level Supabase client avoids re-initializing on warm invocations
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

function normalizeStreetQuery(raw: string): string {
  return raw
    .split(",")[0]
    .trim()
    .replace(/\bStreet\b/gi, "St")
    .replace(/\bAvenue\b/gi, "Ave")
    .replace(/\bRoad\b/gi, "Rd")
    .replace(/\bDrive\b/gi, "Dr")
    .replace(/\bBoulevard\b/gi, "Blvd")
    .replace(/\bLane\b/gi, "Ln")
    .replace(/\bCourt\b/gi, "Ct")
    .replace(/\bPlace\b/gi, "Pl")
    .replace(/\bCircle\b/gi, "Cir")
    .replace(/\bParkway\b/gi, "Pkwy");
}

function buildCompleteSpokenSummary(item: any): string {
  const parts: string[] = [];
  const priceStr = item.price
    ? `$${Number(item.price).toLocaleString()}`
    : "call for price";

  let core = `${item.address} is currently ${item.status || "For Sale"} at ${priceStr}`;
  const specs: string[] = [];
  if (item.beds != null) specs.push(`${item.beds} bedrooms`);
  if (item.baths != null) specs.push(`${item.baths} baths`);
  if (Number(item.sqft) > 0) {
    specs.push(`${Number(item.sqft).toLocaleString()} square feet`);
  }
  if (item.year_built) specs.push(`built in ${item.year_built}`);
  if (specs.length > 0) core += `, featuring ${specs.join(", ")}`;
  parts.push(`${core}.`);

  const mech: string[] = [];
  if (item.roof_age) mech.push(`roof: ${item.roof_age}`);
  if (item.hvac_age) mech.push(`HVAC: ${item.hvac_age}`);
  if (item.water_heater_age) mech.push(`water heater: ${item.water_heater_age}`);
  if (item.electrical_panel) mech.push(`electrical: ${item.electrical_panel}`);
  if (item.plumbing_type) mech.push(`plumbing: ${item.plumbing_type}`);
  if (mech.length > 0) {
    parts.push(`4-Point mechanics on file — ${mech.join("; ")}.`);
  }

  if (item.hoa_cdd_notes) {
    parts.push(`HOA/CDD: ${item.hoa_cdd_notes}.`);
  }

  if (item.description) {
    parts.push(`Highlights: ${String(item.description).trim()}`);
  }

  return parts.join(" ");
}

function formatListing(item: any) {
  return {
    address: item.address,
    status: item.status || "For Sale",
    price: item.price
      ? `$${Number(item.price).toLocaleString()}`
      : "Call for price",
    beds: item.beds,
    baths: item.baths,
    sqft: item.sqft,
    year_built: item.year_built || "Not specified",
    complete_spoken_summary: buildCompleteSpokenSummary(item),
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
  };
}

function filterListingsInMemory(allListings: any[], propertyQuery: string) {
  if (!propertyQuery) {
    return { matched: allListings.slice(0, 10), usedFallback: false };
  }

  const rawStreet = propertyQuery.split(",")[0].trim().toLowerCase();
  const normStreet = normalizeStreetQuery(propertyQuery).toLowerCase();
  const houseNumberMatch = rawStreet.match(/^\d+/);
  const houseNumber = houseNumberMatch ? houseNumberMatch[0] : "";

  const exact = allListings.filter((item) => {
    const addr = String(item.address || "").toLowerCase();
    const normAddr = normalizeStreetQuery(addr).toLowerCase();
    return (
      addr.includes(rawStreet) ||
      normAddr.includes(normStreet) ||
      (houseNumber &&
        addr.startsWith(houseNumber) &&
        normStreet
          .split(/\s+/)
          .slice(1, 2)
          .some((word) => word.length >= 3 && addr.includes(word)))
    );
  });

  if (exact.length > 0) {
    return { matched: exact.slice(0, 5), usedFallback: false };
  }

  return { matched: allListings.slice(0, 10), usedFallback: true };
}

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

    const rawTenantId = String(
      args.tenant_id ||
        callObj.metadata?.tenantId ||
        callObj.retell_llm_dynamic_variables?.tenant_id ||
        ""
    ).trim();

    // Guard against unreplaced "{{tenant_id}}" template placeholders
    const validTenantId =
      rawTenantId && !rawTenantId.includes("{") ? rawTenantId : "";

    let tenant: any = null;
    let knownLead: any = null;
    let allTenantListings: any[] = [];

    if (validTenantId) {
      // FAST PATH: Run all 3 queries concurrently in a single round-trip!
      const [tenantRes, leadsRes, listingsRes] = await Promise.all([
        supabase
          .from("tenants")
          .select(TENANT_SELECT)
          .eq("id", validTenantId)
          .maybeSingle(),
        digits10
          ? supabase
              .from("leads")
              .select(LEAD_SELECT)
              .eq("tenant_id", validTenantId)
              .or(`phone.eq.${callerPhone},phone.ilike.%${digits10}`)
              .order("created_at", { ascending: false })
              .limit(1)
          : Promise.resolve({ data: [] as any[] }),
        supabase
          .from("listings")
          .select(LISTING_SELECT)
          .eq("tenant_id", validTenantId)
          .order("created_at", { ascending: false })
          .limit(25),
      ]);

      tenant = tenantRes.data;
      knownLead = leadsRes.data?.[0] || null;
      allTenantListings = listingsRes.data || [];
    }

    // FALLBACK PATH: If tenant_id wasn't passed or didn't match, resolve tenant by phone/agent_id, then parallelize lead + listings
    if (!tenant) {
      const { data: allTenants } = await supabase
        .from("tenants")
        .select(TENANT_SELECT)
        .order("created_at", { ascending: true })
        .limit(50);
      const list = allTenants || [];

      if (dialed10) {
        tenant =
          list.find((t: any) =>
            [
              t.mainline_phone_number,
              t.retell_phone_number,
              t.retell_from_number,
              t.twilio_phone_number,
            ]
              .filter(Boolean)
              .some((n: string) =>
                String(n).replace(/\D/g, "").endsWith(dialed10)
              )
          ) || null;
      }

      if (!tenant && callObj.agent_id) {
        tenant =
          list.find(
            (t: any) =>
              t.retell_inbound_agent_id === callObj.agent_id ||
              t.retell_agent_id === callObj.agent_id
          ) || null;
      }

      if (!tenant && list.length > 0) tenant = list[0];

      if (tenant?.id) {
        const [leadsRes, listingsRes] = await Promise.all([
          digits10
            ? supabase
                .from("leads")
                .select(LEAD_SELECT)
                .eq("tenant_id", tenant.id)
                .or(`phone.eq.${callerPhone},phone.ilike.%${digits10}`)
                .order("created_at", { ascending: false })
                .limit(1)
            : Promise.resolve({ data: [] as any[] }),
          supabase
            .from("listings")
            .select(LISTING_SELECT)
            .eq("tenant_id", tenant.id)
            .order("created_at", { ascending: false })
            .limit(25),
        ]);

        knownLead = leadsRes.data?.[0] || null;
        allTenantListings = listingsRes.data || [];
      }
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

    const { matched, usedFallback } = filterListingsInMemory(
      allTenantListings,
      propertyQuery
    );
    const matchedListings = matched.map(formatListing);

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
      response_instruction:
        "When answering about a matched property, share ALL details from `complete_spoken_summary` (price, beds/baths, sqft, 4-point mechanics, and HOA) in ONE smooth response, then immediately ask: 'Are you a real estate agent calling for a client, or are you looking at this home for yourself?'",
      listing_match_note: usedFallback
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