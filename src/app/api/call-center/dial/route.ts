import { cleanHumanAreaName } from "@/lib/cleanArea";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

const MAX_IMMEDIATE_WAVE = 25;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      tenantId,
      leadIds = [],
      sessionName = "Outbound AI ISA Session",
      scheduledFor = null,
      existingSessionId = null,
      userEmail = "",
      simulate = false,
    } = body;

    if (!tenantId || !Array.isArray(leadIds) || leadIds.length === 0) {
      return NextResponse.json(
        { error: "tenantId and at least one leadId are required." },
        { status: 400 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const [{ data: tenant }, { data: leads }, { data: lenders }] =
      await Promise.all([
        supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle(),
        supabase.from("leads").select("*").in("id", leadIds),
        supabase
          .from("partner_lenders")
          .select("id, full_name, company, phone, referrals_count")
          .eq("tenant_id", tenantId)
          .eq("is_active", true)
          .order("referrals_count", { ascending: true })
          .limit(1),
      ]);

    if (!leads || leads.length === 0) {
      return NextResponse.json(
        { error: "No matching leads found." },
        { status: 404 }
      );
    }

    const retellKey = tenant?.retell_api_key || process.env.RETELL_API_KEY || "";
    const retellAgentId =
      tenant?.retell_agent_id ||
      process.env.RETELL_MASTER_AGENT_ID ||
      process.env.RETELL_AGENT_ID ||
      "";
    const rawFromNumber =
      tenant?.mainline_phone_number ||
      tenant?.retell_from_number ||
      tenant?.twilio_phone_number ||
      process.env.TWILIO_PHONE_NUMBER ||
      "";
    const fromNumber = formatE164(rawFromNumber) || "";

    const agentName =
      tenant?.agent_name?.trim() ||
      userEmail?.split("@")[0]?.replace(/[._]/g, " ") ||
      "our lead agent";
    const brokerageName =
      tenant?.brokerage?.trim() ||
      tenant?.name?.trim() ||
      "our real estate team";

    const partnerLender = lenders?.[0] || null;
    const formattedLenderPhone = formatE164(partnerLender?.phone) || "";
    const formattedAgentTransferPhone =
      formatE164(tenant?.agent_transfer_phone) || "";

    const useSimulation =
      simulate || !retellKey || !retellAgentId || !fromNumber;
    const origin = new URL(request.url).origin;

    // Enforce Plan Minutes & Prepaid Wallet Gate (Master Account users only)
    const isUsingCustomKey = Boolean(tenant?.retell_api_key);
    const remainingIncluded =
      (tenant?.included_voice_minutes ?? 150) -
      (tenant?.used_voice_minutes ?? 0);
    const creditsCents = tenant?.voice_credits_cents ?? 0;

    if (
      !useSimulation &&
      !isUsingCustomKey &&
      remainingIncluded <= 0 &&
      creditsCents < 30
    ) {
      return NextResponse.json(
        {
          error:
            "You have used all included plan minutes. Please top up your prepaid voice wallet to continue dialing.",
          code: "INSUFFICIENT_VOICE_CREDITS",
        },
        { status: 402 }
      );
    }

    // Check if this Morning Blitz is scheduled for a future time (> 2 mins from now)
    const parsedScheduleMs = scheduledFor ? new Date(scheduledFor).getTime() : 0;
    const isFutureSchedule =
      !existingSessionId &&
      Boolean(parsedScheduleMs) &&
      !Number.isNaN(parsedScheduleMs) &&
      parsedScheduleMs > Date.now() + 2 * 60 * 1000;

    if (isFutureSchedule) {
      const scheduledIso = new Date(parsedScheduleMs).toISOString();
      const baseInsert: Record<string, any> = {
        tenant_id: tenantId,
        created_by_email: userEmail || null,
        name: sessionName,
        status: "scheduled",
        total_leads: leads.length,
        completed_calls: 0,
        connected_count: 0,
        voicemail_count: 0,
        hot_handoffs_count: 0,
        mode: useSimulation ? "simulated" : "live",
        scheduled_for: scheduledIso,
        lead_ids: leads.map((l) => l.id),
      };

      let { data: scheduledSession, error: schedErr } = await supabase
        .from("call_sessions")
        .insert([baseInsert])
        .select()
        .single();

      if (schedErr && !scheduledSession) {
        return NextResponse.json(
          {
            error:
              "Please run the 1-line SQL migration to add scheduled_for and lead_ids to call_sessions: " +
              schedErr.message,
          },
          { status: 400 }
        );
      }

      // Stamp selected leads so the UI queue shows they are queued for the Morning Blitz
      await Promise.all(
        leads.map((l) =>
          supabase
            .from("leads")
            .update({
              last_call_status: "Scheduled Blitz",
              qualification_data: {
                ...(l.qualification_data || {}),
                next_step: {
                  label: `Scheduled: ${sessionName}`,
                  channel: "Call",
                  scheduled_at: scheduledIso,
                  status: "scheduled",
                },
              },
            })
            .eq("id", l.id)
        )
      );

      return NextResponse.json({
        success: true,
        scheduled: true,
        scheduledFor: scheduledIso,
        mode: useSimulation ? "simulated" : "live",
        sessionId: scheduledSession.id,
        queuedCount: leads.length,
      });
    }

    // Immediate Execution (or Cron-Triggered Wave): slice large lists so serverless never times out
    const waveLeads = leads.slice(0, MAX_IMMEDIATE_WAVE);
    const remainingLeadIds = leads.slice(MAX_IMMEDIATE_WAVE).map((l) => l.id);

    let session: any = null;
    if (existingSessionId) {
      const { data: updated } = await supabase
        .from("call_sessions")
        .update({
          status: "running",
        })
        .eq("id", existingSessionId)
        .select()
        .single();
      session = updated;
    } else {
      const sessionPayload: Record<string, any> = {
        tenant_id: tenantId,
        created_by_email: userEmail || null,
        name: sessionName,
        status: "running",
        total_leads: leads.length,
        mode: useSimulation ? "simulated" : "live",
        ...(remainingLeadIds.length > 0
          ? {
              lead_ids: remainingLeadIds,
              scheduled_for: new Date(Date.now() + 3 * 60 * 1000).toISOString(),
            }
          : {}),
      };

      let { data: insertedSession, error: sessionErr } = await supabase
        .from("call_sessions")
        .insert([sessionPayload])
        .select()
        .single();

      // Fallback if scheduled_for / lead_ids columns aren't migrated yet
      if (sessionErr && !insertedSession) {
        const retry = await supabase
          .from("call_sessions")
          .insert([
            {
              tenant_id: tenantId,
              created_by_email: userEmail || null,
              name: sessionName,
              status: "running",
              total_leads: waveLeads.length,
              mode: useSimulation ? "simulated" : "live",
            },
          ])
          .select()
          .single();
        insertedSession = retry.data;
        sessionErr = retry.error;
      }

      if (sessionErr || !insertedSession) {
        return NextResponse.json(
          { error: sessionErr?.message || "Failed to create call session" },
          { status: 500 }
        );
      }
      session = insertedSession;
    }

    const createdLogs: any[] = [];

    // 2. Queue & dial each lead in the current wave
    for (let i = 0; i < waveLeads.length; i++) {
      const lead = waveLeads[i];
      const rawPhone = String(lead.phone || "").trim();
      const formattedPhone = formatE164(rawPhone);
      const firstName = (lead.full_name || lead.name || "there").split(" ")[0];

      const { data: callLog } = await supabase
        .from("call_logs")
        .insert([
          {
            session_id: session.id,
            tenant_id: tenantId,
            lead_id: lead.id,
            phone_dialed: formattedPhone || rawPhone || "No phone",
            status: formattedPhone || useSimulation ? "ringing" : "failed",
            summary:
              formattedPhone || useSimulation
                ? `Dialing ${lead.full_name || "lead"} on behalf of ${agentName}...`
                : rawPhone
                ? `Skipped — invalid phone format (${rawPhone}).`
                : "Skipped — missing phone number on lead.",
          },
        ])
        .select()
        .single();

      if (callLog) createdLogs.push(callLog);

      await supabase
        .from("leads")
        .update({
          last_call_status:
            formattedPhone || useSimulation
              ? "Ringing..."
              : rawPhone
              ? "Failed (Invalid Phone)"
              : "Failed (No Phone)",
          last_called_at: new Date().toISOString(),
        })
        .eq("id", lead.id);

      // A) LIVE OUTBOUND CALL
      if (!useSimulation && formattedPhone && callLog) {
        const retellRes = await fetch(
          "https://api.retellai.com/v2/create-phone-call",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${retellKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from_number: fromNumber,
              to_number: formattedPhone,
              override_agent_id: retellAgentId,
              metadata: {
                tenantId,
                sessionId: session.id,
                callLogId: callLog.id,
                leadId: lead.id,
                userEmail,
                partnerLenderId: partnerLender?.id || null,
              },
              retell_llm_dynamic_variables: {
                first_name: firstName,
                full_name: lead.full_name || lead.name || "Prospect",
                agent_name: agentName,
                brokerage_name: brokerageName.replace(/RE\/MAX/gi, "Remax"),
                known_location: cleanHumanAreaName(
                  lead.qualification_data?.location || lead.location || "",
                  "Northeast Florida"
                ),
                property_address: String(
                  lead.qualification_data?.property_address ||
                    lead.qualification_data?.listing_address ||
                    lead.added_via ||
                    lead.location ||
                    ""
                ).trim(),
                lead_role: String(lead.lead_role || "Buyer"),
                lead_source_detail: String(
                  lead.qualification_data?.campaign_name ||
                    lead.added_via ||
                    lead.source ||
                    "Facebook"
                ).trim(),
                known_budget:
                  lead.qualification_data?.budget ||
                  (lead.estimated_value ? `$${lead.estimated_value}` : ""),
                partner_lender_name:
                  partnerLender?.full_name || "our local lender",
                partner_lender_phone: formattedLenderPhone,
                agent_transfer_phone: formattedAgentTransferPhone,
              },
            }),
          }
        ).catch(() => null);

        if (retellRes?.ok) {
          const retellData = await retellRes.json();
          await supabase
            .from("call_logs")
            .update({
              retell_call_id: retellData.call_id,
              status: "ringing",
            })
            .eq("id", callLog.id);
        } else {
          await supabase
            .from("call_logs")
            .update({
              status: "failed",
              summary: "Voice dial failed — check Voice Settings & active line.",
            })
            .eq("id", callLog.id);
        }
      }

      // B) BUILT-IN SIMULATOR
      if (useSimulation && callLog) {
        const outcomes = [
          {
            status: "completed",
            outcome: "Hot Appointment",
            duration: 118,
            location: lead.location || "Jacksonville",
            budget: "$425,000",
            financing: "Pre-Approved",
            timeline: "Within 30 days",
            transcript: `AI (for ${agentName} • ${brokerageName}): Hi ${firstName}, this is Alex calling on a recorded line on behalf of ${agentName} with ${brokerageName}—caught you at an okay moment?\n${firstName}: Yeah, actually we're pre-approved up to $425k and hoping to tour this Saturday morning.\nAI: Love it—Saturday morning works great. I'm flagging ${agentName} right now with your $425k pre-approval notes to lock in your tour route!`,
            summary: `${firstName} answered live — Pre-approved up to $425k, moving within 30 days, requested Saturday morning tour with ${agentName}.`,
          },
          {
            status: "voicemail",
            outcome: "Voicemail + SMS",
            duration: 29,
            location: lead.location || "Jacksonville",
            budget: "",
            financing: "",
            timeline: "",
            transcript: `[Voicemail Detected] Left friendly 20-second voicemail on behalf of ${agentName} with ${brokerageName} and triggered instant SMS follow-up.`,
            summary: `Reached voicemail — dropped message for ${agentName} & auto-texted ${firstName}.`,
          },
          {
            status: "transferred",
            outcome: "Lender Transfer",
            duration: 94,
            location: lead.location || "Jacksonville",
            budget: "$360,000",
            financing: "Needs Pre-Approval",
            timeline: "60 days",
            transcript: `AI (for ${agentName} • ${brokerageName}): Got it, around $360k over the next couple months. Have you spoken with a lender for pre-approval yet, or paying cash?\n${firstName}: Not yet, I need to get pre-approved.\nAI: No problem—let me connect you with ${partnerLender?.full_name || "our preferred local lender"} right now so you know your exact numbers.`,
            summary: `${firstName} is targeting $360k in 60 days and needs pre-approval — warm-routed to ${partnerLender?.full_name || "partner lender"}.`,
          },
        ];
        const picked = outcomes[i % outcomes.length];

        await supabase
          .from("call_logs")
          .update({
            status: "in_progress",
            summary: `Live on call with ${lead.full_name || firstName}...`,
          })
          .eq("id", callLog.id);

        await fetch(`${origin}/api/call-center/webhook`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: "call_analyzed",
            simulated: true,
            call: {
              call_id: `sim_${callLog.id}`,
              duration_ms: picked.duration * 1000,
              transcript: picked.transcript,
              metadata: {
                tenantId,
                sessionId: session.id,
                callLogId: callLog.id,
                leadId: lead.id,
                userEmail,
                partnerLenderId: partnerLender?.id || null,
              },
              call_analysis: {
                call_summary: picked.summary,
                in_voicemail: picked.status === "voicemail",
                custom_analysis_data: {
                  outcome: picked.outcome,
                  status: picked.status,
                  location: picked.location,
                  budget: picked.budget,
                  financing_status: picked.financing,
                  timeline: picked.timeline,
                },
              },
            },
          }),
        }).catch(() => {});
      }
    }

    return NextResponse.json({
      success: true,
      mode: useSimulation ? "simulated" : "live",
      sessionId: session.id,
      queuedCount: createdLogs.length,
      remainingInQueue: remainingLeadIds.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Dialer launch failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}