import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const { event, call } = payload;

    if (!call) {
      return NextResponse.json({ received: true });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const meta = call.metadata || {};
    const callLogId = meta.callLogId;
    const sessionId = meta.sessionId;
    const leadId = meta.leadId;
    const tenantId = meta.tenantId;
    const partnerLenderId = meta.partnerLenderId;

    // 1. Live state: Call Connected / In Progress
    if (event === "call_started") {
      if (callLogId) {
        await supabase
          .from("call_logs")
          .update({
            status: "in_progress",
            summary: "Connected — AI ISA qualifying live...",
            updated_at: new Date().toISOString(),
          })
          .eq("id", callLogId);
      }
      if (leadId) {
        await supabase
          .from("leads")
          .update({ last_call_status: "Live on Call" })
          .eq("id", leadId);
      }
      return NextResponse.json({ received: true, state: "in_progress" });
    }

    // 2. Post-Call Completion & Analysis
    if (event === "call_analyzed" || event === "call_ended") {
      if (event === "call_ended" && !call.call_analysis && !payload.simulated) {
        if (callLogId) {
          await supabase
            .from("call_logs")
            .update({
              duration_seconds: Math.round(Number(call.duration_ms || 0) / 1000),
              recording_url: call.recording_url || null,
              transcript: call.transcript || null,
              summary: "Call ended — generating AI qualification summary...",
              updated_at: new Date().toISOString(),
            })
            .eq("id", callLogId);
        }
        return NextResponse.json({ received: true, state: "analyzing" });
      }

      // Check existing callLog so we don't double-bill or double-count lender referrals
      const [{ data: tenant }, { data: lead }, { data: existingLog }] =
        await Promise.all([
          tenantId
            ? supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle()
            : Promise.resolve({ data: null }),
          leadId
            ? supabase.from("leads").select("*").eq("id", leadId).maybeSingle()
            : Promise.resolve({ data: null }),
          callLogId
            ? supabase
                .from("call_logs")
                .select("id, status, outcome")
                .eq("id", callLogId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ]);

      const alreadyProcessed = Boolean(
        existingLog &&
          ["completed", "voicemail", "transferred"].includes(existingLog.status)
      );

      const analysis = call.call_analysis || {};
      const custom = analysis.custom_analysis_data || {};
      const inVoicemail =
        Boolean(analysis.in_voicemail) || custom.status === "voicemail";
      const durationMs = Number(call.duration_ms || 0);
      const durationSec = Math.round(durationMs / 1000);
      const transcript = String(call.transcript || "").trim();
      const summary =
        analysis.call_summary ||
        (inVoicemail
          ? "Reached voicemail — queued instant SMS follow-up."
          : "AI qualification call completed.");

      const wasTransferredToLender =
        custom.call_outcome === "Lender Transfer" ||
        custom.outcome === "Lender Transfer" ||
        (/transfer/i.test(String(call.disconnection_reason || "")) &&
          /lender|pre-approv|loan|financing/i.test(`${summary} ${transcript}`)) ||
        (/lender|pre-approv/i.test(summary) &&
          /transfer|connect|routed/i.test(summary));

      const outcome = wasTransferredToLender
        ? "Lender Transfer"
        : custom.call_outcome ||
          custom.outcome ||
          (inVoicemail
            ? "Voicemail + SMS"
            : /offer/i.test(summary)
            ? "Offer Ready"
            : /tour|saturday|sunday|appointment|booked|call back/i.test(summary)
            ? "Hot Appointment"
            : "Nurture Drip");

      const finalCallStatus = inVoicemail
        ? "voicemail"
        : outcome === "Lender Transfer"
        ? "transferred"
        : "completed";

      // Update call_logs row
      if (callLogId) {
        await supabase
          .from("call_logs")
          .update({
            retell_call_id: call.call_id || null,
            status: finalCallStatus,
            outcome,
            duration_seconds: durationSec,
            transcript,
            summary,
            recording_url: call.recording_url || null,
            extracted_data: custom,
            updated_at: new Date().toISOString(),
          })
          .eq("id", callLogId);
      }

      // Increment Partner Lender referrals_count (once per transferred call)
      if (!alreadyProcessed && outcome === "Lender Transfer" && tenantId) {
        let targetLender: any = null;

        if (partnerLenderId) {
          const { data } = await supabase
            .from("partner_lenders")
            .select("id, referrals_count")
            .eq("id", partnerLenderId)
            .maybeSingle();
          targetLender = data;
        }

        if (!targetLender) {
          const { data } = await supabase
            .from("partner_lenders")
            .select("id, referrals_count")
            .eq("tenant_id", tenantId)
            .eq("is_active", true)
            .limit(1)
            .maybeSingle();
          targetLender = data;
        }

        if (targetLender?.id) {
          await supabase
            .from("partner_lenders")
            .update({
              referrals_count: Number(targetLender.referrals_count || 0) + 1,
            })
            .eq("id", targetLender.id);
        }
      }

      // Real-Time Voice Billing (Master Account only — skips custom API key & simulator)
      if (
        !alreadyProcessed &&
        !payload.simulated &&
        tenant &&
        !tenant.retell_api_key &&
        durationMs > 0
      ) {
        const billedMinutes = Math.max(1, Math.ceil(durationMs / 60000));
        const remainingIncluded = Math.max(
          0,
          (tenant.included_voice_minutes ?? 150) -
            (tenant.used_voice_minutes ?? 0)
        );
        const minutesFromIncluded = Math.min(billedMinutes, remainingIncluded);
        const overageMinutes = billedMinutes - minutesFromIncluded;
        const overageCostCents = overageMinutes * 30; // $0.30/min overage rate

        await supabase
          .from("tenants")
          .update({
            used_voice_minutes:
              (tenant.used_voice_minutes ?? 0) + minutesFromIncluded,
            voice_credits_cents: Math.max(
              0,
              (tenant.voice_credits_cents ?? 0) - overageCostCents
            ),
          })
          .eq("id", tenant.id);
      }

      // Update Lead Profile, Score, Stage & Conversation History
      if (lead && leadId) {
        const prevQual = lead.qualification_data || {};
        const nextQual = {
          ...prevQual,
          ...(custom.location ? { location: custom.location } : {}),
          ...(custom.budget ? { budget: custom.budget } : {}),
          ...(custom.financing_status
            ? { financing_status: custom.financing_status }
            : {}),
          ...(custom.timeline ? { timeline: custom.timeline } : {}),
          routing_lane:
            outcome === "Offer Ready"
              ? "OPERDEAL_OFFER"
              : outcome === "Hot Appointment"
              ? "HUMAN_CALL_NOW"
              : outcome === "Lender Transfer"
              ? "LENDER_WARM_TRANSFER"
              : "NURTURE_DRIP",
          routing_reason: summary,
          summary,
        };

        let nextScore = Number(
          lead.qualification_score ?? lead.intent_score ?? 30
        );
        if (outcome === "Hot Appointment" || outcome === "Offer Ready") {
          nextScore = Math.max(nextScore, 90);
        } else if (outcome === "Lender Transfer") {
          nextScore = Math.max(nextScore, 78);
        } else if (!inVoicemail) {
          nextScore = Math.max(nextScore, 60);
        }

        let nextStage = lead.status || "New Leads";
        if (outcome === "Offer Ready" && nextStage !== "Closed Deals") {
          nextStage = "Active Offers";
        } else if (
          outcome === "Hot Appointment" &&
          (nextStage === "New Leads" || nextStage === "Contacted")
        ) {
          nextStage = "Property Tours";
        } else if (nextStage === "New Leads") {
          nextStage = "Contacted";
        }

        const prevHistory = Array.isArray(lead.conversation_history)
          ? lead.conversation_history
          : [];

        await supabase
          .from("leads")
          .update({
            status: nextStage,
            qualification_score: nextScore,
            intent_score: nextScore,
            qualification_data: nextQual,
            last_call_status: outcome,
            last_call_summary: summary,
            last_called_at: new Date().toISOString(),
            last_contacted_at: new Date().toISOString(),
            notes: `[AI Call • ${outcome}] ${summary}`,
            conversation_history: [
              ...prevHistory,
              {
                role: "assistant",
                content: `📞 [AI Voice Call — ${outcome}] ${summary}`,
                timestamp: new Date().toISOString(),
              },
            ],
          })
          .eq("id", leadId);

        // A) Voicemail Auto-SMS Fallback
        const fromPhone =
          formatE164(
            tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER
          ) || "";
        const toLeadPhone = formatE164(lead.phone) || "";
        const agentName = tenant?.agent_name || "";
        const brokerageName =
          tenant?.brokerage || tenant?.name || "our real estate team";
        const senderIdentity = agentName
          ? `${agentName}'s team at ${brokerageName}`
          : brokerageName;
        const firstName = (lead.full_name || lead.name || "there").split(" ")[0];

        if (
          !alreadyProcessed &&
          inVoicemail &&
          !payload.simulated &&
          toLeadPhone &&
          fromPhone &&
          process.env.TWILIO_ACCOUNT_SID &&
          process.env.TWILIO_AUTH_TOKEN
        ) {
          const sid = process.env.TWILIO_ACCOUNT_SID;
          const token = process.env.TWILIO_AUTH_TOKEN;
          const followUpSms = `Hi ${firstName}! Just left you a quick voicemail on behalf of ${senderIdentity}. Are you still looking to make a move this year, or just watching the market? (Reply STOP to opt out)`;

          await fetch(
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
                To: toLeadPhone,
                From: fromPhone,
                Body: followUpSms,
              }),
            }
          ).catch(() => null);
        }

        // B) Escalate Hot Appointment / Offer Ready to Agent Tasks
        if (
          (outcome === "Hot Appointment" || outcome === "Offer Ready") &&
          tenantId
        ) {
          const taskType =
            outcome === "Offer Ready" ? "OperDeal Handoff" : "Showing";

          const { data: existingTask } = await supabase
            .from("tasks")
            .select("id")
            .eq("tenant_id", tenantId)
            .eq("lead_id", leadId)
            .eq("task_type", taskType)
            .eq("completed", false)
            .maybeSingle();

          if (!existingTask) {
            await supabase.from("tasks").insert([
              {
                tenant_id: tenantId,
                lead_id: leadId,
                title:
                  outcome === "Offer Ready"
                    ? `OperDeal Offer Package: ${lead.full_name || "Lead"} — ${summary.slice(0, 80)}`
                    : `AI Call Hot Handoff: ${lead.full_name || "Lead"} — ${summary.slice(0, 80)}`,
                task_type: taskType,
                priority: "High",
                due_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                assigned_to_email: meta.userEmail || lead.assigned_agent_email || null,
                created_by_email: "ai-call-center@operreach.com",
                is_clearclose_handoff: outcome === "Offer Ready",
                completed: false,
              },
            ]);
          }
        }
      }

      // 3. Roll up Session Progress
      if (sessionId) {
        const { data: allLogs } = await supabase
          .from("call_logs")
          .select("status, outcome")
          .eq("session_id", sessionId);

        if (allLogs && allLogs.length > 0) {
          const finishedStatuses = new Set([
            "completed",
            "voicemail",
            "transferred",
            "failed",
          ]);
          const completedCalls = allLogs.filter((l) =>
            finishedStatuses.has(l.status)
          ).length;
          const connectedCount = allLogs.filter(
            (l) => l.status === "completed" || l.status === "transferred"
          ).length;
          const voicemailCount = allLogs.filter(
            (l) => l.status === "voicemail"
          ).length;
          const hotHandoffsCount = allLogs.filter(
            (l) =>
              l.outcome === "Hot Appointment" ||
              l.outcome === "Offer Ready" ||
              l.outcome === "Lender Transfer"
          ).length;

          const isDone = completedCalls >= allLogs.length;

          const { data: updatedSession } = await supabase
            .from("call_sessions")
            .update({
              completed_calls: completedCalls,
              connected_count: connectedCount,
              voicemail_count: voicemailCount,
              hot_handoffs_count: hotHandoffsCount,
              status: isDone ? "completed" : "running",
              completed_at: isDone ? new Date().toISOString() : null,
            })
            .eq("id", sessionId)
            .select()
            .single();

          if (isDone && updatedSession && !updatedSession.summary_notified) {
            await supabase
              .from("call_sessions")
              .update({ summary_notified: true })
              .eq("id", sessionId);

            const agentEmail = meta.userEmail || tenant?.agent_alert_email || "";
            if (agentEmail && process.env.RESEND_API_KEY) {
              await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  from:
                    process.env.RESEND_FROM_EMAIL ||
                    "OperReach Call Center <concierge@operreach.com>",
                  to: [agentEmail],
                  subject: `✅ AI Dialer Session Complete: ${hotHandoffsCount} Hot Handoffs (${updatedSession.name})`,
                  html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;">
                    <h2 style="margin-bottom:8px;">AI Call Center Session Complete</h2>
                    <p style="color:#4b5563;font-size:14px;">Session: <strong>${updatedSession.name}</strong></p>
                    <ul style="line-height:1.8;font-size:14px;">
                      <li><strong>Total Leads Dialed:</strong> ${allLogs.length}</li>
                      <li><strong>Live Conversations:</strong> ${connectedCount}</li>
                      <li><strong>Voicemails + Auto-SMS Sent:</strong> ${voicemailCount}</li>
                      <li><strong>🔥 Hot Handoffs / Lender Transfers:</strong> ${hotHandoffsCount}</li>
                    </ul>
                    <p style="font-size:13px;color:#6b7280;">Open OperReach → AI Call Center or Tasks to review transcripts and jump on your hot appointments.</p>
                  </div>`,
                }),
              }).catch(() => null);
            }
          }
        }
      }

      return NextResponse.json({ received: true, outcome });
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Call webhook error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}