import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import {
  canContactLeadNow,
  getMajorUsHolidayName,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://operreach.com";

const DAILY_QUEUED_SMS_BATCH_PER_TENANT = 60;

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
    const authHeader = request.headers.get("authorization");
    if (
      process.env.CRON_SECRET &&
      authHeader !== `Bearer ${process.env.CRON_SECRET}`
    ) {
      return NextResponse.json(
        { error: "Unauthorized cron call" },
        { status: 401 }
      );
    }

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const nowMs = nowDate.getTime();

    // 1. Block all automated drips & outreach on Major US Holidays!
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
    const canSendSmsNow = contactWindow.allowed;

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

    const supabase = createClient(supabaseUrl, supabaseKey);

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
        .limit(400),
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
    let ghostDripsSent = 0;
    let propertyAlertsSent = 0;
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
      const assistantName = String(tenant?.ai_assistant_name || "Alex").trim();
      const agentName = String(tenant?.agent_name || "").trim();
      const workspaceName =
        tenant?.brokerage || tenant?.name || "our real estate team";
      const bookingUrl = tenant?.booking_url || "";
      const fromPhone =
        tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
      const rawFirst = (lead.full_name || lead.name || "")
        .trim()
        .split(/\s+/)[0];
      const firstName =
        !rawFirst || /^(imported|unnamed|lead|prospect)$/i.test(rawFirst)
          ? "there"
          : rawFirst;
      const area =
        lead.location || lead.qualification_data?.location || "your area";

      // A) DRAIN QUEUED OVERNIGHT / CSV OVERFLOW SMS (During Business Hours)
      const queuedSmsStatus =
        lead.qualification_data?.revival_queue?.sms_status;
      if (
        queuedSmsStatus === "queued" &&
        canSendSmsNow &&
        lead.phone &&
        fromPhone
      ) {
        const usedToday = queuedCountPerTenant.get(tKey) || 0;
        if (usedToday < DAILY_QUEUED_SMS_BATCH_PER_TENANT) {
          const teamPhrase = agentName
            ? `${agentName}'s team at ${workspaceName}`
            : workspaceName;
          const revivalBody = `Hey ${firstName}! It's ${assistantName} with ${teamPhrase}. Just checking in — are you thinking about buying, selling, or staying put around ${area} this year?${
            bookingUrl
              ? ` Grab a quick time anytime here: ${bookingUrl}`
              : " Feel free to text me back right here!"
          } (Reply STOP to opt out)`;

          const sent = await sendTwilioSms({
            to: String(lead.phone).trim(),
            from: fromPhone,
            body: revivalBody,
          });

          if (sent) {
            queuedRevivalSmsSent++;
            queuedCountPerTenant.set(tKey, usedToday + 1);
            await Promise.all([
              supabase.from("lead_messages").insert([
                {
                  lead_id: lead.id,
                  direction: "OUTBOUND",
                  body: `[Queued Revival SMS] ${revivalBody}`,
                },
              ]),
              supabase
                .from("leads")
                .update({
                  status:
                    lead.status === "New Leads" ? "Contacted" : lead.status,
                  last_contacted_at: nowIso,
                  last_activity_label: `Revival SMS Sent (${assistantName})`,
                  last_activity_at: nowIso,
                  qualification_data: {
                    ...(lead.qualification_data || {}),
                    revival_queue: {
                      ...(lead.qualification_data?.revival_queue || {}),
                      sms_status: "sent",
                      sms_sent_at: nowIso,
                    },
                  },
                })
                .eq("id", lead.id),
            ]);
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

      // B) AUTOMATED ZIP-CODE / SAVED-SEARCH PROPERTY ALERTS (Business Hours Only)
      const savedSearch = lead.qualification_data?.saved_search;
      if (
        savedSearch &&
        canSendSmsNow &&
        lead.tcpa_consent !== false &&
        lead.phone &&
        fromPhone &&
        lead.tenant_id
      ) {
        const lastAlertAt = lead.qualification_data?.last_property_alert_at;
        const hoursSinceAlert = lastAlertAt
          ? (nowMs - new Date(lastAlertAt).getTime()) / (1000 * 60 * 60)
          : 999;

        if (hoursSinceAlert >= 24) {
          const alreadySentIds = new Set<string>(
            Array.isArray(lead.qualification_data?.sent_listing_ids)
              ? lead.qualification_data.sent_listing_ids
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
            if (
              savedSearch.zipCode &&
              !addr.includes(String(savedSearch.zipCode))
            ) {
              return false;
            }
            if (
              savedSearch.city &&
              !addr.includes(String(savedSearch.city).toLowerCase())
            ) {
              return false;
            }
            if (
              savedSearch.minBeds &&
              Number(l.beds || 0) < Number(savedSearch.minBeds)
            ) {
              return false;
            }
            if (
              savedSearch.maxPrice &&
              Number(l.price || 0) > Number(savedSearch.maxPrice)
            ) {
              return false;
            }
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
              const specs = [
                l.beds ? `${l.beds}bd` : "",
                l.baths ? `${l.baths}ba` : "",
              ]
                .filter(Boolean)
                .join("/");
              const link = wantSold ? "" : ` ${SITE_URL}/p/${l.slug || l.id}`;
              return `• ${l.address} — ${priceStr}${
                specs ? ` (${specs})` : ""
              }${link}`;
            });

            const alertSms = wantSold
              ? `Hi ${firstName}! New sold comps just posted in ${areaLabel}:\n${lines.join(
                  "\n"
                )}\nReply with your address if you'd like an updated value estimate! (Reply STOP to opt out)`
              : `Hi ${firstName}! New homes matching your ${areaLabel} search just hit the market:\n${lines.join(
                  "\n"
                )}\nReply with a day/time if you want to tour any of these! (Reply STOP to opt out)`;

            const sent = await sendTwilioSms({
              to: String(lead.phone).trim(),
              from: fromPhone,
              body: alertSms,
            });

            if (sent) {
              propertyAlertsSent++;
              const updatedIds = [...alreadySentIds, ...top.map((l) => l.id)];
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
                    qualification_data: {
                      ...(lead.qualification_data || {}),
                      sent_listing_ids: updatedIds,
                      last_property_alert_at: nowIso,
                    },
                  })
                  .eq("id", lead.id),
              ]);
              continue;
            }
          }
        }
      }

      // C) GHOST FOLLOW-UP DRIP SMS: 24h (Stage 1), 3d (Stage 2), 7d (Stage 3)
      // Fixed: allows leads where tcpa_consent is null (manual/CSV imports) as long as not opted out/DNC
      if (
        !canSendSmsNow ||
        lead.tcpa_consent === false ||
        !lead.phone ||
        !fromPhone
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

      let targetStage = 0;
      let dripText = "";

      if (stage === 0 && hoursElapsed >= 24) {
        targetStage = 1;
        dripText = `Hi ${firstName}, it's ${assistantName} with ${
          agentName ? `${agentName}'s team` : workspaceName
        } — just making sure my last note didn't get buried! Are you thinking about buying or selling around ${area}, or want recent sold comps?${
          bookingUrl ? ` Grab a 10-min slot anytime: ${bookingUrl}` : ""
        }`;
      } else if (stage === 1 && hoursElapsed >= 48) {
        targetStage = 2;
        dripText = `Hey ${firstName} — I'm pulling fresh price reductions and recent neighborhood sales in ${area} today. Reply BUYING or SELLING with your zip code and I'll text over the best matches!`;
      } else if (stage === 2 && hoursElapsed >= 96) {
        targetStage = 3;
        dripText = `Hi ${firstName}, I never want to bug you! Have you put real estate plans on hold for now, or would you still like occasional updates around ${area}?`;
      }

      if (!targetStage) continue;

      const sent = await sendTwilioSms({
        to: String(lead.phone).trim(),
        from: fromPhone,
        body: `${dripText} (Reply STOP to opt out)`,
      });

      if (sent) {
        ghostDripsSent++;
        const nextDays = targetStage === 1 ? 2 : targetStage === 2 ? 4 : 0;
        const nextFollowIso =
          nextDays > 0
            ? getNextAllowedOutreachIso(
                new Date(nowMs + nextDays * 24 * 60 * 60 * 1000)
              )
            : null;

        await Promise.all([
          supabase.from("lead_messages").insert([
            {
              lead_id: lead.id,
              direction: "OUTBOUND",
              body: `[Auto-Drip Step ${targetStage}] ${dripText}`,
            },
          ]),
          supabase
            .from("leads")
            .update({
              drip_stage: targetStage,
              last_drip_sent_at: nowIso,
              last_contacted_at: nowIso,
              last_activity_label: `Auto-Drip SMS #${targetStage}`,
              last_activity_at: nowIso,
              ...(nextFollowIso
                ? {
                    qualification_data: {
                      ...(lead.qualification_data || {}),
                      next_step: {
                        label: `Auto-Drip Follow-Up #${targetStage + 1}`,
                        scheduled_at: nextFollowIso,
                      },
                    },
                  }
                : {}),
            })
            .eq("id", lead.id),
        ]);
      }
    }

    // D) MULTI-STEP WORKFLOW ENROLLMENTS (Logs to lead_messages + schedules next step in business hours)
    let workflowStepsSent = 0;
    if (canSendSmsNow) {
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
            tenant?.twilio_phone_number ||
            process.env.TWILIO_PHONE_NUMBER ||
            "";
          const firstName = (lead.full_name || lead.name || "there").split(
            " "
          )[0];
          const rendered = String(step.message || "")
            .replace(/\{\{first_name\}\}/gi, firstName)
            .replace(/\{\{workspace_name\}\}/gi, workspaceName)
            .replace(/\{\{booking_url\}\}/gi, tenant?.booking_url || "");

          let statusLabel = "queued_for_connected_email";
          if (step.channel === "SMS" && lead.phone && fromPhone) {
            const sent = await sendTwilioSms({
              to: String(lead.phone).trim(),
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
                    body: `[Workflow: ${wf.title} • Step ${stepIdx + 1}] ${rendered}`,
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
      canSendSmsNow,
      pauseReason: contactWindow.reason || null,
      queuedRevivalSmsSent,
      ghostDripsSent,
      propertyAlertsSent,
      workflowStepsSent,
      checkedAt: nowIso,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Cron drip failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}