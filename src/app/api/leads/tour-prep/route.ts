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

    const { leadId } = await request.json();
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required." }, { status: 400 });
    }

    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .single();

    if (leadErr || !lead) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }

    // Fetch tenant settings (fallback to primary tenant if lead.tenant_id is null)
    let tenantQuery = supabase
      .from("tenants")
      .select("id, name, twilio_phone_number, booking_url, touring_agreement_url");

    const { data: tenant } = lead.tenant_id
      ? await tenantQuery.eq("id", lead.tenant_id).maybeSingle()
      : await tenantQuery.order("created_at", { ascending: true }).limit(1).maybeSingle();

    const workspaceName = tenant?.name || "OperReach Real Estate";
    const firstName = (lead.full_name || lead.name || "there").trim().split(" ")[0];
    const bookingUrl = tenant?.booking_url || "";
    const agreementUrl = tenant?.touring_agreement_url || "";

    const lines = [
      `Hi ${firstName}! Excited to get your property tour lined up with ${workspaceName}.`,
      bookingUrl ? `1. Pick your tour time here: ${bookingUrl}` : "",
      agreementUrl ? `2. Quick required Touring Agreement (takes 30 sec): ${agreementUrl}` : "",
      `3. Pre-Tour Tip: Have your pre-approval letter (or proof of funds) handy so we can move fast if you love a home.`,
      `Reply here if you have any questions!`,
    ].filter(Boolean);

    const messageBody = lines.join("\n\n");
    const sentChannels: string[] = [];

    // 1. Send SMS via Twilio
    const fromNumber = tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
    if (
      lead.phone &&
      fromNumber &&
      process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN
    ) {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const token = process.env.TWILIO_AUTH_TOKEN;
      const smsRes = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            To: lead.phone.trim(),
            From: fromNumber,
            Body: messageBody,
          }),
        }
      );
      if (smsRes.ok) sentChannels.push("SMS");
    }

    // 2. Send Email via Resend
    if (lead.email && process.env.RESEND_API_KEY) {
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || `${workspaceName} <onboarding@resend.dev>`,
          to: [lead.email.trim()],
          subject: `Your Property Tour Prep & Next Steps — ${workspaceName}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;line-height:1.6;">
            <p>Hi ${firstName},</p>
            <p>Excited to get your property tour lined up with <strong>${workspaceName}</strong>!</p>
            ${bookingUrl ? `<p><a href="${bookingUrl}" style="display:inline-block;padding:10px 18px;background:#e11d48;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Pick Your Tour Time</a></p>` : ""}
            ${agreementUrl ? `<p><strong>Required Before Touring:</strong> <a href="${agreementUrl}">Sign the quick Touring Agreement here</a> (takes ~30 seconds).</p>` : ""}
            <p><strong>Pre-Tour Checklist:</strong> Have your pre-approval letter (or proof of funds) handy and jot down your top 3 must-haves.</p>
            <p style="font-size:12px;color:#6b7280;margin-top:20px;">— ${workspaceName}</p>
          </div>`,
        }),
      });
      if (emailRes.ok) sentChannels.push("Email");
    }

    // 3. Log in lead_messages & update lead status + tour_prep_sent_at
    const now = new Date().toISOString();
    await Promise.all([
      supabase.from("lead_messages").insert([
        {
          lead_id: leadId,
          direction: "OUTBOUND",
          body: `[Tour Prep Sent] ${messageBody}`,
        },
      ]),
      supabase
        .from("leads")
        .update({
          status: "Property Tours",
          tour_prep_sent_at: now,
          last_contacted_at: now,
        })
        .eq("id", leadId),
    ]);

    return NextResponse.json({
      success: true,
      sentChannels,
      tour_prep_sent_at: now,
      status: "Property Tours",
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to send Tour Prep";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { leadId, agreementSigned } = await request.json();
    if (!leadId || typeof agreementSigned !== "boolean") {
      return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
    }

    const { error } = await supabase
      .from("leads")
      .update({ agreement_signed: agreementSigned })
      .eq("id", leadId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, agreement_signed: agreementSigned });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update agreement status";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}