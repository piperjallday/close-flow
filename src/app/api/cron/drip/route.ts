import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { formatE164 } from "@/lib/formatE164";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { sendConnectedEmail } from "@/lib/connectedEmail";
import {
  canContactLeadNow,
  getMajorUsHolidayName,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";
import {
  resolveLeadDripTrack,
  buildNextTrackStep,
  renderTrackSmsMessage,
  DRIP_TRACK_LABELS,
} from "@/lib/dripTracks";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://operreach.com";

const DAILY_QUEUED_SMS_BATCH_PER_TENANT = 60;

async function isAuthorizedCronOrUser(request: Request): Promise<boolean> {
  const rawSecret = process.env.CRON_SECRET;
  if (!rawSecret) return true;

  const trimmed = rawSecret.trim().replace(/^["']|["']$/g, "");
  const authHeader = (request.headers.get("authorization") || "").trim();
  const url = new URL(request.url);
  const querySecret = (url.searchParams.get("secret") || "").trim();

  if (
    authHeader === `Bearer ${rawSecret}` ||
    authHeader === `Bearer ${trimmed}` ||
    querySecret === trimmed
  ) {
    return true;
  }

  try {
    const serverSupabase = await createServerSupabase();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();
    if (user) return true;
  } catch {}

  return false;
}

function isCobrokeAgent(lead: any): boolean {
  if (!lead) return false;
  if (lead.qualification_data?.is_cobroke_agent) return true;
  if (lead.outreach_track === "paused") return true;
  const roleStr = String(lead.lead_role || "").toLowerCase();
  const tagStr = String(lead.tag || "").toLowerCase();
  return (
    roleStr.includes("agent") ||
    tagStr.includes("co-broke") ||
    tagStr.includes("agent")
  );
}

function isDncOrOptedOut(lead: any): boolean {
  if (!lead) return true;
  const statusStr = String(lead.status || "").toLowerCase();
  const tagStr = String(lead.tag || "").toLowerCase();
  return Boolean(
    lead.sms_opted_out ||
      lead.opted_out ||
      statusStr.includes("dnc") ||
      statusStr.includes("archived") ||
      statusStr.includes("do not call") ||
      tagStr.includes("dnc") ||
      lead.qualification_data?.dnc
  );
}

export async function GET(request: Request) {
  try {
    if (!(await isAuthorizedCronOrUser(request))) {
      return NextResponse.json(
        { error: "Unauthorized cron call" },
        { status: 401 }
      );
    }

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const nowMs = nowDate.getTime();

    const holidayName = getMajorUsHolidayName(nowDate);
    if (holidayName) {
      return NextResponse.json({
        success: true,
        paused: true,
        reason: `Outreach paused for ${holidayName}`,
        checkedAt: nowIso,
      });
    }

    const contactWindow = canContactLeadNow(nowDate);
    const globalCanSendSmsNow = contactWindow.allowed;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { error: "Missing Supabase credentials" },
        { status: 500 }
      );
    }

    const supabase = createAdminClient(supabaseUrl, supabaseKey);

    const [
      { data: tenants },
      { data: leads, error: leadsErr },
      { data: allListings },
    ] = await Promise.all([
      supabase.from("tenants").select("*"),
      supabase
        .from("leads")
        .select("*")
        .neq("status", "Archived / DNC")
        .order("created_at", { ascending: false })
        .limit(1000),
      supabase
        .from("listings")
        .select(
          "id, slug, tenant_id, address, price, beds, baths, sqft, status, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(300),
    ]);

    if (leadsErr || !leads) {
      return NextResponse.json(
        { error: leadsErr?.message || "Could not load leads" },
        { status: 500 }
      );
    }

    const tenantMap = new Map((tenants || []).map((t) => [t.id, t]));
    const fallbackTenant = tenants?.[0];

    const listingsByTenant = new Map<string, any[]>();
    for (const l of allListings || []) {
      if (!l.tenant_id) continue;
      const arr = listingsByTenant.get(l.tenant_id) || [];
      arr.push(l);
      listingsByTenant.set(l.tenant_id, arr);
    }

    let queuedRevivalSmsSent = 0;
    let scheduledNextStepSmsSent = 0;
    let recalibratedTracks = 0;
    let ghostDripsSent = 0;
    let propertyAlertsSent = 0;
    let smsSendFailures = 0;
    let connectedEmailsSent = 0;
    const skippedPastDueSample: Array<Record<string, any>> = [];
    const queuedCountPerTenant = new Map<string, number>();

    for (const lead of leads) {
      if (
        isDncOrOptedOut(lead) ||
        lead.qualification_data?.ai_paused ||
        isCobrokeAgent(lead)
      ) {
        continue;
      }

      const tenant =
        (lead.tenant_id && tenantMap.get(lead.tenant_id)) || fallbackTenant;
      const tKey = tenant?.id || "default";
      const tenantHoursCfg = tenant?.mainline_config?.outreach_hours || {};
      const tz = tenantHoursCfg.timeZone || tenant?.timezone || "America/New_York";
      const canSendSmsNow = canContactLeadNow(nowDate, tz, tenantHoursCfg).allowed;
      const assistantName = String(tenant?.ai_assistant_name || "Alex").trim();
      const agentName = String(tenant?.agent_name || "").trim();
      const workspaceName =
        tenant?.brokerage || tenant?.name || "our real estate team";
      const bookingUrl = tenant?.booking_url || "";
      const fromPhone =
        formatE164(
          tenant?.twilio_phone_number ||
            tenant?.mainline_phone_number ||
            tenant?.retell_from_number ||
            process.env.TWILIO_PHONE_NUMBER
        ) || "";
      const toPhone = formatE164(lead.phone) || String(lead.phone || "").trim();

      const rawFirst = (lead.full_name || lead.name || "")
        .trim()
        .split(/\s+/)[0];
      const firstName =
        !rawFirst || /^(imported|unnamed|lead|prospect|inbound)$/i.test(rawFirst)
          ? "there"
          : rawFirst;
      const area =
        lead.location || lead.qualification_data?.location || "your area";
      const teamPhrase = agentName
        ? `${agentName}'s team at ${workspaceName}`
        : workspaceName;

      const track = resolveLeadDripTrack(lead);
      const callAttempts = Number(lead.qualification_data?.call_attempts || 0);

      // A) DRAIN QUEUED OVERNIGHT / HOLIDAY / CSV OVERFLOW SMS
      const queuedSmsStatus =
        lead.qualification_data?.revival_queue?.sms_status;
      if (queuedSmsStatus === "queued" && canSendSmsNow && toPhone && fromPhone) {
        const usedToday = queuedCountPerTenant.get(tKey) || 0;
        if (usedToday < DAILY_QUEUED_SMS_BATCH_PER_TENANT) {
          const revivalBody =
            track === "ad_speed"
              ? renderTrackSmsMessage({
                  template: "ad_day1",
                  track,
                  lead,
                  firstName,
                  area,
                  assistantName,
                  agentName,
                  workspaceName,
                  bookingUrl,
                  siteUrl: SITE_URL,
                  tenantId: tenant?.id || "",
                })
              : `Hey ${firstName}! It's ${assistantName} with ${teamPhrase}. Just checking in - are you thinking about buying, selling, or staying put around ${area} this year?${
                  bookingUrl
                    ? ` Grab a quick time anytime here: ${bookingUrl}`
                    : " Feel free to text me back right here!"
                } (Reply STOP to opt out)`;

          const sent = await sendTwilioSms({
            to: toPhone,
            from: fromPhone,
            body: revivalBody,
          });

          if (sent) {
            queuedRevivalSmsSent++;
            queuedCountPerTenant.set(tKey, usedToday + 1);

            const nextStepAfterRevival = !lead.last_called_at
              ? {
                  label:
                    track === "ad_speed"
                      ? "Ad Speed-to-Lead Outbound Call"
                      : "Queued AI Outbound Call",
                  channel: "Call",
                  scheduled_at: nowIso,
                  status: "scheduled",
                  track,
                  step_index: 0,
                }
              : buildNextTrackStep({
                  lead,
                  track,
                  stepIndex: 0,
                  nowMs,
                  timeZone: tz,
                  callAttempts,
                });

            await Promise.all([
              supabase.from("lead_messages").insert([
                {
                  lead_id: lead.id,
                  direction: "OUTBOUND",
                  body: `[Queued ${DRIP_TRACK_LABELS[track]} SMS] ${revivalBody}`,
                },
              ]),
              supabase
                .from("leads")
                .update({
                  status:
                    lead.status === "New Leads" ? "Contacted" : lead.status,
                  last_contacted_at: nowIso,
                  last_activity_label: `Welcome/Revival SMS Sent (${assistantName})`,
                  last_activity_at: nowIso,
                  qualification_data: {
                    ...(lead.qualification_data || {}),
                    drip_track: track,
                    drip_track_label: DRIP_TRACK_LABELS[track],
                    drip_step_index: 0,
                    next_step: nextStepAfterRevival,
                    revival_queue: {
                      ...(lead.qualification_data?.revival_queue || {}),
                      sms_status: "sent",
                      sms_sent_at: nowIso,
                    },
                  },
                })
                .eq("id", lead.id),
            ]);
          } else {
            smsSendFailures++;
          }
        }
        continue;
      }

      if (
        lead.status === "Closed Deals" ||
        lead.status === "Active Offers" ||
        lead.status === "Fav Offers"
      ) {
        continue;
      }

      // B) AUTOMATED SAVED-SEARCH PROPERTY ALERTS
      let currentQual = lead.qualification_data || {};
      const savedSearch = currentQual.saved_search;
      if (savedSearch && canSendSmsNow && toPhone && fromPhone && lead.tenant_id) {
        const lastAlertAt = currentQual.last_property_alert_at;
        const hoursSinceAlert = lastAlertAt
          ? (nowMs - new Date(lastAlertAt).getTime()) / (1000 * 60 * 60)
          : 999;

        if (hoursSinceAlert >= 24) {
          const alreadySentIds = new Set<string>(
            Array.isArray(currentQual.sent_listing_ids)
              ? currentQual.sent_listing_ids
              : []
          );
          const wantSold = savedSearch.listingType === "sold";
          const tenantListings = listingsByTenant.get(lead.tenant_id) || [];

          const freshMatches = tenantListings.filter((l) => {
            if (alreadySentIds.has(l.id)) return false;
            const st = String(l.status || "").toLowerCase();
            const isSold = st.includes("sold") || st.includes("closed");
            if (wantSold && !isSold) return false;
            if (!wantSold && isSold) return false;

            const addr = String(l.address || "").toLowerCase();
            if (savedSearch.zipCode && !addr.includes(String(savedSearch.zipCode))) return false;
            if (savedSearch.city && !addr.includes(String(savedSearch.city).toLowerCase())) return false;
            if (savedSearch.minBeds && Number(l.beds || 0) < Number(savedSearch.minBeds)) return false;
            if (savedSearch.maxPrice && Number(l.price || 0) > Number(savedSearch.maxPrice)) return false;
            return true;
          });

          if (freshMatches.length > 0) {
            const top = freshMatches.slice(0, 3);
            const areaLabel = savedSearch.zipCode
              ? `zip ${savedSearch.zipCode}`
              : savedSearch.city || area;
            const lines = top.map((l) => {
              const priceStr = l.price
                ? `$${Number(l.price).toLocaleString()}`
                : "Call for price";
              const specs = [l.beds ? `${l.beds}bd` : "", l.baths ? `${l.baths}ba` : ""]
                .filter(Boolean)
                .join("/");
              const link = wantSold ? "" : ` ${SITE_URL}/p/${l.slug || l.id}`;
              return `- ${l.address} - ${priceStr}${specs ? ` (${specs})` : ""}${link}`;
            });

            const alertSms = wantSold
              ? `Hi ${firstName}! New sold comps just posted in ${areaLabel}:\n${lines.join("\n")}\nReply with your address if you'd like an updated value estimate! (Reply STOP to opt out)`
              : `Hi ${firstName}! New homes matching your ${areaLabel} search just hit the market:\n${lines.join("\n")}\nReply with a day/time if you want to tour any of these! (Reply STOP to opt out)`;

            const sent = await sendTwilioSms({
              to: toPhone,
              from: fromPhone,
              body: alertSms,
            });

            if (sent) {
              propertyAlertsSent++;
              const updatedIds = [...alreadySentIds, ...top.map((l) => l.id)];
              currentQual = {
                ...currentQual,
                sent_listing_ids: updatedIds,
                last_property_alert_at: nowIso,
              };
              await Promise.all([
                supabase.from("lead_messages").insert([
                  {
                    lead_id: lead.id,
                    direction: "OUTBOUND",
                    body: `[Auto Property Alert] ${alertSms}`,
                  },
                ]),
                supabase
                  .from("leads")
                  .update({
                    last_contacted_at: nowIso,
                    last_activity_label: "Auto Property Alert Sent",
                    last_activity_at: nowIso,
                    qualification_data: currentQual,
                  })
                  .eq("id", lead.id),
              ]);
              continue;
            }
          }
        }
      }

      // A2) TRACK-BASED SCHEDULED NEXT_STEPS
      const nextStep = currentQual.next_step;
      if (nextStep?.scheduled_at) {
        const stepStatus = String(nextStep.status || "").toLowerCase();
        const schedMs = new Date(nextStep.scheduled_at).getTime();
        const stepChannel = String(nextStep.channel || "").toLowerCase();
        const stepLabel = String(nextStep.label || "");

        if (
          !Number.isNaN(schedMs) &&
          schedMs - nowMs > 65 * 24 * 60 * 60 * 1000 &&
          track !== "long_term" &&
          !currentQual.drip_track
        ) {
          const anchorMs = lead.last_contacted_at
            ? new Date(lead.last_contacted_at).getTime()
            : nowMs;
          const rescuedStep = buildNextTrackStep({
            lead,
            track,
            stepIndex: 1,
            nowMs: Number.isNaN(anchorMs) ? nowMs : anchorMs,
            timeZone: tz,
            callAttempts,
          });
          await supabase
            .from("leads")
            .update({
              qualification_data: {
                ...currentQual,
                drip_track: track,
                drip_track_label: DRIP_TRACK_LABELS[track],
                drip_step_index: rescuedStep.step_index,
                next_step: rescuedStep,
              },
            })
            .eq("id", lead.id);
          recalibratedTracks++;
          continue;
        }

        const isAgentOrManual =
          stepChannel === "agent" ||
          stepChannel === "manual" ||
          stepChannel === "none" ||
          /confirm showing|operdeal|co-broke|archived|blocked|paused|transferred live/i.test(
            stepLabel
          );

        const isHandledByVoiceBlitz =
          stepChannel.includes("call") ||
          stepChannel.includes("voice") ||
          /ai follow-up call|queued for next business window|queued overnight|speed-to-lead|scheduled:.*blitz|outbound call|voice check-in/i.test(
            stepLabel
          );

        if (Number.isNaN(schedMs) || schedMs > nowMs) {
          continue;
        }

        if (isAgentOrManual || isHandledByVoiceBlitz) {
          if (skippedPastDueSample.length < 15) {
            skippedPastDueSample.push({
              name: lead.full_name || lead.name || lead.id,
              reason: isAgentOrManual ? "agent_task" : "delegated_to_voice_blitz",
              label: stepLabel,
              channel: stepChannel,
            });
          }
          continue;
        }

        if (!toPhone || !fromPhone) {
          if (!toPhone && lead.email && canSendSmsNow && tenant?.mainline_config?.connected_email?.access_token) {
            const emailOnlyBody = renderTrackSmsMessage({
              template: nextStep.template,
              track,
              lead,
              firstName,
              area,
              assistantName,
              agentName,
              workspaceName,
              bookingUrl,
              siteUrl: SITE_URL,
              tenantId: tenant?.id || "",
            });
            const emOnlyRes = await sendConnectedEmail({
              supabase,
              tenant,
              toEmail: lead.email,
              toName: lead.full_name || lead.name || "",
              subject: `${agentName || workspaceName} — ${area} Home Follow-Up`,
              textBody: emailOnlyBody,
            });
            if (emOnlyRes.ok) {
              connectedEmailsSent++;
              const currentIdx = typeof nextStep.step_index === "number" ? nextStep.step_index : 0;
              const advancedStep = buildNextTrackStep({
                lead,
                track,
                stepIndex: currentIdx + 1,
                nowMs,
                timeZone: tz,
                callAttempts,
              });
              await Promise.all([
                supabase.from("lead_messages").insert([
                  {
                    lead_id: lead.id,
                    direction: "OUTBOUND",
                    body: `[Connected Gmail Sent • ${stepLabel}] To ${lead.email}: ${emailOnlyBody.replace(/\s*\(Reply STOP to opt out\)\s*/gi, "")}`,
                  },
                ]),
                supabase
                  .from("leads")
                  .update({
                    last_contacted_at: nowIso,
                    last_activity_label: `Gmail Follow-Up Sent (${stepLabel})`,
                    last_activity_at: nowIso,
                    qualification_data: {
                      ...currentQual,
                      next_step: advancedStep,
                    },
                  })
                  .eq("id", lead.id),
              ]);
              continue;
            }
          }
          if (!toPhone) {
            await supabase
              .from("leads")
              .update({
                qualification_data: {
                  ...currentQual,
                  next_step: {
                    label: "Email Lead (No Phone on File)",
                    channel: "Email",
                    scheduled_at: null,
                    status: "completed",
                  },
                },
              })
              .eq("id", lead.id);
          }
          if (skippedPastDueSample.length < 15) {
            skippedPastDueSample.push({
              name: lead.full_name || lead.name || lead.id,
              reason: !toPhone ? "cleared_missing_lead_phone" : "missing_tenant_from_phone",
              label: stepLabel,
            });
          }
          continue;
        }

        if (
          canSendSmsNow &&
          stepStatus !== "sent" &&
          stepStatus !== "completed" &&
          stepStatus !== "stopped" &&
          stepStatus !== "paused" &&
          stepStatus !== "failed"
        ) {
          const usedToday = queuedCountPerTenant.get(tKey) || 0;
          if (usedToday < DAILY_QUEUED_SMS_BATCH_PER_TENANT) {
            const followUpBody = renderTrackSmsMessage({
              template: nextStep.template,
              track,
              lead,
              firstName,
              area,
              assistantName,
              agentName,
              workspaceName,
              bookingUrl,
              siteUrl: SITE_URL,
              tenantId: tenant?.id || "",
            });

            const sent = await sendTwilioSms({
              to: toPhone,
              from: fromPhone,
              body: followUpBody,
            });

            if (sent) {
              scheduledNextStepSmsSent++;
              queuedCountPerTenant.set(tKey, usedToday + 1);
              const currentIdx =
                typeof nextStep.step_index === "number"
                  ? nextStep.step_index
                  : Number(currentQual.drip_step_index ?? 0);

              const advancedStep = buildNextTrackStep({
                lead,
                track,
                stepIndex: currentIdx + 1,
                nowMs,
                timeZone: tz,
                callAttempts,
              });

              let emailLogRow: any = null;
              if (lead.email && tenant?.mainline_config?.connected_email?.access_token) {
                const emRes = await sendConnectedEmail({
                  supabase,
                  tenant,
                  toEmail: lead.email,
                  toName: lead.full_name || lead.name || "",
                  subject: `${agentName || workspaceName} — Quick Check-In (${area})`,
                  textBody: followUpBody,
                });
                if (emRes.ok) {
                  connectedEmailsSent++;
                  emailLogRow = {
                    lead_id: lead.id,
                    direction: "OUTBOUND",
                    body: `[Connected Gmail Sent • ${stepLabel}] To ${lead.email}: ${followUpBody.replace(/\s*\(Reply STOP to opt out\)\s*/gi, "")}`,
                  };
                }
              }

              await Promise.all([
                supabase.from("lead_messages").insert(
                  [
                    {
                      lead_id: lead.id,
                      direction: "OUTBOUND",
                      body: `[${DRIP_TRACK_LABELS[track]} - ${stepLabel}] ${followUpBody}`,
                    },
                    emailLogRow,
                  ].filter(Boolean)
                ),
                supabase
                  .from("leads")
                  .update({
                    status:
                      lead.status === "New Leads" ? "Contacted" : lead.status,
                    last_contacted_at: nowIso,
                    last_activity_label: `${stepLabel} Sent`,
                    last_activity_at: nowIso,
                    qualification_data: {
                      ...currentQual,
                      drip_track: track,
                      drip_track_label: DRIP_TRACK_LABELS[track],
                      drip_step_index: advancedStep.step_index,
                      next_step: {
                        ...advancedStep,
                        last_sent_label: stepLabel,
                        last_sent_at: nowIso,
                      },
                    },
                  })
                  .eq("id", lead.id),
              ]);
              continue;
            } else {
              smsSendFailures++;
              const attempts = Number(nextStep.attempts || 0) + 1;
              const canPivotToVoice =
                !currentQual.sms_undeliverable && callAttempts < 3;

              const fallbackStep =
                attempts < 2 && !currentQual.sms_undeliverable
                  ? { ...nextStep, attempts }
                  : canPivotToVoice
                  ? {
                      label: "Voice Check-In Call (Landline / SMS Undeliverable)",
                      channel: "Call",
                      scheduled_at: getNextAllowedOutreachIso(
                        new Date(nowMs + 4 * 60 * 60 * 1000),
                        tz
                      ),
                      status: "scheduled",
                      track,
                      step_index: Number(nextStep.step_index ?? 0),
                    }
                  : {
                      label: "SMS Undeliverable (Landline or Carrier Block)",
                      channel: "None",
                      scheduled_at: null,
                      status: "failed",
                      attempts,
                    };

              await supabase
                .from("leads")
                .update({
                  qualification_data: {
                    ...currentQual,
                    ...(attempts >= 2 ? { sms_undeliverable: true } : {}),
                    next_step: fallbackStep,
                  },
                })
                .eq("id", lead.id);

              if (skippedPastDueSample.length < 15) {
                skippedPastDueSample.push({
                  name: lead.full_name || lead.name || lead.id,
                  reason: "twilio_send_returned_false",
                  attempts,
                  nextAction: fallbackStep.label,
                });
              }
              continue;
            }
          }
        }
        continue;
      }

      // C) ENROLL LEGACY LEADS WITHOUT A NEXT_STEP
      if (
        !canSendSmsNow ||
        !toPhone ||
        !fromPhone ||
        nextStep?.status === "stopped" ||
        nextStep?.status === "paused"
      ) {
        continue;
      }

      const stage = Number(lead.drip_stage || 0);
      if (stage >= 3) continue;

      const { count: inboundCount } = await supabase
        .from("lead_messages")
        .select("id", { count: "exact", head: true })
        .eq("lead_id", lead.id)
        .eq("direction", "INBOUND");

      if ((inboundCount || 0) > 0) continue;

      const anchorTime =
        lead.last_drip_sent_at || lead.last_contacted_at || lead.created_at;
      const hoursElapsed = anchorTime
        ? (nowMs - new Date(anchorTime).getTime()) / (1000 * 60 * 60)
        : 0;

      if (hoursElapsed < 24) continue;

      const firstStepPreview = buildNextTrackStep({
        lead,
        track,
        stepIndex: 0,
        nowMs,
        timeZone: tz,
        callAttempts,
      });

      const dripBody = renderTrackSmsMessage({
        template: firstStepPreview.template,
        track,
        lead,
        firstName,
        area,
        assistantName,
        agentName,
        workspaceName,
        bookingUrl,
        siteUrl: SITE_URL,
        tenantId: tenant?.id || "",
      });

      const sent = await sendTwilioSms({
        to: toPhone,
        from: fromPhone,
        body: dripBody,
      });

      if (sent) {
        ghostDripsSent++;
        const enrolledNextStep = buildNextTrackStep({
          lead,
          track,
          stepIndex: 1,
          nowMs,
          timeZone: tz,
          callAttempts,
        });

        await Promise.all([
          supabase.from("lead_messages").insert([
            {
              lead_id: lead.id,
              direction: "OUTBOUND",
              body: `[${DRIP_TRACK_LABELS[track]} Kickoff] ${dripBody}`,
            },
          ]),
          supabase
            .from("leads")
            .update({
              drip_stage: stage + 1,
              last_drip_sent_at: nowIso,
              last_contacted_at: nowIso,
              last_activity_label: `${DRIP_TRACK_LABELS[track]} SMS`,
              last_activity_at: nowIso,
              qualification_data: {
                ...currentQual,
                drip_track: track,
                drip_track_label: DRIP_TRACK_LABELS[track],
                drip_step_index: enrolledNextStep.step_index,
                next_step: enrolledNextStep,
              },
            })
            .eq("id", lead.id),
        ]);
      } else {
        smsSendFailures++;
      }
    }

    // D) MULTI-STEP WORKFLOW ENROLLMENTS
    let workflowStepsSent = 0;
    if (globalCanSendSmsNow) {
      try {
        const { data: dueEnrollments } = await supabase
          .from("workflow_enrollments")
          .select("*")
          .eq("status", "active")
          .lte("next_run_at", nowIso)
          .limit(100);

        for (const enrollment of dueEnrollments || []) {
          const [{ data: wf }, { data: lead }] = await Promise.all([
            supabase
              .from("workflows")
              .select("*")
              .eq("id", enrollment.workflow_id)
              .single(),
            supabase
              .from("leads")
              .select("*")
              .eq("id", enrollment.lead_id)
              .single(),
          ]);

          if (
            !wf ||
            wf.status !== "Active" ||
            !lead ||
            isDncOrOptedOut(lead) ||
            lead.qualification_data?.ai_paused ||
            isCobrokeAgent(lead)
          ) {
            await supabase
              .from("workflow_enrollments")
              .update({ status: "stopped", updated_at: nowIso })
              .eq("id", enrollment.id);
            continue;
          }

          const { count: repliesSinceEnroll } = await supabase
            .from("lead_messages")
            .select("id", { count: "exact", head: true })
            .eq("lead_id", lead.id)
            .eq("direction", "INBOUND")
            .gte("created_at", enrollment.enrolled_at || enrollment.created_at);

          if ((repliesSinceEnroll || 0) > 0) {
            await supabase
              .from("workflow_enrollments")
              .update({ status: "replied_stopped", updated_at: nowIso })
              .eq("id", enrollment.id);
            continue;
          }

          const steps = Array.isArray(wf.steps) ? wf.steps : [];
          const stepIdx = Number(enrollment.current_step_index ?? 0);
          const step = steps[stepIdx];

          if (!step) {
            await supabase
              .from("workflow_enrollments")
              .update({ status: "completed", updated_at: nowIso })
              .eq("id", enrollment.id);
            continue;
          }

          const tenant = tenantMap.get(enrollment.tenant_id) || fallbackTenant;
          const workspaceName =
            tenant?.brokerage || tenant?.name || "our real estate team";
          const fromPhone =
            formatE164(
              tenant?.twilio_phone_number ||
                tenant?.mainline_phone_number ||
                process.env.TWILIO_PHONE_NUMBER
            ) || "";
          const firstName = (lead.full_name || lead.name || "there").split(" ")[0];
          const rendered = String(step.message || "")
            .replace(/\{\{first_name\}\}/gi, firstName)
            .replace(/\{\{workspace_name\}\}/gi, workspaceName)
            .replace(/\{\{booking_url\}\}/gi, tenant?.booking_url || "");

          let statusLabel = "queued_for_connected_email";
          if (
            String(step.channel || "").toLowerCase() === "email" &&
            lead.email &&
            tenant?.mainline_config?.connected_email?.access_token
          ) {
            const wfEm = await sendConnectedEmail({
              supabase,
              tenant,
              toEmail: lead.email,
              toName: lead.full_name || lead.name || "",
              subject: step.subject || `${wf.title} — ${String(tenant?.agent_name || "").trim() || workspaceName}`,
              textBody: rendered,
            });
            statusLabel = wfEm.ok ? "sent_gmail" : "email_failed";
            if (wfEm.ok) {
              connectedEmailsSent++;
              await Promise.all([
                supabase.from("lead_messages").insert([
                  {
                    lead_id: lead.id,
                    direction: "OUTBOUND",
                    body: `[Connected Gmail Sent • Workflow: ${wf.title}] To ${lead.email}: ${rendered}`,
                  },
                ]),
                supabase
                  .from("leads")
                  .update({
                    last_contacted_at: nowIso,
                    last_activity_label: `Workflow Gmail Sent (${wf.title})`,
                    last_activity_at: nowIso,
                  })
                  .eq("id", lead.id),
              ]);
            }
          }
          if (step.channel === "SMS" && lead.phone && fromPhone) {
            const sent = await sendTwilioSms({
              to: formatE164(lead.phone) || String(lead.phone).trim(),
              from: fromPhone,
              body: `${rendered} (Reply STOP to opt out)`,
            });
            statusLabel = sent ? "sent_sms" : "sms_failed";

            if (sent) {
              await Promise.all([
                supabase.from("lead_messages").insert([
                  {
                    lead_id: lead.id,
                    direction: "OUTBOUND",
                    body: `[Workflow: ${wf.title} - Step ${stepIdx + 1}] ${rendered}`,
                  },
                ]),
                supabase
                  .from("leads")
                  .update({
                    last_contacted_at: nowIso,
                    last_activity_label: `Workflow SMS (${wf.title})`,
                    last_activity_at: nowIso,
                  })
                  .eq("id", lead.id),
              ]);
            }
          }

          await supabase.from("workflow_logs").insert([
            {
              tenant_id: enrollment.tenant_id,
              workflow_id: wf.id,
              lead_id: lead.id,
              lead_name: lead.full_name || lead.name || "Prospect",
              step_index: stepIdx + 1,
              channel: step.channel,
              message_sent: rendered,
              status: statusLabel,
            },
          ]);

          workflowStepsSent++;

          const nextStep = steps[stepIdx + 1];
          if (nextStep) {
            const deltaDays = Math.max(
              1,
              Number(nextStep.day || stepIdx + 2) - Number(step.day || 0)
            );
            const nextRunAt = getNextAllowedOutreachIso(
              new Date(nowMs + deltaDays * 24 * 60 * 60 * 1000)
            );
            await Promise.all([
              supabase
                .from("workflow_enrollments")
                .update({
                  current_step_index: stepIdx + 1,
                  next_run_at: nextRunAt,
                  updated_at: nowIso,
                })
                .eq("id", enrollment.id),
              supabase
                .from("leads")
                .update({
                  qualification_data: {
                    ...(lead.qualification_data || {}),
                    next_step: {
                      label: `${wf.title} (Step ${stepIdx + 2} ${nextStep.channel})`,
                      channel: nextStep.channel,
                      scheduled_at: nextRunAt,
                    },
                  },
                })
                .eq("id", lead.id),
            ]);
          } else {
            await supabase
              .from("workflow_enrollments")
              .update({ status: "completed", updated_at: nowIso })
              .eq("id", enrollment.id);
          }
        }
      } catch {}
    }

    return NextResponse.json({
      success: true,
      canSendSmsNow: globalCanSendSmsNow,
      pauseReason: contactWindow.reason || null,
      totalLeadsScanned: leads.length,
      queuedRevivalSmsSent,
      scheduledNextStepSmsSent,
      recalibratedTracks,
      ghostDripsSent,
      propertyAlertsSent,
      workflowStepsSent,
      smsSendFailures,
      connectedEmailsSent,
      skippedPastDueSample,
      checkedAt: nowIso,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Cron drip failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}