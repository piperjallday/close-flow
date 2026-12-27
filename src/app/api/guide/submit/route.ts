import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import { getNextAllowedOutreachIso } from "@/lib/complianceSchedule";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const tenantId = String(body?.tenantId || "").trim();
    const fullName = String(body?.fullName || "").trim();
    const rawPhone = String(body?.phone || "").trim();
    const email = String(body?.email || "").trim();
    const topic = String(body?.topic || "Buyer Roadmap & Local Home Guide").trim();
    const area = String(body?.area || "").trim();
    const timeline = String(body?.timeline || "Next 3-6 Months").trim();

    if (!tenantId || !fullName || (!rawPhone && !email)) {
      return NextResponse.json(
        { error: "Name and a phone number or email are required." },
        { status: 400 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: tenant } = await supabase
      .from("tenants")
      .select("id, timezone, mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    const hrs = tenant?.mainline_config?.outreach_hours || {};
    const tz = hrs.timeZone || tenant?.timezone || "America/New_York";
    const nextIso = getNextAllowedOutreachIso(new Date(), tz, hrs);
    const formattedPhone = formatE164(rawPhone) || rawPhone;

    const { data: lead, error } = await supabase
      .from("leads")
      .insert([
        {
          tenant_id: tenantId,
          full_name: fullName,
          phone: formattedPhone || null,
          email: email || null,
          status: "New Leads",
          source: `Social Video Guide (${topic})`,
          location: area || null,
          qualification_data: {
            requested_guide: topic,
            timeline,
            location: area || undefined,
            drip_track: "ad_speed",
            next_step: formattedPhone
              ? {
                  label: "Speed-to-Lead Guide Follow-Up Call",
                  channel: "Call",
                  scheduled_at: nextIso,
                  status: "scheduled",
                  step_index: 0,
                }
              : undefined,
          },
        },
      ])
      .select("id")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, leadId: lead?.id || null });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Could not submit request." },
      { status: 500 }
    );
  }
}