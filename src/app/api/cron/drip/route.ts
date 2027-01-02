import { runWinListingCronTouches } from "@/lib/winListing";
import { recordActivityLog } from "@/lib/activityLogger";
import { runDailyCourtesyListingCheck } from "@/lib/courtesyVerifier";
import { runScheduledOperDealSyncAndQueueDrain } from "@/lib/operdealSync";
import { NextRequest, NextResponse } from "next/server";
import { GET as runSocialAutopostGet } from "@/app/api/cron/social-autopost/route";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { formatE164 } from "@/lib/formatE164";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { sendConnectedEmail } from "@/lib/connectedEmail";
import { ensureOperReachDripPackInstalled } from "@/lib/operreachDripPack";
import { renderSafeDripTemplate, appendEmailUnsubscribeFooter, canSendMarketingSmsUnderCap, buildSourceBasedEntrySms, shouldSuppressGenericDripSms, appendSmsOptOut } from "@/lib/dripRenderer";
import { buildGalleryCheckInSms, buildUnopenedMatchReminderSms, evaluateBehaviorFollowUp } from "@/lib/behaviorFollowUp";
import { cleanHumanAreaName } from "@/lib/cleanArea";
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
    const contactWindow = canContactLeadNow(nowDate);
    // SMS & Voice Calls pause on major US holidays and quiet hours, while Emails & Social Posts continue 24/7!
    const globalCanSendSmsNow = !holidayName && contactWindow.allowed;

    await runScheduledOperDealSyncAndQueueDrain(nowDate).catch((err) =>
      console.warn("OperDeal background sync note:", err)
    );

    if (nowDate.getUTCMinutes() % 15 < 5) {
      const socialReq = new NextRequest(`${SITE_URL}/api/cron/social-autopost`, {
        headers: process.env.CRON_SECRET
          ? { authorization: `Bearer ${process.env.CRON_SECRET}` }
          : {},
      });
      await runSocialAutopostGet(socialReq).catch((err) =>
        console.warn("Social autopost background sync note:", err)
      );
    }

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

    await runDailyCourtesyListingCheck({ supabase }).catch((err) => console.warn("Courtesy verify note:", err));
    const tenantMap = new Map((tenants || []).map((t) => [t.id, t]));
    for (const t of tenants || []) {
      await ensureOperReachDripPackInstalled({ supabase, tenant: t }).catch(() => null);
    }

    // AUTO-ENROLL ELIGIBLE LEADS INTO PRE-BUILT WORKFLOWS (so Active workflows don't sit at 0 Run)
    try {
      const [{ data: activeWfs }, { data: existingEnrolls }] = await Promise.all([
        supabase.from("workflows").select("id, tenant_id, title, trigger_stage, status").eq("status", "Active"),
        supabase.from("workflow_enrollments").select("lead_id, workflow_id"),
      ]);
      const enrolledPairs = new Set(
        (existingEnrolls || []).map((e: any) => `${e.lead_id}:${e.workflow_id}`)
      );
      const newEnrollRows: any[] = [];

      for (const l of leads || []) {
        if (
          !l.tenant_id ||
          l.opted_out ||
          l.sms_opted_out ||
          l.qualification_data?.is_cobroke_agent ||
          l.qualification_data?.dnc ||
          l.status === "Co-Broke / Agent" ||
          l.status === "Archived / DNC" ||
          l.status === "Property Tours" ||
          l.status === "Active Offers"
        ) {
          continue;
        }

        const tenantWfs = (activeWfs || []).filter((w: any) => w.tenant_id === l.tenant_id);
        if (tenantWfs.length === 0) continue;

        const roleLow = String(l.lead_role || l.qualification_data?.asset_type || "").toLowerCase();
        const sourceHay = `${l.source || ""} ${l.added_via || ""} ${l.tag || ""}`.toLowerCase();
        const lastTouchIso = l.last_contacted_at || l.updated_at || l.created_at;
        const daysSilent = lastTouchIso
          ? (nowMs - new Date(lastTouchIso).getTime()) / (86400 * 1000)
          : 0;

        const isSphere =
          l.status === "Sphere" ||
          /\b(sphere|soi|referral|friend|family)\b/.test(`${sourceHay} ${roleLow}`);
        const isStaleOrImportRevival =
          (l.status === "New Leads" || l.status === "Contacted") &&
          (/\b(csv|import|revival|cold|bulk)\b/.test(sourceHay) || daysSilent >= 45);
        const isLongTerm =
          l.qualification_data?.drip_track === "long_term" ||
          l.status === "Long-Term Nurture" ||
          /just looking/i.test(String(l.last_call_status || ""));

        let targetWf: any = null;
        if (isSphere) {
          targetWf = tenantWfs.find((w: any) => /sphere of influence/i.test(String(w.title || "")));
        } else if (isStaleOrImportRevival) {
          targetWf = tenantWfs.find((w: any) => /revival/i.test(String(w.title || "")));
        } else if (isLongTerm) {
          targetWf = tenantWfs.find((w: any) => /36-touch/i.test(String(w.title || "")));
        } else if (l.status === "New Leads" || l.status === "Contacted") {
          if (roleLow.includes("invest")) {
            targetWf = tenantWfs.find((w: any) => /investor/i.test(String(w.title || "")));
          } else if (roleLow.includes("sell")) {
            targetWf = tenantWfs.find((w: any) => /seller 14-day/i.test(String(w.title || "")));
          } else {
            targetWf = tenantWfs.find((w: any) => /buyer 14-day/i.test(String(w.title || "")));
          }
        } else if (l.status === "Closed Deals") {
          targetWf = roleLow.includes("sell")
            ? tenantWfs.find((w: any) => /past-seller/i.test(String(w.title || "")))
            : tenantWfs.find((w: any) => /past-buyer/i.test(String(w.title || "")));
        }

        if (targetWf && !enrolledPairs.has(`${l.id}:${targetWf.id}`)) {
          enrolledPairs.add(`${l.id}:${targetWf.id}`);
          // Step 1 on all core tracks starts with an Email (which can run 24/7 within 2 minutes!)
          newEnrollRows.push({
            tenant_id: l.tenant_id,
            workflow_id: targetWf.id,
            lead_id: l.id,
            status: "active",
            current_step_index: 0,
            next_run_at: new Date(nowMs + 2 * 60 * 1000).toISOString(),
          });
        }
      }

      if (newEnrollRows.length > 0) {
        await supabase.from("workflow_enrollments").insert(newEnrollRows.slice(0, 50));
      }
    } catch {}

    // Auto-heal any misclassified Realtor/Co-Broke calls (e.g., Middleton Realty) or "just looking" brush-offs before sending drips
    for (const l of leads || []) {
      const hay = `${l.full_name || ""} ${l.tag || ""} ${l.last_call_summary || ""} ${l.notes || ""}`;
      if (
        !l.qualification_data?.is_cobroke_agent &&
        /\b(middleton\s+realty|real\s+estate\s+agent|co-?broke\s+agent|discuss\s+a\s+contract)\b/i.test(hay)
      ) {
        l.lead_role = "Co-Broke Agent";
        l.status = "Co-Broke / Agent";
        l.qualification_data = {
          ...(l.qualification_data || {}),
          is_cobroke_agent: true,
          ai_paused: true,
          outreach_track: "paused",
          next_step: {
            label: "Co-Broke Agent Inquiry — Team Callback Only (AI Drips Off)",
            channel: "Agent",
            scheduled_at: null,
            status: "completed",
          },
        };
        await supabase
          .from("leads")
          .update({
            lead_role: "Co-Broke Agent",
            status: "Co-Broke / Agent",
            tag: "Co-Broke / Agent",
            last_call_status: "Co-Broke / Agent Call",
            qualification_data: l.qualification_data,
          })
          .eq("id", l.id);
        await supabase
          .from("call_logs")
          .update({ outcome: "Co-Broke / Agent Call" })
          .eq("lead_id", l.id);
      } else if (
        l.qualification_data?.drip_track !== "long_term" &&
        /\b(just\s+looking|just\s+browsing|no,?\s*no,?\s*no,?\s*thanks|not\s+interested)\b/i.test(hay)
      ) {
        const thirtyDaysOut = getNextAllowedOutreachIso(new Date(nowMs + 30 * 24 * 60 * 60 * 1000));
        l.qualification_data = {
          ...(l.qualification_data || {}),
          drip_track: "long_term",
          drip_track_label: "KW 36-Touch (30-Day Smart Check-In)",
          drip_step_index: 0,
          next_step: {
            label: "30-Day KW 36-Touch Check-In (SMS + Gmail)",
            channel: "SMS",
            scheduled_at: thirtyDaysOut,
            status: "scheduled",
            track: "long_term",
            step_index: 0,
            template: "long_soft",
          },
        };
        await supabase
          .from("leads")
          .update({
            last_call_status: "30-Day Nurture (Just Looking)",
            qualification_data: l.qualification_data,
          })
          .eq("id", l.id);
      }
    }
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
        Boolean(lead.qualification_data?.win_listing) ||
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
      const area = cleanHumanAreaName(
        lead.location || lead.qualification_data?.location || "",
        "your area"
      );
      const teamPhrase = agentName
        ? `${agentName}'s team at ${workspaceName}`
        : workspaceName;

      const track = resolveLeadDripTrack(lead);
      const callAttempts = Number(lead.qualification_data?.call_attempts || 0);

      // A) DRAIN QUEUED OVERNIGHT / HOLIDAY / CSV OVERFLOW SMS
      const queuedSmsStatus =
        lead.qualification_data?.revival_queue?.sms_status;
      if (
        queuedSmsStatus === "queued" &&
        shouldSuppressGenericDripSms(lead, nowMs)
      ) {
        // Listing drip is actively sending curated matches; the generic
        // revival text would only re-ask what the drip already knows.
        await supabase
          .from("leads")
          .update({
            qualification_data: {
              ...(lead.qualification_data || {}),
              revival_queue: {
                ...(lead.qualification_data?.revival_queue || {}),
                sms_status: "suppressed_zip_drip",
                sms_suppressed_at: nowIso,
              },
            },
          })
          .eq("id", lead.id);
        continue;
      }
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
              : `Hey ${firstName}, it's ${assistantName} with ${teamPhrase}. Buying, selling, or staying put in ${area} this year?${
                  bookingUrl ? ` Book here: ${bookingUrl}` : ""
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

      // Rule 2: Ready-now / booked tour / active offer / signed agreement bypasses automated chasing drips
      if (
        lead.status === "Closed Deals" ||
        lead.status === "Active Offers" ||
        lead.status === "Fav Offers" ||
        lead.status === "Property Tours" ||
        lead.status === "Co-Broke / Agent" ||
        Boolean(lead.agreement_signed || lead.qualification_data?.agreement_signed)
      ) {
        continue;
      }

      // A3) 1-TIME 20-MIN POST-GALLERY CHECK-IN SMS (ONLY IF NO INBOUND REPLY)
      const qGallery = lead.qualification_data || {};
      if (
        qGallery.photos_link_opened === true &&
        !qGallery.photos_followup_sent_at &&
        qGallery.photos_first_opened_at &&
        canSendSmsNow &&
        toPhone &&
        fromPhone
      ) {
        const minsSinceOpen =
          (nowMs - new Date(qGallery.photos_first_opened_at).getTime()) / (1000 * 60);
        if (minsSinceOpen >= 20) {
          const { count: realInboundCount } = await supabase
            .from("lead_messages")
            .select("id", { count: "exact", head: true })
            .eq("lead_id", lead.id)
            .eq("direction", "INBOUND");

          if (!realInboundCount || realInboundCount === 0) {
            const gCap = await canSendMarketingSmsUnderCap({
              supabase,
              leadId: lead.id,
              nowMs,
            });
            if (gCap.allowed) {
              const propName =
                qGallery.photos_listing_address ||
                qGallery.property_address ||
                "the property";
              const galleryCheckInBody = buildGalleryCheckInSms({
                firstName,
                persona: {
                  assistantName,
                  teamPhraseShort: agentName ? `${agentName}'s team` : workspaceName,
                },
                propName,
              });

              const sentGallerySms = await sendTwilioSms({
                to: toPhone,
                from: fromPhone,
                body: galleryCheckInBody,
              });

              if (sentGallerySms) {
                await Promise.all([
                  supabase.from("lead_messages").insert([
                    {
                      lead_id: lead.id,
                      direction: "OUTBOUND",
                      body: `[Post-Gallery Check-In] ${galleryCheckInBody}`,
                    },
                  ]),
                  supabase
                    .from("leads")
                    .update({
                      last_contacted_at: nowIso,
                      last_activity_label: "Post-Gallery Check-In SMS Sent",
                      last_activity_at: nowIso,
                      qualification_data: {
                        ...qGallery,
                        photos_followup_sent_at: nowIso,
                        photos_followup_listing_id: qGallery.photos_listing_id || null,
                      },
                    })
                    .eq("id", lead.id),
                ]);
                scheduledNextStepSmsSent++;
                continue;
              }
            }
          } else {
            // Lead already replied — mark follow-up suppressed so we never check again
            await supabase
              .from("leads")
              .update({
                qualification_data: {
                  ...qGallery,
                  photos_followup_sent_at: nowIso,
                  photos_followup_suppressed: "lead_replied",
                },
              })
              .eq("id", lead.id);
          }
        }
      }


      // A4) 1-TIME UNOPENED MATCH-LIST REMINDER (48h-14d after send, never
      // opened, no reply since): offer to narrow by price/location/beds
      // instead of just repeating the link. Once only, under the cap.
      const zdReminder = (lead.qualification_data?.zip_drip || {}) as Record<string, any>;
      if (
        zdReminder.enabled === true &&
        !zdReminder.confirmed &&
        !zdReminder.confirmationReminderSentAt &&
        Number(zdReminder.openCount || 0) === 0 &&
        zdReminder.lastSentAt &&
        canSendSmsNow &&
        toPhone &&
        fromPhone
      ) {
        const hoursSinceSent =
          (nowMs - new Date(zdReminder.lastSentAt).getTime()) / (3600 * 1000);
        if (hoursSinceSent >= 48 && hoursSinceSent <= 14 * 24) {
          const { count: inboundSinceSend } = await supabase
            .from("lead_messages")
            .select("id", { count: "exact", head: true })
            .eq("lead_id", lead.id)
            .eq("direction", "INBOUND")
            .not("body", "like", "[Link Opened]%")
            .gte("created_at", zdReminder.lastSentAt);
          const rCap = await canSendMarketingSmsUnderCap({
            supabase,
            leadId: lead.id,
            nowMs,
          });
          const rDecision = evaluateBehaviorFollowUp({
            lead,
            nowMs,
            hasRecentInboundReply: Boolean(inboundSinceSend && inboundSinceSend > 0),
            capAllowed: rCap.allowed,
          });
          if (rDecision.action === "send") {
            const areaLabel =
              (Array.isArray(zdReminder.towns) && zdReminder.towns[0]) ||
              (Array.isArray(zdReminder.cityStateQueries) && zdReminder.cityStateQueries[0]) ||
              (Array.isArray(zdReminder.zipCodes) && zdReminder.zipCodes.length > 0
                ? `ZIP ${zdReminder.zipCodes.join(", ")}`
                : area);
            const reminderBody = buildUnopenedMatchReminderSms({
              firstName,
              persona: {
                assistantName,
                teamPhraseShort: agentName ? `${agentName}'s team` : workspaceName,
              },
              areaLabel,
              matchPageUrl:
                zdReminder.matchPageUrl || `${SITE_URL}/p/matches/${lead.id}`,
            });
            const sentReminder = await sendTwilioSms({
              to: toPhone,
              from: fromPhone,
              body: reminderBody,
            });
            if (sentReminder) {
              await Promise.all([
                supabase.from("lead_messages").insert([
                  {
                    lead_id: lead.id,
                    direction: "OUTBOUND",
                    body: `[Unopened Match Reminder] ${reminderBody}`,
                  },
                ]),
                supabase
                  .from("leads")
                  .update({
                    last_contacted_at: nowIso,
                    last_activity_label: "Unopened Match Reminder SMS Sent",
                    last_activity_at: nowIso,
                    qualification_data: {
                      ...(lead.qualification_data || {}),
                      zip_drip: {
                        ...zdReminder,
                        confirmationReminderSentAt: nowIso,
                      },
                    },
                  })
                  .eq("id", lead.id),
              ]);
              scheduledNextStepSmsSent++;
              continue;
            }
          }
        }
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

            const alertCap = await canSendMarketingSmsUnderCap({
              supabase,
              leadId: lead.id,
              nowMs,
            });
            const alertSms = appendSmsOptOut(
              wantSold
                ? `Hi ${firstName}, ${assistantName} with ${teamPhrase} — new sold comps in ${areaLabel}:\n${lines.join("\n")}\nWant an updated value estimate for your home?`
                : `Hi ${firstName}, ${assistantName} with ${teamPhrase} — new ${areaLabel} matches:\n${lines.join("\n")}\nReply with a day/time to tour any of these.`
            );

            const sent = alertCap.allowed && await sendTwilioSms({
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
                recordActivityLog({
                  tenantId: lead.tenant_id,
                  leadId: lead.id,
                  leadName: lead.full_name || "Lead",
                  leadPhone: toPhone,
                  category: "sms_outbound",
                  title: `Auto Property Alert SMS -> ${lead.full_name || toPhone}`,
                  detail: alertSms,
                  href: "/leads",
                }),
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

        // Listing drip wins: a zip-owned next_step is not a generic track
        // step (it has no template) and must never render a generic
        // check-in. Generic track SMS/email steps defer while the ZIP
        // listing drip is actively sending with known criteria.
        const isZipDripOwnedStep = /zip property drip/i.test(stepLabel);
        if (isZipDripOwnedStep) {
          continue;
        }
        if (
          (stepChannel.includes("sms") || stepChannel.includes("email")) &&
          shouldSuppressGenericDripSms(lead, nowMs)
        ) {
          const deferIso = getNextAllowedOutreachIso(
            new Date(nowMs + 7 * 24 * 60 * 60 * 1000),
            tz
          );
          await supabase
            .from("leads")
            .update({
              qualification_data: {
                ...currentQual,
                next_step: {
                  ...nextStep,
                  scheduled_at: deferIso,
                  suppressed_reason: "zip_drip_active",
                },
              },
            })
            .eq("id", lead.id);
          if (skippedPastDueSample.length < 15) {
            skippedPastDueSample.push({
              name: lead.full_name || lead.name || lead.id,
              reason: "suppressed_zip_drip_active",
              label: stepLabel,
              channel: stepChannel,
            });
          }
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
          if (!toPhone && lead.email) {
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
            const smsCap = await canSendMarketingSmsUnderCap({
              supabase,
              leadId: lead.id,
              nowMs,
            });
            if (!smsCap.allowed) {
              continue;
            }

            const sourceEntryOverride =
              Number(nextStep.step_index ?? 0) === 0 && !currentQual.source_entry_sent
                ? buildSourceBasedEntrySms({ lead, tenant, siteUrl: SITE_URL })
                : null;

            const followUpBody =
              sourceEntryOverride ||
              renderTrackSmsMessage({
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
              await recordActivityLog({
                tenantId: lead.tenant_id,
                leadId: lead.id,
                leadName: lead.full_name || lead.name || "Lead",
                leadPhone: toPhone,
                category: "sms_outbound",
                title: `Auto Drip SMS (${stepLabel}) -> ${lead.full_name || toPhone}`,
                detail: followUpBody,
                href: "/leads",
              });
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
                  textBody: appendEmailUnsubscribeFooter({ textBody: followUpBody, tenant, leadId: lead.id, siteUrl: SITE_URL }),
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

      if (shouldSuppressGenericDripSms(lead, nowMs)) continue;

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

    // D) MULTI-STEP WORKFLOW ENROLLMENTS (Emails run 24/7; SMS & Calls obey daytime/holiday window)
    let workflowStepsSent = 0;
    {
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
            Boolean(lead.qualification_data?.win_listing) ||
            isCobrokeAgent(lead)
          ) {
            await supabase
              .from("workflow_enrollments")
              .update({ status: "stopped", updated_at: nowIso })
              .eq("id", enrollment.id);
            continue;
          }

          // Rule 3: Any reply pauses automation immediately — and if the conversation goes quiet for 7 days (and not booked/DNC), auto-resumes at the next unsent step!
          const { data: latestInbound } = await supabase
            .from("lead_messages")
            .select("id, created_at")
            .eq("lead_id", lead.id)
            .eq("direction", "INBOUND")
            .gte("created_at", enrollment.enrolled_at || enrollment.created_at)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (latestInbound?.created_at) {
            const silenceMs = nowMs - new Date(latestInbound.created_at).getTime();
            const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
            if (
              lead.status === "Property Tours" ||
              lead.status === "Active Offers" ||
              lead.status === "Closed Deals"
            ) {
              await supabase
                .from("workflow_enrollments")
                .update({ status: "booked_completed", updated_at: nowIso })
                .eq("id", enrollment.id);
              continue;
            }
            if (silenceMs < SEVEN_DAYS_MS) {
              const resumeIso = getNextAllowedOutreachIso(
                new Date(new Date(latestInbound.created_at).getTime() + SEVEN_DAYS_MS)
              );
              await supabase
                .from("workflow_enrollments")
                .update({ next_run_at: resumeIso, updated_at: nowIso })
                .eq("id", enrollment.id);
              continue;
            }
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
          const safeRender = renderSafeDripTemplate({
            rawBody: String(step.message || ""),
            rawSubject: String(step.subject || wf.title || ""),
            ctx: { lead, tenant, siteUrl: SITE_URL },
          });
          if (!safeRender.ok) {
            continue;
          }
          const rendered = safeRender.body;

          const chanLow = String(step.channel || "SMS").toLowerCase();

          // Hold SMS & Voice Calls until allowed non-holiday daytime window, while letting Emails fire 24/7!
          if (chanLow !== "email" && !globalCanSendSmsNow) {
            const deferIso = getNextAllowedOutreachIso(nowDate);
            await supabase
              .from("workflow_enrollments")
              .update({ next_run_at: deferIso, updated_at: nowIso })
              .eq("id", enrollment.id);
            continue;
          }

          let statusLabel = "skipped_missing_contact";
          if (chanLow === "call" && lead.phone && Number(lead.qualification_data?.call_attempts || 0) < 4) {
            const dialRes = await fetch(`${SITE_URL}/api/call-center/dial`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                tenantId: enrollment.tenant_id,
                leadIds: [lead.id],
                sessionName: `Alex Workflow Call: ${wf.title}`,
              }),
            }).catch(() => null);
            statusLabel = dialRes?.ok ? "alex_call_launched" : "call_skipped";
          } else if (chanLow === "email") {
            if (lead.email) {
              const wfEm = await sendConnectedEmail({
                supabase,
                tenant,
                toEmail: lead.email,
                toName: lead.full_name || lead.name || "",
                subject: safeRender.subject || step.subject || `${wf.title} — ${String(tenant?.agent_name || "").trim() || workspaceName}`,
                textBody: appendEmailUnsubscribeFooter({
                  textBody: rendered,
                  tenant,
                  leadId: lead.id,
                  siteUrl: SITE_URL,
                }),
              });
              statusLabel = wfEm.ok
                ? wfEm.provider === "google"
                  ? "sent_gmail"
                  : "sent_email"
                : "email_failed";
              if (wfEm.ok) {
                connectedEmailsSent++;
                await Promise.all([
                  supabase.from("lead_messages").insert([
                    {
                      lead_id: lead.id,
                      direction: "OUTBOUND",
                      body: `[Email Sent • Workflow: ${wf.title}] Subject: ${safeRender.subject}\n${rendered}`,
                    },
                  ]),
                  supabase
                    .from("leads")
                    .update({
                      last_contacted_at: nowIso,
                      last_activity_label: `Workflow Email Sent (${wf.title})`,
                      last_activity_at: nowIso,
                    })
                    .eq("id", lead.id),
                ]);
              }
            } else {
              statusLabel = "skipped_no_email";
            }
          } else if (chanLow === "sms") {
            if (shouldSuppressGenericDripSms(lead, nowMs)) {
              // Listing drip wins: defer the generic workflow text a week
              // instead of stacking it on curated listing sends.
              const deferIso = getNextAllowedOutreachIso(
                new Date(nowMs + 7 * 24 * 60 * 60 * 1000)
              );
              await supabase
                .from("workflow_enrollments")
                .update({ next_run_at: deferIso, updated_at: nowIso })
                .eq("id", enrollment.id);
              continue;
            }
            const wfSmsCap = await canSendMarketingSmsUnderCap({ supabase, leadId: lead.id, nowMs });
            if (!wfSmsCap.allowed) {
              // Defer by 20h instead of dropping the SMS step!
              const deferSmsIso = getNextAllowedOutreachIso(new Date(nowMs + 20 * 60 * 60 * 1000));
              await supabase
                .from("workflow_enrollments")
                .update({ next_run_at: deferSmsIso, updated_at: nowIso })
                .eq("id", enrollment.id);
              continue;
            }
            if (lead.phone && fromPhone) {
              const sent = await sendTwilioSms({
                to: formatE164(lead.phone) || String(lead.phone).trim(),
                from: fromPhone,
                body: appendSmsOptOut(rendered),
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
          }

          await Promise.all([
            supabase.from("workflow_logs").insert([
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
            ]),
            supabase
              .from("workflows")
              .update({
                triggers_count: Number(wf.triggers_count || 0) + 1,
              })
              .eq("id", wf.id),
          ]);

          workflowStepsSent++;

          const nextStep = steps[stepIdx + 1];
          if (nextStep) {
            const rawDeltaDays = Math.max(
              0,
              Number(nextStep.day || 0) - Number(step.day || 0)
            );
            const nextIsEmail = String(nextStep.channel || "").toLowerCase() === "email";
            const rawNextDate =
              rawDeltaDays === 0
                ? new Date(nowMs + 5 * 60 * 1000)
                : new Date(nowMs + rawDeltaDays * 24 * 60 * 60 * 1000);
            const nextRunAt = nextIsEmail
              ? rawNextDate.toISOString()
              : getNextAllowedOutreachIso(rawNextDate);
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

    const winListingStats = await runWinListingCronTouches(supabase, nowIso);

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
      winListingSmsSent: winListingStats.sentSms,
      winListingEmailsSent: winListingStats.sentEmail,
      skippedPastDueSample,
      checkedAt: nowIso,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Cron drip failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}