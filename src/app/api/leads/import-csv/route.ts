import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { triggerAutoDial } from "@/lib/call-center/triggerAutoDial";

interface IncomingCsvLead {
  full_name: string;
  email?: string;
  phone?: string;
  location?: string;
  estimated_value?: number;
  notes?: string;
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const {
      leads: rawLeads,
      sourceLabel = "CSV Cold Revival",
      sendRevivalEmail = false,
      sendRevivalSms = false,
      autoDialCallCenter = false,
    } = await request.json();

    if (!Array.isArray(rawLeads) || rawLeads.length === 0) {
      return NextResponse.json(
        { error: "No valid leads found in CSV." },
        { status: 400 }
      );
    }

    // Resolve workspace tenant
    const { data: profile } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("id", user.id)
      .maybeSingle();

    let tenantId = profile?.tenant_id || null;
    const tenantQuery = supabase
      .from("tenants")
      .select("id, name, twilio_phone_number, booking_url");

    const { data: tenant } = tenantId
      ? await tenantQuery.eq("id", tenantId).maybeSingle()
      : await tenantQuery
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();

    if (!tenantId && tenant?.id) tenantId = tenant.id;

    const workspaceName = tenant?.name || "OperReach Real Estate";
    const bookingUrl = tenant?.booking_url || "";
    const fromPhone =
      tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
    const nowIso = new Date().toISOString();

    const rowsToInsert = (rawLeads as IncomingCsvLead[])
      .slice(0, 500)
      .map((item) => ({
        ...(tenantId ? { tenant_id: tenantId } : {}),
        full_name: (item.full_name || "Imported Lead").trim(),
        email: item.email?.trim() || null,
        phone: item.phone?.trim() || null,
        location: item.location?.trim() || null,
        estimated_value: Number(item.estimated_value) || 0,
        status: "New Leads",
        tag: "Cold Revival",
        lead_source: sourceLabel.trim() || "CSV Cold Revival",
        qualification_score: 45,
        intent_score: 45,
        notes: item.notes?.trim() || `Imported via ${sourceLabel}`,
        tcpa_consent: Boolean(sendRevivalSms || autoDialCallCenter),
        tcpa_consent_at: sendRevivalSms || autoDialCallCenter ? nowIso : null,
        last_contacted_at:
          sendRevivalEmail || sendRevivalSms || autoDialCallCenter
            ? nowIso
            : null,
      }));

    const { data: inserted, error: insertErr } = await supabase
      .from("leads")
      .insert(rowsToInsert)
      .select();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 400 });
    }

    let emailsSent = 0;
    let smsSent = 0;
    let dialQueuedCount = 0;
    let dialSessionId: string | null = null;

    // 1. Optional 1-Click Cold Database Revival Outreach (Email / SMS)
    if ((sendRevivalEmail || sendRevivalSms) && inserted) {
      for (const lead of inserted.slice(0, 100)) {
        const firstName = (lead.full_name || "there").trim().split(" ")[0];
        const area = lead.location || "our local market";
        const revivalMsg = `Hi ${firstName}, it's been a little while since we last connected! Are you still thinking about making a move around ${area} this year, or holding steady for now?${
          bookingUrl
            ? ` Happy to jump on a quick 10-min call anytime: ${bookingUrl}`
            : ""
        }`;

        if (sendRevivalEmail && lead.email && process.env.RESEND_API_KEY) {
          const r = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from:
                process.env.RESEND_FROM_EMAIL ||
                `${workspaceName} <concierge@operreach.com>`,
              to: [lead.email],
              subject: `Quick check-in on ${area}`,
              html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;line-height:1.6;">
                <p>${revivalMsg}</p>
                <p style="font-size:12px;color:#6b7280;margin-top:20px;">— ${workspaceName}</p>
              </div>`,
            }),
          }).catch(() => null);
          if (r?.ok) emailsSent++;
        }

        if (
          sendRevivalSms &&
          lead.phone &&
          fromPhone &&
          process.env.TWILIO_ACCOUNT_SID &&
          process.env.TWILIO_AUTH_TOKEN
        ) {
          const sid = process.env.TWILIO_ACCOUNT_SID;
          const token = process.env.TWILIO_AUTH_TOKEN;
          const s = await fetch(
            `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
            {
              method: "POST",
              headers: {
                Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: new URLSearchParams({
                To: lead.phone,
                From: fromPhone,
                Body: `${revivalMsg} (Reply STOP to opt out)`,
              }),
            }
          ).catch(() => null);

          if (s?.ok) {
            smsSent++;
            await supabase.from("lead_messages").insert([
              {
                lead_id: lead.id,
                direction: "OUTBOUND",
                body: `[Cold Revival] ${revivalMsg}`,
              },
            ]);
          }
        }
      }
    }

    // 2. Optional Auto-Enroll in AI Call Center
    if (autoDialCallCenter && tenantId && inserted && inserted.length > 0) {
      const dialableIds = inserted
        .filter((l: any) => l.phone && String(l.phone).trim().length >= 7)
        .map((l: any) => l.id);

      if (dialableIds.length > 0) {
        const origin = new URL(request.url).origin;
        const dialResult = await triggerAutoDial({
          origin,
          tenantId,
          leadIds: dialableIds,
          sessionName: `${sourceLabel.trim() || "CSV Blitz"} (${dialableIds.length} Leads)`,
          userEmail: user.email || "",
        });

        if (dialResult?.success) {
          dialQueuedCount = dialResult.queuedCount || dialableIds.length;
          dialSessionId = dialResult.sessionId || null;
        }
      }
    }

    return NextResponse.json({
      success: true,
      importedCount: inserted?.length || 0,
      emailsSent,
      smsSent,
      dialQueuedCount,
      dialSessionId,
      leads: inserted || [],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to import CSV";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}