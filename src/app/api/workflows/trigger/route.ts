import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { sendConnectedEmail } from "@/lib/connectedEmail";
import { renderSafeDripTemplate, appendEmailUnsubscribeFooter, appendSmsOptOut, shouldSuppressGenericDripSms } from "@/lib/dripRenderer";
import { formatE164 } from "@/lib/formatE164";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";

export interface DripStep {
  day: number;
  channel: "SMS" | "Email" | "Call";
  subject?: string;
  delay_label?: string;
  message: string;
}

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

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

function isDncOrPaused(lead: any): boolean {
  if (!lead) return true;
  const st = String(lead.status || "").toLowerCase();
  return Boolean(
    lead.opted_out ||
      lead.sms_opted_out ||
      lead.qualification_data?.dnc ||
      lead.qualification_data?.ai_paused ||
      Boolean(lead.qualification_data?.win_listing) ||
      lead.outreach_track === "paused" ||
      st === "archived / dnc" ||
      st.includes("dnc") ||
      isCobrokeAgent(lead)
  );
}

function matchesWorkflowAudience(wf: any, lead: any): boolean {
  const titleLow = String(wf?.title || "").toLowerCase();
  const stage = String(wf?.trigger_stage || "New Leads");
  const leadStatus = String(lead?.status || "");
  const roleLow = String(
    lead?.lead_role || lead?.qualification_data?.asset_type || ""
  ).toLowerCase();
  const sourceHay = `${lead?.source || ""} ${lead?.added_via || ""} ${lead?.tag || ""}`.toLowerCase();

  const lastTouchIso =
    lead?.last_contacted_at || lead?.updated_at || lead?.created_at;
  const daysSilent = lastTouchIso
    ? (Date.now() - new Date(lastTouchIso).getTime()) / (86400 * 1000)
    : 0;

  if (titleLow.includes("revival")) {
    return (
      /\b(csv|import|revival|cold|old|bulk)\b/.test(sourceHay) ||
      ((leadStatus === "New Leads" || leadStatus === "Contacted") && daysSilent >= 30)
    );
  }
  if (titleLow.includes("sphere of influence") || stage === "Sphere") {
    return (
      leadStatus === "Sphere" ||
      /\b(sphere|soi|referral|friend|family|past\s*client)\b/.test(`${sourceHay} ${roleLow}`)
    );
  }
  if (titleLow.includes("36-touch") || stage === "Long-Term Nurture") {
    return (
      leadStatus === "Long-Term Nurture" ||
      lead?.qualification_data?.drip_track === "long_term" ||
      /just looking/i.test(String(lead?.last_call_status || ""))
    );
  }
  if (titleLow.includes("past-seller")) {
    return leadStatus === "Closed Deals" && roleLow.includes("sell");
  }
  if (titleLow.includes("past-buyer")) {
    return leadStatus === "Closed Deals" && !roleLow.includes("sell");
  }
  if (titleLow.includes("investor")) {
    return (leadStatus === "New Leads" || leadStatus === "Contacted") && roleLow.includes("invest");
  }
  if (titleLow.includes("seller 14-day")) {
    return (leadStatus === "New Leads" || leadStatus === "Contacted") && roleLow.includes("sell");
  }
  if (titleLow.includes("buyer 14-day")) {
    return (
      (leadStatus === "New Leads" || leadStatus === "Contacted") &&
      !roleLow.includes("sell") &&
      !roleLow.includes("invest")
    );
  }
  return leadStatus === stage;
}

