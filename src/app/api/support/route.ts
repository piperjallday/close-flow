import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      name = "",
      email = "",
      topic = "General Support",
      message = "",
    } = body;

    if (!name.trim() || !email.trim() || !message.trim()) {
      return NextResponse.json(
        { error: "Please provide your name, email address, and message." },
        { status: 400 }
      );
    }

    const cleanName = String(name).trim();
    const cleanEmail = String(email).trim();
    const cleanTopic = String(topic).trim() || "General Support";
    const cleanMessage = String(message).trim();

    // Optional DB log if support_tickets table exists
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (supabaseUrl && supabaseKey) {
      try {
        const supabase = createClient(supabaseUrl, supabaseKey);
        await supabase.from("support_tickets").insert([
          {
            full_name: cleanName,
            email: cleanEmail,
            topic: cleanTopic,
            message: cleanMessage,
            status: "Open",
          },
        ]);
      } catch {
        // Ignore if support_tickets table is not created yet
      }
    }

    // Send support notification via Resend
    if (process.env.RESEND_API_KEY) {
      const notifyTo =
        process.env.SUPPORT_NOTIFY_EMAIL || "support@operreach.com";
      const fromAddress =
        process.env.RESEND_FROM_EMAIL ||
        "OperReach <concierge@operreach.com>";

      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [notifyTo],
          reply_to: cleanEmail,
          subject: `[OperReach Support] ${cleanTopic} — from ${cleanName}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;color:#111827;line-height:1.6;">
            <h2 style="margin:0 0 12px;">New OperReach Support Request</h2>
            <p><strong>From:</strong> ${cleanName} (${cleanEmail})</p>
            <p><strong>Topic:</strong> ${cleanTopic}</p>
            <div style="background:#f3f4f6;padding:14px;border-radius:8px;margin-top:12px;white-space:pre-line;">${cleanMessage}</div>
          </div>`,
        }),
      }).catch((err) => console.error("Resend support email failed:", err));
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Unable to submit support request.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}