import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

// Browser health check: visit https://operreach.com/api/call-center/inbound to verify deployment
export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "/api/call-center/inbound",
    status: "ready",
  });
}

export async function POST(request: Request) {
  try {
    const payload = await request.json().catch(() => ({}));
    const callInbound = payload?.call_inbound || payload?.call || payload || {};
    const toNumber = formatE164(callInbound?.to_number || "");
    const fromNumber = formatE164(callInbound?.from_number || "");

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    let tenant: any = null;
    if (toNumber) {
      const { data } = await supabase
        .from("tenants")
        .select("*")
        .or(
          `retell_from_number.eq.${toNumber},twilio_phone_number.eq.${toNumber}`
        )
        .limit(1)
        .maybeSingle();
      tenant = data;
    }

    if (!tenant) {
      const { data } = await supabase
        .from("tenants")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      tenant = data;
    }

    let matchedLead: any = null;
    if (fromNumber && tenant?.id) {
      const { data } = await supabase
        .from("leads")
        .select("id, full_name, location, estimated_value, qualification_data")
        .eq("tenant_id", tenant.id)
        .eq("phone", fromNumber)
        .limit(1)
        .maybeSingle();
      matchedLead = data;
    }

    const { data: ownerUser } = tenant?.id
      ? await supabase
          .from("users")
          .select("email")
          .eq("tenant_id", tenant.id)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle()
      : { data: null };

    const resolvedAgentName =
      tenant?.agent_name?.trim() ||
      ownerUser?.email?.split("@")[0]?.replace(/[._]/g, " ") ||
      "our lead agent";

    const resolvedBrokerageName =
      tenant?.brokerage?.trim() ||
      tenant?.name?.trim() ||
      "our real estate team";

    const { data: lenders } = tenant?.id
      ? await supabase
          .from("partner_lenders")
          .select("id, full_name, phone")
          .eq("tenant_id", tenant.id)
          .eq("is_active", true)
          .order("referrals_count", { ascending: true })
          .limit(1)
      : { data: null };

    const partnerLender = lenders?.[0] || null;

    return NextResponse.json({
      call_inbound: {
        dynamic_variables: {
          first_name: matchedLead?.full_name?.split(" ")[0] || "there",
          full_name: matchedLead?.full_name || "Caller",
          agent_name: resolvedAgentName,
          brokerage_name: resolvedBrokerageName.replace(/RE\/?MAX/gi, "Remax"),
          known_location:
            matchedLead?.qualification_data?.location ||
            matchedLead?.location ||
            "",
          known_budget:
            matchedLead?.qualification_data?.budget ||
            (matchedLead?.estimated_value
              ? `$${Number(matchedLead.estimated_value).toLocaleString()}`
              : ""),
          partner_lender_name:
            partnerLender?.full_name || "our local lending partner",
          partner_lender_phone: formatE164(partnerLender?.phone) || "",
          agent_transfer_phone: formatE164(tenant?.agent_transfer_phone) || "",
        },
        metadata: {
          tenantId: tenant?.id || null,
          leadId: matchedLead?.id || null,
          partnerLenderId: partnerLender?.id || null,
          direction: "inbound",
        },
      },
    });
  } catch {
    return NextResponse.json({
      call_inbound: {
        dynamic_variables: {
          agent_name: "our lead agent",
          brokerage_name: "our real estate team",
        },
      },
    });
  }
}