import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { runAiConcierge, ConciergeMessage } from "../../../lib/concierge";
import { formatE164 } from "../../../lib/formatE164";
import {
  runAutonomousFulfillment,
  escalateToAgentOnlyWhenNeeded,
  sendTwilioSms,
} from "@/lib/autonomous-fulfillment";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      tenantId: rawTenantId,
      listingId,
      fullName,
      email,
      phone,
      sourceType = "Property Capture",
      propertyAddress = "",
      estimatedValue = 0,
      inquiryNotes = "",
      tcpaConsent = false,
      consentUrl = "",
      autoDial = true,
    } = body;

    if (!fullName?.trim()) {
      return NextResponse.json(
        { error: "Full name is required." },
        { status: 400 }
      );
    }

    if (!email?.trim() && !phone?.trim()) {
      return NextResponse.json(
        { error: "Please provide either an email address or phone number." },
        { status: 400 }
      );
    }

    const rawPhone = String(phone || "").trim();
    const formattedPhone = rawPhone ? formatE164(rawPhone) : null;

    if (rawPhone && !formattedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit phone number." },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { error: "Database configuration missing in environment variables." },
        { status: 500 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    let resolvedTenantId = String(rawTenantId || "").trim();

    if (!resolvedTenantId && listingId) {
      const { data: listingRow } = await supabase
        .from("listings")
        .select("tenant_id")
        .eq("id", listingId)
        .maybeSingle();
      if (listingRow?.tenant_id) {
        resolvedTenantId = listingRow.tenant_id;
      }
    }

    if (!resolvedTenantId) {
      const { data: primaryTenant } = await supabase
        .from("tenants")
        .select("id")
        .order("is_unlimited", { ascending: false })
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (primaryTenant?.id) {
        resolvedTenantId = primaryTenant.id;
      }
    }

    const { data: tenant } = await supabase
      .from("tenants")
      .select(
        "id, name, brokerage, agent_name, twilio_phone_number, retell_phone_number, retell_from_number, retell_agent_id, retell_api_key, booking_url, agent_alert_phone, agent_alert_email, agent_transfer_phone"
      )
      .eq("id", resolvedTenantId)
      .maybeSingle();

    const workspaceName =
      tenant?.brokerage?.trim() || tenant?.name?.trim() || "OperReach Real Estate";
    const targetTenantId = tenant?.id || resolvedTenantId || null;
    const firstName = fullName.trim().split(" ")[0];
    const now = new Date().toISOString();

    const initialContext = propertyAddress
      ? `Inquired about ${propertyAddress}${inquiryNotes ? ` — "${inquiryNotes}"` : ""}`
      : inquiryNotes || `Submitted ${sourceType} landing page`;

    const initialHistory: ConciergeMessage[] = [
      {
        role: "user",
        content: initialContext,
        timestamp: now,
      },
    ];

    const timelineMatch = String(inquiryNotes || "").match(
      /(Immediately|Within 3 months|3[–-]6 months|Just exploring value|ASAP \(Under 30 days\)|Within 30[–-]60 days|Just browsing)/i
    );

    const concierge = await runAiConcierge({
      workspaceName,
      leadName: firstName,
      history: initialHistory,
      sourceType,
      existingData: {
        asset_type: sourceType === "Valuation Funnel" ? "Seller" : "Buyer",
        location: propertyAddress || undefined,
        timeline: timelineMatch ? timelineMatch[0] : undefined,
        summary: initialContext,
      },
      listingsContext: propertyAddress,
    });

    // Check if the inquiry itself asked for a valuation, sold comps, or active listings
    const fulfillment = await runAutonomousFulfillment({
      supabase,
      tenant,
      lead: {
        tenant_id: targetTenantId,
        full_name: fullName.trim(),
        location: propertyAddress,
        qualification_data: concierge.qualificationData,
      },
      messageText: `${sourceType === "Valuation Funnel" ? "what is my home worth " : ""}${propertyAddress} ${inquiryNotes}`,
    });

    const finalReply =
      fulfillment.handledAutonomously && fulfillment.reply
        ? fulfillment.reply
        : concierge.reply;

    const fullHistory: ConciergeMessage[] = [
      ...initialHistory,
      {
        role: "assistant",
        content: finalReply,
        timestamp: new Date().toISOString(),
      },
    ];

    // Deduplicate existing lead in this workspace by E.164 phone or email
    let existingLead: any = null;
    if (targetTenantId && formattedPhone) {
      const digits10 = formattedPhone.replace(/\D/g, "").slice(-10);
      const { data } = await supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", targetTenantId)
        .or(`phone.eq.${formattedPhone},phone.ilike.%${digits10}`)
        .order("created_at", { ascending: false })
        .limit(1);
      existingLead = data?.[0] || null;
    } else if (targetTenantId && email?.trim()) {
      const { data } = await supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", targetTenantId)
        .ilike("email", email.trim())
        .order("created_at", { ascending: false })
        .limit(1);
      existingLead = data?.[0] || null;
    }

    const mergedQualData = {
      ...(existingLead?.qualification_data || {}),
      ...concierge.qualificationData,
      ...(fulfillment.criteria && Object.keys(fulfillment.criteria).length > 0
        ? { saved_search: { ...fulfillment.criteria, updated_at: now } }
        : {}),
    };

    let createdLead: any = null;
    if (existingLead?.id) {
      const { data: updated, error: updateErr } = await supabase
        .from("leads")
        .update({
          full_name: fullName.trim() || existingLead.full_name,
          email: email?.trim() || existingLead.email,
          phone: formattedPhone || existingLead.phone,
          location: propertyAddress || existingLead.location,
          estimated_value:
            Number(estimatedValue) || existingLead.estimated_value || 0,
          qualification_score: Math.max(
            Number(existingLead.qualification_score || 0),
            concierge.score
          ),
          intent_score: Math.max(
            Number(existingLead.intent_score || 0),
            concierge.score
          ),
          qualification_data: mergedQualData,
          conversation_history: [
            ...(Array.isArray(existingLead.conversation_history)
              ? existingLead.conversation_history
              : []),
            ...fullHistory,
          ],
          notes: concierge.qualificationData.summary || initialContext,
          last_contacted_at: now,
          tcpa_consent: Boolean(tcpaConsent) || Boolean(existingLead.tcpa_consent),
          tcpa_consent_at: tcpaConsent ? now : existingLead.tcpa_consent_at,
          tcpa_consent_url: consentUrl || existingLead.tcpa_consent_url,
          sms_opted_out: false,
        })
        .eq("id", existingLead.id)
        .select()
        .single();

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 400 });
      }
      createdLead = updated;
    } else {
      const { data: inserted, error: leadError } = await supabase
        .from("leads")
        .insert([
          {
            ...(targetTenantId ? { tenant_id: targetTenantId } : {}),
            full_name: fullName.trim(),
            email: email?.trim() || null,
            phone: formattedPhone,
            location: propertyAddress || null,
            estimated_value: Number(estimatedValue) || 0,
            status: "New Leads",
            tag:
              sourceType === "Valuation Funnel"
                ? "Seller / Valuation"
                : "Property Inquiry",
            lead_source: sourceType,
            qualification_score: concierge.score,
            intent_score: concierge.score,
            qualification_data: mergedQualData,
            conversation_history: fullHistory,
            notes: concierge.qualificationData.summary || initialContext,
            last_contacted_at: now,
            tcpa_consent: Boolean(tcpaConsent),
            tcpa_consent_at: tcpaConsent ? now : null,
            tcpa_consent_url: consentUrl || null,
            sms_opted_out: false,
          },
        ])
        .select()
        .single();

      if (leadError) {
        return NextResponse.json({ error: leadError.message }, { status: 400 });
      }
      createdLead = inserted;
    }

    const cleanPhone = formattedPhone || "";
    const cleanEmail = String(email || "").trim();
    const twilioFrom =
      formatE164(tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER) || "";

    // 1. Instant Autonomous SMS Speed-to-Lead (logged to lead_messages)
    if (Boolean(tcpaConsent) && cleanPhone && twilioFrom) {
      const sent = await sendTwilioSms({
        to: cleanPhone,
        from: twilioFrom,
        body: `${finalReply}\n\n(Reply STOP to opt out)`,
      });

      if (sent && createdLead?.id) {
        await supabase.from("lead_messages").insert([
          {
            lead_id: createdLead.id,
            direction: "OUTBOUND",
            body: finalReply,
          },
        ]);
      }
    }

    // 2. Instant Email Speed-to-Lead via Resend
    if (cleanEmail && process.env.RESEND_API_KEY) {
      const subject = propertyAddress
        ? `Info & Showing Times for ${propertyAddress}`
        : `Your ${workspaceName} Request`;
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from:
            process.env.RESEND_FROM_EMAIL ||
            `${workspaceName} <concierge@operreach.com>`,
          to: [cleanEmail],
          subject,
          html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;line-height:1.6;">
            <p style="white-space:pre-line;">${finalReply}</p>
            <p style="font-size:12px;color:#6b7280;margin-top:20px;">— ${workspaceName} Concierge</p>
          </div>`,
        }),
      }).catch((err) => console.error("Resend welcome email failed:", err));
    }

    // 3. Instant Autonomous Outbound AI Voice Call (only if live voice is configured & opted in)
    const hasLiveVoice = Boolean(
      (tenant?.retell_api_key || process.env.RETELL_API_KEY) &&
        (tenant?.retell_agent_id ||
          process.env.RETELL_MASTER_AGENT_ID ||
          process.env.RETELL_AGENT_ID) &&
        (tenant?.retell_from_number ||
          tenant?.twilio_phone_number ||
          process.env.TWILIO_PHONE_NUMBER)
    );

    if (
      autoDial &&
      hasLiveVoice &&
      Boolean(tcpaConsent) &&
      cleanPhone &&
      targetTenantId &&
      createdLead?.id
    ) {
      const origin = new URL(request.url).origin;
      await fetch(`${origin}/api/call-center/dial`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: targetTenantId,
          leadIds: [createdLead.id],
          sessionName: `Auto Speed-to-Lead (${sourceType})`,
          simulate: false,
        }),
      }).catch(() => null);
    }

    // 4. Strict Agent Escalation — ONLY if lead explicitly requested an appointment or human on the form
    if (fulfillment.escalationReason && createdLead?.id && tenant) {
      await escalateToAgentOnlyWhenNeeded({
        supabase,
        tenant,
        lead: createdLead,
        reason: fulfillment.escalationReason,
        detail: initialContext,
        channel: "SMS",
      });
    }

    // 5. Fire matching "New Leads" workflows & record execution logs
    if (targetTenantId && createdLead?.id) {
      const { data: stageWorkflows } = await supabase
        .from("workflows")
        .select("*")
        .eq("tenant_id", targetTenantId)
        .eq("status", "Active")
        .eq("trigger_stage", "New Leads");

      if (stageWorkflows && stageWorkflows.length > 0) {
        for (const wf of stageWorkflows) {
          const stepOne =
            Array.isArray(wf.steps) && wf.steps.length > 0
              ? wf.steps[0]
              : {
                  channel: cleanPhone ? "SMS" : "Email",
                  message: `Hi ${firstName}, thanks for reaching out to ${workspaceName}!`,
                };

          const renderedMsg = String(stepOne.message || "")
            .replace(/\{\{first_name\}\}/gi, firstName)
            .replace(/\{\{workspace_name\}\}/gi, workspaceName);

          await Promise.all([
            supabase.from("workflow_logs").insert([
              {
                tenant_id: targetTenantId,
                workflow_id: wf.id,
                lead_id: createdLead.id,
                lead_name: createdLead.full_name,
                step_index: 1,
                channel: stepOne.channel || (cleanPhone ? "SMS" : "Email"),
                message_sent: renderedMsg,
                status: "Auto-Triggered on Capture",
              },
            ]),
            supabase
              .from("workflows")
              .update({ triggers_count: Number(wf.triggers_count || 0) + 1 })
              .eq("id", wf.id),
          ]);
        }
      }
    }

    return NextResponse.json({
      success: true,
      leadId: createdLead?.id,
      conciergeReply: finalReply,
      qualificationScore: concierge.score,
      stage: createdLead?.status || "New Leads",
      listingId: listingId || null,
      bookingUrl: tenant?.booking_url || null,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Failed to submit capture form";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}