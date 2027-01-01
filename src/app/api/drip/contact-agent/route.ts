import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { leadId, message } = await request.json();
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required" }, { status: 400 });
    }

    const cleanMsg =
      String(message || "").trim() ||
      "Hi! I'm viewing my personalized home search and would like to connect.";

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

    const { data: tenant } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", lead.tenant_id)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const leadName = lead.full_name || lead.phone || "Lead";

    // 1. Log inbound message into OperReach lead thread
    await supabase.from("lead_messages").insert([
      {
        lead_id: lead.id,
        direction: "INBOUND",
        body: `[Match Page Message] ${cleanMsg}`,
      },
    ]);

    await supabase
      .from("leads")
      .update({
        last_activity_label: "Messaged Agent from Home Search",
        last_activity_at: nowIso,
      })
      .eq("id", lead.id);

    // 2. Send instant SMS alert to the agent's alert/transfer phone
    const fromPhone =
      formatE164(
        tenant?.twilio_phone_number ||
          tenant?.mainline_phone_number ||
          process.env.TWILIO_PHONE_NUMBER
      ) || "";
    const agentPhone =
      formatE164(
        tenant?.agent_alert_phone ||
          tenant?.agent_transfer_phone ||
          tenant?.business_phone
      ) || "";

    let alertedAgent = false;
    if (fromPhone && agentPhone) {
      alertedAgent = await sendTwilioSms({
        to: agentPhone,
        from: fromPhone,
        body: `[OperReach Home Search] ${leadName} (${lead.phone || "no phone"}) clicked "Text Agent": "${cleanMsg.slice(0, 180)}"`,
      });
    }

    return NextResponse.json({ ok: true, alertedAgent });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Could not send message" },
      { status: 500 }
    );
  }
}