export async function POST(request: Request) {
  try {
    const { tenantId, leadId, stage, workflowId, enrollExisting } =
      await request.json();

    if (!tenantId) {
      return NextResponse.json(
        { error: "tenantId is required" },
        { status: 400 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: tenant } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .single();

    const fromPhone =
      formatE164(
        tenant?.twilio_phone_number ||
          tenant?.mainline_phone_number ||
          process.env.TWILIO_PHONE_NUMBER
      ) || "";

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const contactWindow = canContactLeadNow(nowDate, tenant?.timezone || "America/New_York");
    const isManualSingleTest = Boolean(workflowId && !enrollExisting);

    let wfQuery = supabase
      .from("workflows")
      .select("*")
      .eq("tenant_id", tenantId);

    if (workflowId) {
      wfQuery = wfQuery.eq("id", workflowId);
    } else {
      wfQuery = wfQuery.eq("status", "Active");
      if (stage) {
        wfQuery = wfQuery.eq("trigger_stage", stage);
      }
    }

    const { data: matchingWorkflows } = await wfQuery;
    if (!matchingWorkflows || matchingWorkflows.length === 0) {
      return NextResponse.json({ triggered: 0, enrolled: 0, logs: [] });
    }

    let targetLeads: any[] = [];
    if (enrollExisting && matchingWorkflows[0]) {
      const wfTarget = matchingWorkflows[0];
      const { data: allTenantLeads } = await supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", tenantId)
        .neq("status", "Archived / DNC")
        .order("created_at", { ascending: false })
        .limit(300);

      targetLeads = (allTenantLeads || []).filter(
        (l) => !isDncOrPaused(l) && matchesWorkflowAudience(wfTarget, l)
      );
    } else if (leadId) {
      const { data: leadRow } = await supabase
        .from("leads")
        .select("*")
        .eq("id", leadId)
        .single();
      if (leadRow) targetLeads = [leadRow];
    } else if (isManualSingleTest) {
      targetLeads = [null];
    }

    if (targetLeads.length === 0) {
      return NextResponse.json({
        triggered: 0,
        enrolled: 0,
        queuedForBusinessHours: 0,
        skippedReason: "No eligible leads matched this workflow's audience yet.",
        logs: [],
      });
    }

    const createdLogs: any[] = [];
    let enrolledCount = 0;
    let queuedForBusinessHours = 0;

    for (const wf of matchingWorkflows) {
      const steps: DripStep[] =
        Array.isArray(wf.steps) && wf.steps.length > 0
          ? wf.steps
          : [
              {
                day: 0,
                channel: "SMS",
                delay_label: "Instant (0m)",
                message:
                  "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase}}. Buying, selling, or just exploring in {{area}}?",
              },
            ];

      const stepOne = steps[0];
      const stepOneIsEmail = String(stepOne.channel || "").toLowerCase() === "email";

      for (const lead of targetLeads) {
        if (lead && !isManualSingleTest && isDncOrPaused(lead)) continue;

        if (lead?.id && !isManualSingleTest) {
          const { data: existingEnroll } = await supabase
            .from("workflow_enrollments")
            .select("id")
            .eq("workflow_id", wf.id)
            .eq("lead_id", lead.id)
            .eq("status", "active")
            .limit(1);

          if (existingEnroll && existingEnroll.length > 0) continue;
        }

        const safeLead = lead || {
          full_name: "Test Prospect",
          location: "Jacksonville, FL",
          email: "",
          phone: "",
        };

        const rendered = renderSafeDripTemplate({
          rawBody: String(stepOne.message || ""),
          rawSubject: String(stepOne.subject || wf.title || "Quick real estate follow-up"),
          ctx: { lead: safeLead, tenant, siteUrl: SITE_URL },
        });
        // Never send a raw template with unreplaced {{tokens}}.
        if (!rendered.ok && !isManualSingleTest) continue;
        const renderedMessage = rendered.ok ? rendered.body : String(stepOne.message || "");
        const renderedSubject = rendered.ok ? rendered.subject : String(stepOne.subject || wf.title);

        const cleanPhone = formatE164(lead?.phone) || String(lead?.phone || "").trim();
        const cleanEmail = String(lead?.email || "").trim();

        // Listing drip wins: defer the instant generic text while curated
        // ZIP listing sends are active with known criteria.
        if (
          String(stepOne.channel || "").toLowerCase() === "sms" &&
          !isManualSingleTest &&
          lead?.id &&
          shouldSuppressGenericDripSms(lead)
        ) {
          const deferIso = getNextAllowedOutreachIso(
            new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
          );
          const { error: dErr } = await supabase
            .from("workflow_enrollments")
            .insert([
              {
                tenant_id: tenantId,
                workflow_id: wf.id,
                lead_id: lead.id,
                current_step_index: 0,
                status: "active",
                next_run_at: deferIso,
              },
            ]);
          if (!dErr) enrolledCount++;
          continue;
        }

        // ONLY gate SMS/Call steps outside 9 AM - 7 PM or on Holidays! Emails ALWAYS send 24/7 immediately!
        if (!stepOneIsEmail && !isManualSingleTest && !contactWindow.allowed && lead?.id) {
          const nextSafeIso = getNextAllowedOutreachIso(nowDate);
          const { error: qErr } = await supabase
            .from("workflow_enrollments")
            .insert([
              {
                tenant_id: tenantId,
                workflow_id: wf.id,
                lead_id: lead.id,
                current_step_index: 0,
                status: "active",
                next_run_at: nextSafeIso,
              },
            ]);
          if (!qErr) {
            enrolledCount++;
            queuedForBusinessHours++;
          }
          continue;
        }

        let deliveryStatus = "simulated_sent";

        if (stepOne.channel === "SMS" && cleanPhone && fromPhone) {
          const sent = await sendTwilioSms({
            to: cleanPhone,
            from: fromPhone,
            body: appendSmsOptOut(renderedMessage),
          });
          deliveryStatus = sent ? "sent_sms" : "sms_failed";

          if (sent && lead?.id) {
            await Promise.all([
              supabase.from("lead_messages").insert([
                {
                  lead_id: lead.id,
                  direction: "OUTBOUND",
                  body: `[Workflow: ${wf.title}] ${renderedMessage}`,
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
        } else if (stepOneIsEmail && cleanEmail) {
          // Emails send immediately 24/7 via Connected Gmail (with automatic Resend fallback)
          const emRes = await sendConnectedEmail({
            supabase,
            tenant,
            toEmail: cleanEmail,
            toName: lead?.full_name || lead?.name || "",
            subject: renderedSubject,
            textBody: appendEmailUnsubscribeFooter({
              textBody: renderedMessage,
              tenant,
              leadId: lead?.id,
              siteUrl: SITE_URL,
            }),
          });
          deliveryStatus = emRes.ok
            ? emRes.provider === "google"
              ? "sent_gmail"
              : "sent_email"
            : "email_failed";

          if (emRes.ok && lead?.id) {
            await Promise.all([
              supabase.from("lead_messages").insert([
                {
                  lead_id: lead.id,
                  direction: "OUTBOUND",
                  body: `[Email Sent • Workflow: ${wf.title}] Subject: ${renderedSubject}\n${renderedMessage}`,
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
        } else if (stepOne.channel === "Call" && cleanPhone && lead?.id) {
          const dialRes = await fetch(`${SITE_URL}/api/call-center/dial`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              tenantId,
              leadIds: [lead.id],
              sessionName: `Alex Workflow Call: ${wf.title}`,
            }),
          }).catch(() => null);
          deliveryStatus = dialRes?.ok ? "alex_call_launched" : "call_skipped";
        }

        const { data: logEntry } = await supabase
          .from("workflow_logs")
          .insert([
            {
              tenant_id: tenantId,
              workflow_id: wf.id,
              lead_id: lead?.id || null,
              lead_name: lead?.full_name || lead?.name || "Test Prospect",
              step_index: 1,
              channel: stepOne.channel,
              message_sent: renderedMessage,
              status: deliveryStatus,
            },
          ])
          .select()
          .single();

        if (logEntry) createdLogs.push(logEntry);

        if (lead?.id && steps.length > 1) {
          const stepTwo = steps[1];
          const rawDeltaDays = Math.max(
            0,
            Number(stepTwo.day || 0) - Number(stepOne.day || 0)
          );
          const stepTwoIsEmail = String(stepTwo.channel || "").toLowerCase() === "email";
          const rawNext =
            rawDeltaDays === 0
              ? new Date(Date.now() + 5 * 60 * 1000)
              : new Date(Date.now() + rawDeltaDays * 24 * 60 * 60 * 1000);
          const nextRunAt = stepTwoIsEmail
            ? rawNext.toISOString()
            : getNextAllowedOutreachIso(rawNext);

          await supabase
            .from("workflow_enrollments")
            .update({ status: "superseded" })
            .eq("workflow_id", wf.id)
            .eq("lead_id", lead.id)
            .eq("status", "active");

          const { error: enrollErr } = await supabase
            .from("workflow_enrollments")
            .insert([
              {
                tenant_id: tenantId,
                workflow_id: wf.id,
                lead_id: lead.id,
                current_step_index: 1,
                status: "active",
                next_run_at: nextRunAt,
              },
            ]);

          if (!enrollErr) {
            enrolledCount++;
            await supabase
              .from("leads")
              .update({
                qualification_data: {
                  ...(lead.qualification_data || {}),
                  next_step: {
                    label: `${wf.title} (Step 2 ${stepTwo.channel})`,
                    channel: stepTwo.channel,
                    scheduled_at: nextRunAt,
                  },
                },
              })
              .eq("id", lead.id);
          }
        }
      }

      if (createdLogs.length > 0) {
        await supabase
          .from("workflows")
          .update({
            triggers_count: Number(wf.triggers_count || 0) + createdLogs.length,
          })
          .eq("id", wf.id);
      }
    }

    return NextResponse.json({
      triggered: createdLogs.length,
      enrolled: enrolledCount,
      queuedForBusinessHours,
      logs: createdLogs,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Failed to trigger workflow";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}