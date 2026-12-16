import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      tenantId,
      leadIds = [],
      sessionName = "Outbound AI ISA Session",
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
          .select("full_name, company, phone")
          .eq("tenant_id", tenantId)
          .eq("is_active", true)
          .limit(1),
      ]);

    if (!leads || leads.length === 0) {
      return NextResponse.json({ error: "No matching leads found." }, { status: 404 });
    }

    const retellKey = tenant?.retell_api_key || process.env.RETELL_API_KEY || "";
    const retellAgentId =
      tenant?.retell_agent_id || process.env.RETELL_AGENT_ID || "";
    const fromNumber =
      tenant?.retell_from_number ||
      tenant?.twilio_phone_number ||
      process.env.TWILIO_PHONE_NUMBER ||
      "";
    const brokerageName =
      tenant?.brokerage || tenant?.name || "our real estate team";
    const partnerLender = lenders?.[0] || null;

    const useSimulation = simulate || !retellKey || !retellAgentId || !fromNumber;
    const origin = new URL(request.url).origin;

    // 1. Create the Call Session header
    const { data: session, error: sessionErr } = await supabase
      .from("call_sessions")
      .insert([
        {
          tenant_id: tenantId,
          created_by_email: userEmail || null,
          name: sessionName,
          status: "running",
          total_leads: leads.length,
          mode: useSimulation ? "simulated" : "live",
        },
      ])
      .select()
      .single();

    if (sessionErr || !session) {
      return NextResponse.json(
        { error: sessionErr?.message || "Failed to create call session" },
        { status: 500 }
      );
    }

    const createdLogs: any[] = [];

    // 2. Queue & dial each lead
    for (let i = 0; i < leads.length; i++) {
      const lead = leads[i];
      const cleanPhone = String(lead.phone || "").trim();
      const firstName = (lead.full_name || lead.name || "there").split(" ")[0];

      const { data: callLog } = await supabase
        .from("call_logs")
        .insert([
          {
            session_id: session.id,
            tenant_id: tenantId,
            lead_id: lead.id,
            phone_dialed: cleanPhone || "No phone",
            status: cleanPhone || useSimulation ? "ringing" : "failed",
            summary:
              cleanPhone || useSimulation
                ? `Dialing ${lead.full_name || "lead"}...`
                : "Skipped — missing phone number on lead.",
          },
        ])
        .select()
        .single();

      if (callLog) createdLogs.push(callLog);

      await supabase
        .from("leads")
        .update({
          last_call_status: cleanPhone || useSimulation ? "Ringing..." : "Failed (No Phone)",
          last_called_at: new Date().toISOString(),
        })
        .eq("id", lead.id);

      // A) LIVE RETELL OUTBOUND CALL (Agent-funded BYOK)
      if (!useSimulation && cleanPhone && callLog) {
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
              to_number: cleanPhone,
              override_agent_id: retellAgentId,
              metadata: {
                tenantId,
                sessionId: session.id,
                callLogId: callLog.id,
                leadId: lead.id,
                userEmail,
              },
              retell_llm_dynamic_variables: {
                first_name: firstName,
                full_name: lead.full_name || lead.name || "Prospect",
                brokerage_name: brokerageName,
                known_location:
                  lead.qualification_data?.location || lead.location || "",
                known_budget:
                  lead.qualification_data?.budget ||
                  (lead.estimated_value ? `$${lead.estimated_value}` : ""),
                partner_lender_name: partnerLender?.full_name || "",
                partner_lender_phone: partnerLender?.phone || "",
                agent_transfer_phone: tenant?.agent_transfer_phone || "",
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
              summary: "Retell dial failed — verify phone E.164 format (+1...) & Retell settings.",
            })
            .eq("id", callLog.id);
        }
      }

      // B) BUILT-IN SIMULATOR: Fires realistic webhook progression so agent sees live updates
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
            transcript: `AI (${brokerageName}): Hi ${firstName}, calling from ${brokerageName}—saw you were checking out homes locally and wanted to see if you're still looking to make a move?\n${firstName}: Yeah, actually we're pre-approved up to $425k and hoping to tour this Saturday morning.\nAI (${brokerageName}): Love it—Saturday morning works great. I'm flagging our senior agent right now with your $425k pre-approval notes to lock in your tour route!`,
            summary: `${firstName} answered live — Pre-approved up to $425k, moving within 30 days, requested Saturday morning tour. Escalated to agent Tasks.`,
          },
          {
            status: "voicemail",
            outcome: "Voicemail + SMS",
            duration: 29,
            location: lead.location || "Jacksonville",
            budget: "",
            financing: "",
            timeline: "",
            transcript: `[Voicemail Detected] Left friendly 20-second voicemail from ${brokerageName} and triggered instant SMS + 3-step Auto-Nurture drip.`,
            summary: `Reached voicemail — dropped message & auto-texted ${firstName} to continue via SMS qualification.`,
          },
          {
            status: "transferred",
            outcome: "Lender Transfer",
            duration: 94,
            location: lead.location || "Jacksonville",
            budget: "$360,000",
            financing: "Needs Pre-Approval",
            timeline: "60 days",
            transcript: `AI (${brokerageName}): Got it, around $360k over the next couple months. Have you spoken with a lender for pre-approval yet, or paying cash?\n${firstName}: Not yet, I need to get pre-approved.\nAI (${brokerageName}): No problem—let me connect you with our partner loan officer right now so you know your exact numbers.`,
            summary: `${firstName} is targeting $360k in 60 days and needs pre-approval — warm-routed to partner lender.`,
          },
        ];
        const picked = outcomes[i % outcomes.length];

        // Trigger simulated "in_progress" then "call_analyzed" via webhook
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
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Dialer launch failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}