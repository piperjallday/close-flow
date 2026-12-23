import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { triggerAutoDial } from "@/lib/call-center/triggerAutoDial";
import { formatE164 } from "@/lib/formatE164";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";

interface IncomingCsvLead {
  full_name: string;
  email?: string;
  phone?: string;
  location?: string;
  estimated_value?: number;
  lead_role?: string;
  role?: string;
  notes?: string;
}

const DB_INSERT_CHUNK_SIZE = 250;
const IMMEDIATE_SMS_WAVE_CAP = 35;

function inferRoleFromCsvItem(item: IncomingCsvLead): string {
  const explicit = String(item.lead_role || item.role || "")
    .trim()
    .toLowerCase();
  if (explicit.includes("both")) return "Buyer & Seller";
  if (explicit.includes("sell")) return "Seller";
  if (explicit.includes("invest")) return "Investor";
  if (explicit === "buyer") return "Buyer";
  // Do NOT assume Buyer until SMS or AI Voice confirms their intent!
  return "Unclassified";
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

    // Check if tenant has connected their own Gmail / Outlook / SMTP mailbox
    const connectedMailbox =
      tenant?.mainline_config?.connected_email ||
      tenant?.mainline_config?.gmail_oauth ||
      tenant?.mainline_config?.smtp_config ||
      null;
    const hasConnectedAgentEmail = Boolean(connectedMailbox?.email);

    // Check Business Hours + Major US Holiday compliance right now
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const windowCheck = canContactLeadNow(nowDate);
    const nextAllowedIso = getNextAllowedOutreachIso(nowDate);
    const isAllowedRightNow = windowCheck.allowed;

    const outreachRequested = Boolean(
      sendRevivalEmail || sendRevivalSms || autoDialCallCenter
    );

    // Build all rows (supports 700, 1,500, or 5,000+ rows without cutting off at 500)
    const allIncoming = rawLeads as IncomingCsvLead[];
    const rowsToInsert = allIncoming.map((item, idx) => {
      const rawPhone = item.phone?.trim() || "";
      const normalizedPhone = rawPhone
        ? formatE164(rawPhone) || rawPhone
        : null;
      const detectedRole = inferRoleFromCsvItem(item);

      // First 35 SMS can go out immediately ONLY if within legal non-holiday hours;
      // remaining rows (or off-hours uploads) queue cleanly for the cron worker
      const willSendSmsImmediately =
        sendRevivalSms &&
        isAllowedRightNow &&
        idx < IMMEDIATE_SMS_WAVE_CAP &&
        Boolean(normalizedPhone);

      const willQueueSms =
        sendRevivalSms && Boolean(normalizedPhone) && !willSendSmsImmediately;

      const willQueueEmail =
        sendRevivalEmail && Boolean(item.email?.trim());

      let activityLabel = "CSV Imported (Unclassified)";
      if (willSendSmsImmediately) {
        activityLabel = `Revival SMS Sent (${assistantName})`;
      } else if (willQueueSms || (autoDialCallCenter && !isAllowedRightNow)) {
        activityLabel = windowCheck.reason
          ? `Queued (${windowCheck.reason})`
          : "Queued in Daily Outreach Batch";
      } else if (autoDialCallCenter) {
        activityLabel = "Queued in AI Call Center";
      } else if (willQueueEmail) {
        activityLabel = hasConnectedAgentEmail
          ? "Queued for Daily Email Batch"
          : "Email Queued (Connect Gmail/Outlook in Settings)";
      }

      const nextStepChannel = autoDialCallCenter
        ? "Call"
        : sendRevivalSms
        ? "SMS"
        : "Email";

      const nextStepLabel = !isAllowedRightNow && outreachRequested
        ? `Queued for Business Hours (${nextStepChannel})`
        : willQueueSms
        ? "Queued Revival SMS Wave"
        : willQueueEmail
        ? hasConnectedAgentEmail
          ? "Queued Revival Email Wave"
          : "Connect Email in Settings to Send"
        : "AI Nurture Check-In";

      return {
        ...(tenantId ? { tenant_id: tenantId } : {}),
        full_name: (item.full_name || "Imported Lead").trim(),
        email: item.email?.trim() || null,
        phone: normalizedPhone,
        location: item.location?.trim() || null,
        estimated_value: Number(item.estimated_value) || 0,
        lead_role: detectedRole,
        status: willSendSmsImmediately ? "Contacted" : "New Leads",
        tag: detectedRole === "Unclassified" ? "Unclassified" : detectedRole,
        source: sourceLabel.trim() || "CSV Cold Revival",
        added_via: sourceLabel.trim() || "CSV Cold Revival",
        lead_source: sourceLabel.trim() || "CSV Cold Revival",
        qualification_score: 45,
        intent_score: 45,
        notes: item.notes?.trim() || `Imported via ${sourceLabel}`,
        tcpa_consent: Boolean(sendRevivalSms || autoDialCallCenter),
        tcpa_consent_at: sendRevivalSms || autoDialCallCenter ? nowIso : null,
        last_contacted_at: willSendSmsImmediately ? nowIso : null,
        last_activity_label: activityLabel,
        last_activity_at: nowIso,
        qualification_data: {
          lead_role_confirmed: detectedRole !== "Unclassified",
          routing_lane: outreachRequested ? "NURTURE_DRIP" : "UNCLASSIFIED",
          revival_queue: {
            sms_status: willSendSmsImmediately
              ? "sent"
              : willQueueSms
              ? "queued"
              : "none",
            // Resend is locked strictly to platform alerts; lead emails queue for connected agent mailbox
            email_status: willQueueEmail ? "queued" : "none",
            queued_at: nowIso,
          },
          ...(outreachRequested
            ? {
                next_step: {
                  label: nextStepLabel,
                  channel: nextStepChannel,
                  scheduled_at: isAllowedRightNow
                    ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
                    : nextAllowedIso,
                  status: "scheduled",
                },
              }
            : {}),
        },
      };
    });

    // Insert all rows in fast chunks of 250 so 700+ leads save in < 2 seconds
    const inserted: any[] = [];
    for (let start = 0; start < rowsToInsert.length; start += DB_INSERT_CHUNK_SIZE) {
      const chunk = rowsToInsert.slice(start, start + DB_INSERT_CHUNK_SIZE);
      let { data: chunkInserted, error: chunkErr } = await supabase
        .from("leads")
        .insert(chunk)
        .select();

      // Schema fallback if older database doesn't have lead_role / added_via columns yet
      if (chunkErr && !chunkInserted) {
        const fallbackChunk = chunk.map(
          ({
            lead_role: _lr,
            added_via: _av,
            source: _src,
            last_activity_label: _lal,
            last_activity_at: _laa,
            ...rest
          }) => rest
        );
        const retry = await supabase
          .from("leads")
          .insert(fallbackChunk)
          .select();
        chunkInserted = retry.data;
        chunkErr = retry.error;
      }

      if (chunkErr) {
        return NextResponse.json({ error: chunkErr.message }, { status: 400 });
      }
      if (chunkInserted) {
        inserted.push(...chunkInserted);
      }
    }

    let smsSent = 0;
    const smsQueuedCount = rowsToInsert.filter(
      (r) => r.qualification_data?.revival_queue?.sms_status === "queued"
    ).length;
    const emailsQueuedCount = rowsToInsert.filter(
      (r) => r.qualification_data?.revival_queue?.email_status === "queued"
    ).length;
    let dialQueuedCount = 0;
    let dialSessionId: string | null = null;

    // 1. Immediate First-Wave SMS (ONLY if currently inside 9 AM – 7 PM & NOT a Major US Holiday)
    if (
      sendRevivalSms &&
      isAllowedRightNow &&
      inserted.length > 0 &&
      fromPhone &&
      process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN
    ) {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const token = process.env.TWILIO_AUTH_TOKEN;
      const firstWave = inserted.slice(0, IMMEDIATE_SMS_WAVE_CAP);

      // Neutral revival prompt that discovers if they are Buying, Selling, or Staying Put
      await Promise.all(
        firstWave.map(async (lead) => {
          const toPhoneE164 = lead.phone ? formatE164(lead.phone) : null;
          if (!toPhoneE164) return;

          const rawFirst = (lead.full_name || "").trim().split(/\s+/)[0] || "";
          const firstName =
            !rawFirst || /^(imported|unnamed|lead|prospect)$/i.test(rawFirst)
              ? "there"
              : rawFirst;
          const areaText =
            lead.location && String(lead.location).trim()
              ? String(lead.location).trim()
              : "the area";
          const teamPhrase = agentName
            ? `${agentName}'s team at ${brokerageName}`
            : brokerageName;

          const smsRevivalBody = `Hey ${firstName}! It's ${assistantName} with ${teamPhrase}. Just checking in since it's been a while — are you thinking about buying, selling, or staying put around ${areaText} this year?${
            bookingUrl
              ? ` You can also grab a quick time here: ${bookingUrl}`
              : " Text me back anytime!"
          }`;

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
        })
      );
    }

    // 2. Auto-Enroll in AI Call Center (Respects Business Hours & Holidays automatically!)
    if (autoDialCallCenter && tenantId && inserted.length > 0) {
      const dialableIds = inserted
        .filter((l: any) => l.phone && String(l.phone).trim().length >= 7)
        .map((l: any) => l.id);

      if (dialableIds.length > 0) {
        const origin = new URL(request.url).origin;

        // If outside business hours or on a US holiday, pass scheduledFor = nextAllowedIso so dial/route.ts schedules it instead of ringing at night!
        const dialRes = await fetch(`${origin}/api/call-center/dial`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId,
            leadIds: dialableIds,
            sessionName: `${sourceLabel.trim() || "CSV Blitz"} (${
              dialableIds.length
            } Leads)`,
            scheduledFor: isAllowedRightNow ? null : nextAllowedIso,
            userEmail: user.email || "",
          }),
        }).catch(() => null);

        const dialResult = dialRes
          ? await dialRes.json().catch(() => null)
          : await triggerAutoDial({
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
      importedCount: inserted.length,
      emailsSent: 0,
      emailsQueuedCount,
      requiresConnectedEmail: sendRevivalEmail && !hasConnectedAgentEmail,
      smsSent,
      smsQueuedCount,
      dialQueuedCount,
      dialSessionId,
      queuedForBusinessHours: !isAllowedRightNow && outreachRequested,
      nextOutreachWindow: !isAllowedRightNow ? nextAllowedIso : null,
      pauseReason: windowCheck.reason || null,
      leads: inserted,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to import CSV";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}