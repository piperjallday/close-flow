import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { triggerAutoDial } from "@/lib/call-center/triggerAutoDial";
import { formatE164 } from "@/lib/formatE164";

interface IncomingCsvLead {
  full_name: string;
  email?: string;
  phone?: string;
  location?: string;
  estimated_value?: number;
  notes?: string;
}

function extractAddressFromEnvFrom(rawFrom?: string): string {
  const clean = String(rawFrom || "").trim();
  if (!clean) return "concierge@operreach.com";
  const angleMatch = clean.match(/<([^>]+)>/);
  if (angleMatch?.[1]) return angleMatch[1].trim();
  if (clean.includes("@") && !clean.includes(" ")) return clean;
  return "concierge@operreach.com";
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

    // Resolve workspace tenant (using select("*") so agent_name, brokerage, ai_assistant_name, and phones are available)
    const { data: profile } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("id", user.id)
      .maybeSingle();

    let tenantId = profile?.tenant_id || null;
    if (!tenantId && user.email) {
      const { data: byEmail } = await supabase
        .from("users")
        .select("tenant_id")
        .eq("email", user.email)
        .maybeSingle();
      tenantId = byEmail?.tenant_id || null;
    }

    const tenantQuery = supabase.from("tenants").select("*");

    const { data: tenant } = tenantId
      ? await tenantQuery.eq("id", tenantId).maybeSingle()
      : await tenantQuery
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();

    if (!tenantId && tenant?.id) tenantId = tenant.id;

    const assistantName = String(tenant?.ai_assistant_name || "Alex").trim();
    const agentName = String(tenant?.agent_name || "").trim();
    const brokerageName = String(
      tenant?.brokerage || tenant?.name || "our real estate team"
    ).trim();
    const bookingUrl = String(tenant?.booking_url || "").trim();
    const fromPhone =
      formatE164(
        tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || ""
      ) || "";
    const agentDirectCallbackPhone = String(
      tenant?.mainline_phone_number ||
        tenant?.business_phone ||
        tenant?.twilio_phone_number ||
        ""
    ).trim();
    const replyToEmail = String(
      tenant?.agent_alert_email || user.email || ""
    ).trim();

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const outreachTriggered = Boolean(
      sendRevivalEmail || sendRevivalSms || autoDialCallCenter
    );
    const nextFollowUpIso = new Date(
      nowMs + 48 * 60 * 60 * 1000
    ).toISOString();

    const rowsToInsert = (rawLeads as IncomingCsvLead[])
      .slice(0, 500)
      .map((item) => {
        const rawPhone = item.phone?.trim() || "";
        const normalizedPhone = rawPhone
          ? formatE164(rawPhone) || rawPhone
          : null;

        return {
          ...(tenantId ? { tenant_id: tenantId } : {}),
          full_name: (item.full_name || "Imported Lead").trim(),
          email: item.email?.trim() || null,
          phone: normalizedPhone,
          location: item.location?.trim() || null,
          estimated_value: Number(item.estimated_value) || 0,
          status: outreachTriggered ? "Contacted" : "New Leads",
          tag: "Cold Revival",
          source: sourceLabel.trim() || "CSV Cold Revival",
          added_via: sourceLabel.trim() || "CSV Cold Revival",
          lead_source: sourceLabel.trim() || "CSV Cold Revival",
          qualification_score: 45,
          intent_score: 45,
          notes: item.notes?.trim() || `Imported via ${sourceLabel}`,
          tcpa_consent: Boolean(sendRevivalSms || autoDialCallCenter),
          tcpa_consent_at: sendRevivalSms || autoDialCallCenter ? nowIso : null,
          last_contacted_at: outreachTriggered ? nowIso : null,
          last_activity_label: sendRevivalSms
            ? `Revival SMS Sent (${assistantName})`
            : sendRevivalEmail
            ? `Revival Email Sent (${assistantName})`
            : autoDialCallCenter
            ? "Queued in AI Call Center"
            : "CSV Imported",
          last_activity_at: nowIso,
          ...(outreachTriggered
            ? {
                qualification_data: {
                  routing_lane: "NURTURE_DRIP",
                  next_step: {
                    label: "AI Nurture SMS Check-In",
                    channel: "SMS",
                    scheduled_at: nextFollowUpIso,
                    status: "scheduled",
                  },
                },
              }
            : {}),
        };
      });

    let { data: inserted, error: insertErr } = await supabase
      .from("leads")
      .insert(rowsToInsert)
      .select();

    // Fallback in case optional metadata columns aren't present on an older schema
    if (insertErr && !inserted) {
      const fallbackRows = (rawLeads as IncomingCsvLead[])
        .slice(0, 500)
        .map((item) => {
          const rawPhone = item.phone?.trim() || "";
          return {
            ...(tenantId ? { tenant_id: tenantId } : {}),
            full_name: (item.full_name || "Imported Lead").trim(),
            email: item.email?.trim() || null,
            phone: rawPhone ? formatE164(rawPhone) || rawPhone : null,
            location: item.location?.trim() || null,
            estimated_value: Number(item.estimated_value) || 0,
            status: outreachTriggered ? "Contacted" : "New Leads",
            tag: "Cold Revival",
            lead_source: sourceLabel.trim() || "CSV Cold Revival",
            qualification_score: 45,
            intent_score: 45,
            notes: item.notes?.trim() || `Imported via ${sourceLabel}`,
            tcpa_consent: Boolean(sendRevivalSms || autoDialCallCenter),
            tcpa_consent_at:
              sendRevivalSms || autoDialCallCenter ? nowIso : null,
            last_contacted_at: outreachTriggered ? nowIso : null,
          };
        });

      const retry = await supabase
        .from("leads")
        .insert(fallbackRows)
        .select();
      inserted = retry.data;
      insertErr = retry.error;
    }

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 400 });
    }

    let emailsSent = 0;
    let smsSent = 0;
    let dialQueuedCount = 0;
    let dialSessionId: string | null = null;

    // Build natural human sender identity (never "OperReach Concierge")
    const verifiedFromAddress = extractAddressFromEnvFrom(
      process.env.RESEND_FROM_EMAIL
    );
    const senderDisplayName = agentName
      ? `${assistantName} • ${agentName} Team`
      : `${assistantName} • ${brokerageName}`;
    const formattedResendFrom = `${senderDisplayName.replace(
      /[<>"]/g,
      ""
    )} <${verifiedFromAddress}>`;

    // 1. Optional 1-Click Cold Database Revival Outreach (Human Email & SMS)
    if ((sendRevivalEmail || sendRevivalSms) && inserted) {
      for (const lead of inserted.slice(0, 100)) {
        const rawFirst = (lead.full_name || "").trim().split(/\s+/)[0] || "";
        const firstName =
          !rawFirst || /^(imported|unnamed|lead|prospect)$/i.test(rawFirst)
            ? "there"
            : rawFirst;
        const hasSpecificArea = Boolean(
          lead.location && String(lead.location).trim()
        );
        const areaText = hasSpecificArea
          ? String(lead.location).trim()
          : "the area";

        const teamPhrase = agentName
          ? `${agentName}'s team over at ${brokerageName}`
          : `${brokerageName}`;
        const askedByPhrase = agentName
          ? `${agentName} asked me to reach out and check in since it's been a while`
          : `I wanted to reach out and check in since it's been a while`;

        // Natural, human SMS that immediately answers "Who is texting me?"
        const smsRevivalBody = `Hey ${firstName}! It's ${assistantName} with ${teamPhrase}. ${askedByPhrase} — are you still thinking about making a move around ${areaText}, or staying put for now?${
          bookingUrl
            ? ` You can also grab a quick time on our calendar anytime: ${bookingUrl}`
            : " Feel free to text me back right here either way!"
        }`;

        // Natural, conversational Email (not robotic or corporate)
        const emailSubject = hasSpecificArea
          ? agentName
            ? `Checking in from ${agentName}'s team (${areaText})`
            : `Quick check-in on your ${areaText} plans`
          : agentName
          ? `Quick check-in from ${agentName}'s team`
          : `Quick real estate check-in`;

        const emailHtml = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px 20px;color:#111827;line-height:1.65;font-size:15px;">
          <p style="margin:0 0 14px;">Hi ${firstName},</p>
          <p style="margin:0 0 14px;">This is <strong>${assistantName}</strong> reaching out on behalf of <strong>${
          agentName ? `${agentName} at ${brokerageName}` : brokerageName
        }</strong>. Since it's been a little while since you last connected with us, ${
          agentName ? `${agentName} asked me` : "I wanted"
        } to check in and see how things are going!</p>
          <p style="margin:0 0 14px;">Are you still thinking about making a move around <strong>${areaText}</strong> this year, or staying put for now? If you'd like an updated list of homes or a quick look at what nearby properties are selling for right now, just reply to this email and I'll put it together for you.</p>
          ${
            bookingUrl
              ? `<p style="margin:0 0 16px;">Or if you'd rather hop on a quick 10-minute call, you can grab a time here: <a href="${bookingUrl}" style="color:#16a34a;font-weight:600;">${bookingUrl}</a></p>`
              : ""
          }
          <p style="margin:22px 0 4px;">Best,</p>
          <p style="margin:0;font-weight:600;color:#111827;">${assistantName}</p>
          <p style="margin:2px 0 0;font-size:13px;color:#4b5563;">${
            agentName
              ? `Client Concierge for ${agentName} • ${brokerageName}`
              : brokerageName
          }</p>
          ${
            agentDirectCallbackPhone
              ? `<p style="margin:2px 0 0;font-size:13px;color:#6b7280;">Direct: ${agentDirectCallbackPhone}</p>`
              : ""
          }
        </div>`;

        if (sendRevivalEmail && lead.email && process.env.RESEND_API_KEY) {
          const r = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: formattedResendFrom,
              ...(replyToEmail ? { reply_to: replyToEmail } : {}),
              to: [lead.email],
              subject: emailSubject,
              html: emailHtml,
            }),
          }).catch(() => null);
          if (r?.ok) emailsSent++;
        }

        const toPhoneE164 = lead.phone ? formatE164(lead.phone) : null;
        if (
          sendRevivalSms &&
          toPhoneE164 &&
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
                Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString(
                  "base64"
                )}`,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: new URLSearchParams({
                To: toPhoneE164,
                From: fromPhone,
                Body: `${smsRevivalBody} (Reply STOP to opt out)`,
              }),
            }
          ).catch(() => null);

          if (s?.ok) {
            smsSent++;
            await supabase.from("lead_messages").insert([
              {
                lead_id: lead.id,
                direction: "OUTBOUND",
                body: `[Cold Revival] ${smsRevivalBody}`,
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
          sessionName: `${sourceLabel.trim() || "CSV Blitz"} (${
            dialableIds.length
          } Leads)`,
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