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
      leadRole = "",
      propertyAddress = "",
      estimatedValue = 0,
      valuationRangeLow = 0,
      valuationRangeHigh = 0,
      estimatedNetProceeds = 0,
      reportUrl = "",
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
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (primaryTenant?.id) {
        resolvedTenantId = primaryTenant.id;
      }
    }

    const { data: tenant } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", resolvedTenantId)
      .maybeSingle();

    const workspaceName =
      tenant?.brokerage?.trim() ||
      tenant?.name?.trim() ||
      "OperReach Real Estate";
    const agentName = tenant?.agent_name?.trim() || "Your Listing Specialist";
    const brandColor = tenant?.brand_color || "#16a34a";
    const targetTenantId = tenant?.id || resolvedTenantId || null;
    const firstName = fullName.trim().split(" ")[0];
    const now = new Date().toISOString();

    const isValuation =
      sourceType === "Valuation Funnel" ||
      String(leadRole).toLowerCase() === "seller";

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
      new URL(request.url).origin;

    // Resolve valuation figures & live report URL (never links back to a blank form!)
    const midEst = Number(estimatedValue) || 0;
    const lowEst =
      Number(valuationRangeLow) || (midEst > 0 ? Math.round((midEst * 0.94) / 1000) * 1000 : 0);
    const highEst =
      Number(valuationRangeHigh) || (midEst > 0 ? Math.round((midEst * 1.06) / 1000) * 1000 : 0);
    const netEst =
      Number(estimatedNetProceeds) || (midEst > 0 ? Math.round(midEst * 0.93) : 0);

    const resolvedReportUrl =
      String(reportUrl || "").trim() ||
      (targetTenantId && propertyAddress
        ? `${origin}/valuation/${targetTenantId}?report=1&address=${encodeURIComponent(
            propertyAddress.trim()
          )}${midEst > 0 ? `&mid=${midEst}` : ""}`
        : `${origin}/valuation/${targetTenantId || ""}`);

    const initialContext = propertyAddress
      ? `Inquired about ${propertyAddress}${
          inquiryNotes ? ` — "${inquiryNotes}"` : ""
        }`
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
        asset_type: isValuation ? "Seller" : "Buyer",
        location: propertyAddress || undefined,
        timeline: timelineMatch ? timelineMatch[0] : undefined,
        summary: initialContext,
      },
      listingsContext: propertyAddress,
    });

    const fulfillment = await runAutonomousFulfillment({
      supabase,
      tenant,
      lead: {
        tenant_id: targetTenantId,
        full_name: fullName.trim(),
        location: propertyAddress,
        qualification_data: concierge.qualificationData,
      },
      messageText: `${
        isValuation ? "what is my home worth " : ""
      }${propertyAddress} ${inquiryNotes}`,
      reportUrl: isValuation ? resolvedReportUrl : undefined,
      estimateRange:
        isValuation && lowEst > 0 && highEst > 0
          ? { low: lowEst, mid: midEst, high: highEst }
          : undefined,
    });

    const finalReply =
      isValuation && lowEst > 0 && highEst > 0
        ? `Hi ${firstName}! Your preliminary home value estimate for ${
            propertyAddress || "your property"
          } with ${workspaceName} is $${lowEst.toLocaleString()} – $${highEst.toLocaleString()} (midpoint ~$${midEst.toLocaleString()}). View your full equity breakdown here: ${resolvedReportUrl} — reply anytime if you'd like recent sold comps or a quick 5-minute pricing call!`
        : fulfillment.handledAutonomously && fulfillment.reply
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
      ...(isValuation
        ? {
            valuation_low: lowEst,
            valuation_mid: midEst,
            valuation_high: highEst,
            valuation_net: netEst,
            valuation_report_url: resolvedReportUrl,
          }
        : {}),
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
          estimated_value: midEst || existingLead.estimated_value || 0,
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
          tcpa_consent:
            Boolean(tcpaConsent) || Boolean(existingLead.tcpa_consent),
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
            estimated_value: midEst,
            status: "New Leads",
            tag: isValuation ? "Seller / Valuation" : "Property Inquiry",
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
      formatE164(
        tenant?.twilio_phone_number ||
          tenant?.mainline_phone_number ||
          tenant?.retell_from_number ||
          process.env.TWILIO_PHONE_NUMBER
      ) || "";

    // 1. Instant Autonomous SMS Speed-to-Lead (logged to lead_messages)
    let smsSent = false;
    if (Boolean(tcpaConsent) && cleanPhone && twilioFrom) {
      const smsText = isValuation && lowEst > 0 && highEst > 0
        ? `Hi ${firstName}! Your ${workspaceName} home value estimate for ${propertyAddress} is $${lowEst.toLocaleString()}-$${highEst.toLocaleString()}. Full report: ${resolvedReportUrl} (Reply STOP to opt out)`
        : `${finalReply}\n\n(Reply STOP to opt out)`;

      smsSent = await sendTwilioSms({
        to: cleanPhone,
        from: twilioFrom,
        body: smsText,
      });

      if (smsSent && createdLead?.id) {
        await supabase.from("lead_messages").insert([
          {
            lead_id: createdLead.id,
            direction: "OUTBOUND",
            body: smsText,
          },
        ]);
      }
    }

    // 2. Instant Branded Email Speed-to-Lead via Resend
    if (cleanEmail && process.env.RESEND_API_KEY) {
      const emailSubject = isValuation
        ? propertyAddress
          ? `Your Home Value Estimate for ${propertyAddress}${
              lowEst > 0 && highEst > 0
                ? ` ($${lowEst.toLocaleString()} – $${highEst.toLocaleString()})`
                : ""
            }`
          : `Your ${workspaceName} Home Value Estimate`
        : propertyAddress
        ? `Info & Showing Times for ${propertyAddress}`
        : `Your ${workspaceName} Request`;

      const emailHtml = isValuation
        ? `
          <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#0f172a;">
            <div style="background:${brandColor};padding:22px 26px;color:#ffffff;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;opacity:0.9;">${workspaceName} • Home Valuation Report</div>
              <h2 style="margin:6px 0 0 0;font-size:20px;">Estimated Value for ${
                propertyAddress || "Your Property"
              }</h2>
            </div>
            <div style="padding:26px;font-size:15px;line-height:1.6;">
              <p style="margin:0 0 14px 0;">Hi ${firstName},</p>
              <p style="margin:0 0 18px 0;">Here is your preliminary home value and net-proceeds breakdown prepared by <strong>${agentName}</strong> with <strong>${workspaceName}</strong>:</p>
              ${
                midEst > 0
                  ? `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:20px;margin-bottom:20px;text-align:center;">
                      <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;letter-spacing:0.8px;">Estimated Market Value</div>
                      <div style="font-size:34px;font-weight:800;color:#0f172a;margin:6px 0;">$${midEst.toLocaleString()}</div>
                      <div style="font-size:14px;font-weight:700;color:${brandColor};">Estimated Range: $${lowEst.toLocaleString()} – $${highEst.toLocaleString()}</div>
                      <div style="margin-top:12px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:13px;color:#475569;">
                        Est. Sale Proceeds (Before Mortgage Payoff): <strong style="color:#0f172a;">$${netEst.toLocaleString()}</strong>
                      </div>
                    </div>`
                  : ""
              }
              <p style="margin:0 0 18px 0;font-size:14px;color:#334155;">Click below anytime to view your saved report, adjust property upgrades, or request recent street-level sold comps:</p>
              <a href="${resolvedReportUrl}" style="display:inline-block;background:${brandColor};color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;font-size:14px;">
                View My Full Valuation Report
              </a>
              <p style="margin:22px 0 0 0;font-size:13px;color:#475569;">Reply directly to this email if you'd like the 3 closest recently sold homes or a quick 5-minute equity call.</p>
              <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:13px;color:#64748b;">
                <strong style="color:#0f172a;">${agentName}</strong><br/>
                ${workspaceName}
              </div>
            </div>
          </div>`
        : `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;line-height:1.6;">
            <p style="white-space:pre-line;">${finalReply}</p>
            <p style="font-size:12px;color:#6b7280;margin-top:20px;">— ${workspaceName} Concierge</p>
          </div>`;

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
          subject: emailSubject,
          html: emailHtml,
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
      const reqOrigin = new URL(request.url).origin;
      await fetch(`${reqOrigin}/api/call-center/dial`, {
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
      smsSent,
      reportUrl: isValuation ? resolvedReportUrl : null,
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