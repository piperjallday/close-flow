import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";

export interface DripStep {
  day: number;
  channel: "SMS" | "Email";
  delay_label: string;
  message: string;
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

function isDncOrPaused(lead: any): boolean {
  if (!lead) return true;
  const st = String(lead.status || "").toLowerCase();
  return Boolean(
    lead.opted_out ||
      lead.sms_opted_out ||
      lead.qualification_data?.dnc ||
      lead.qualification_data?.ai_paused ||
      lead.outreach_track === "paused" ||
      st === "archived / dnc" ||
      st.includes("dnc") ||
      isCobrokeAgent(lead)
  );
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

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data: tenant } = await supabase
      .from("tenants")
      .select("id, name, brokerage, twilio_phone_number, booking_url, mainline_config")
      .eq("id", tenantId)
      .single();

    const workspaceName =
      tenant?.brokerage || tenant?.name || "OperReach Real Estate";
    const fromPhone =
      tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
    const connectedMailbox =
      tenant?.mainline_config?.connected_email?.email || "";

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const contactWindow = canContactLeadNow(nowDate);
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

    // Build target lead list (either single lead or bulk enrollExisting for matching stage)
    let targetLeads: any[] = [];
    if (enrollExisting && matchingWorkflows[0]) {
      const triggerStage = matchingWorkflows[0].trigger_stage || "New Leads";
      const { data: stageLeads } = await supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("status", triggerStage)
        .neq("status", "Archived / DNC")
        .order("created_at", { ascending: false })
        .limit(100);
      targetLeads = (stageLeads || []).filter((l) => !isDncOrPaused(l));
    } else if (leadId) {
      const { data: leadRow } = await supabase
        .from("leads")
        .select("*")
        .eq("id", leadId)
        .single();
      if (leadRow) targetLeads = [leadRow];
    } else if (isManualSingleTest) {
      // Simulated prospect test
      targetLeads = [null];
    }

    if (targetLeads.length === 0) {
      return NextResponse.json({
        triggered: 0,
        enrolled: 0,
        queuedForBusinessHours: 0,
        skippedReason: "No eligible active leads found in this stage.",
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
                message: `Hi {{first_name}}, thanks for connecting with {{workspace_name}}! How can our team help you today?`,
              },
            ];

      const stepOne = steps[0];

      for (const lead of targetLeads) {
        if (lead && !isManualSingleTest && isDncOrPaused(lead)) {
          continue;
        }

        // Prevent duplicate active enrollment for bulk enrollExisting or auto-triggers
        if (lead?.id && !isManualSingleTest) {
          const { data: existingEnroll } = await supabase
            .from("workflow_enrollments")
            .select("id")
            .eq("workflow_id", wf.id)
            .eq("lead_id", lead.id)
            .eq("status", "active")
            .limit(1);

          if (existingEnroll && existingEnroll.length > 0) {
            continue;
          }

          const tenMinsAgo = new Date(
            Date.now() - 10 * 60 * 1000
          ).toISOString();
          const { data: recentDup } = await supabase
            .from("workflow_logs")
            .select("id")
            .eq("workflow_id", wf.id)
            .eq("lead_id", lead.id)
            .gte("created_at", tenMinsAgo)
            .limit(1);

          if (recentDup && recentDup.length > 0) {
            continue;
          }
        }

        const firstName = (lead?.full_name || lead?.name || "there")
          .trim()
          .split(/\s+/)[0];
        const cleanPhone = String(lead?.phone || "").trim();
        const cleanEmail = String(lead?.email || "").trim();

        const renderedMessage = String(stepOne.message || "")
          .replace(/\{\{first_name\}\}/gi, firstName)
          .replace(/\{\{workspace_name\}\}/gi, workspaceName)
          .replace(/\{\{booking_url\}\}/gi, tenant?.booking_url || "");

        // If automated trigger fires outside 9 AM - 7 PM or on a US Holiday, queue Step 1 cleanly for next business morning!
        if (!isManualSingleTest && !contactWindow.allowed && lead?.id) {
          const nextSafeIso = getNextAllowedOutreachIso(nowDate);
          try {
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
          } catch {}

          await supabase
            .from("leads")
            .update({
              qualification_data: {
                ...(lead.qualification_data || {}),
                next_step: {
                  label: `${wf.title} (Step 1)`,
                  scheduled_at: nextSafeIso,
                },
              },
            })
            .eq("id", lead.id);
          continue;
        }

        let deliveryStatus = "simulated_sent";

        if (stepOne.channel === "SMS" && cleanPhone && fromPhone) {
          const sent = await sendTwilioSms({
            to: cleanPhone,
            from: fromPhone,
            body: `${renderedMessage} (Reply STOP to opt out)`,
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
        } else if (stepOne.channel === "Email" && cleanEmail) {
          // Resend is reserved for system alerts only — lead emails route through Connected Mailbox
          deliveryStatus = connectedMailbox
            ? "queued_for_connected_email"
            : "needs_connected_email";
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

        // Enroll lead for Step 2+ on a compliant non-holiday business day
        if (lead?.id && steps.length > 1) {
          const stepTwo = steps[1];
          const delayDays = Math.max(
            1,
            Number(stepTwo.day || 1) - Number(stepOne.day || 0)
          );
          const rawNext = new Date(
            Date.now() + delayDays * 24 * 60 * 60 * 1000
          );
          const nextRunAt = getNextAllowedOutreachIso(rawNext);

          try {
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
                      scheduled_at: nextRunAt,
                    },
                  },
                })
                .eq("id", lead.id);
            }
          } catch {}
        }
      }

      if (createdLogs.length > 0) {
        await supabase
          .from("workflows")
          .update({
            triggers_count:
              Number(wf.triggers_count || 0) + createdLogs.length,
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