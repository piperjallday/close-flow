import { createClient as createAdminClient } from "@supabase/supabase-js";
import { recordActivityLog } from "@/lib/activityLogger";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { leadId, to, body } = await request.json();

    if (!leadId || !to?.trim() || !body?.trim()) {
      return NextResponse.json(
        { error: "Lead ID, phone number, and message are required." },
        { status: 400 }
      );
    }

    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;

    // Look up tenant Twilio number, falling back to env var
    const { data: leadRow } = await supabase
      .from("leads")
      .select("tenant_id, full_name")
      .eq("id", leadId)
      .maybeSingle();

    let fromNumber = process.env.TWILIO_PHONE_NUMBER || "";
    if (leadRow?.tenant_id) {
      const { data: tenant } = await supabase
        .from("tenants")
        .select("twilio_phone_number")
        .eq("id", leadRow.tenant_id)
        .maybeSingle();
      if (tenant?.twilio_phone_number) {
        fromNumber = tenant.twilio_phone_number;
      }
    }

    if (!sid || !token || !fromNumber) {
      return NextResponse.json(
        { error: "Twilio credentials or sender number not configured." },
        { status: 500 }
      );
    }

    // 1. Send SMS via Twilio
    const twilioRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: to.trim(),
          From: fromNumber,
          Body: body.trim(),
        }),
      }
    );

    if (!twilioRes.ok) {
      const errText = await twilioRes.text();
      return NextResponse.json(
        { error: `Twilio error: ${errText}` },
        { status: 502 }
      );
    }

    // 2. Log outbound message in lead_messages & update last_contacted_at
    const now = new Date().toISOString();
    const adminDb = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    await recordActivityLog({ tenantId: leadRow?.tenant_id, leadId, leadName: (leadRow as any)?.full_name || "Lead", leadPhone: to.trim(), category: "sms_outbound", title: `Manual SMS Sent to ${(leadRow as any)?.full_name || to.trim()}`, detail: body.trim(), href: "/leads" });
    const { data: savedMessage, error: insertError } = await adminDb
      .from("lead_messages")
      .insert([
        {
          lead_id: leadId,
          direction: "OUTBOUND",
          body: body.trim(),
        },
      ])
      .select()
      .single();

    await supabase
      .from("leads")
      .update({ last_contacted_at: now })
      .eq("id", leadId);

    if (insertError) {
      return NextResponse.json(
        {
          success: true,
          message: {
            id: crypto.randomUUID(),
            created_at: now,
            lead_id: leadId,
            direction: "OUTBOUND",
            body: body.trim(),
          },
        },
        { status: 200 }
      );
    }

    return NextResponse.json({ success: true, message: savedMessage });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to send SMS";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}