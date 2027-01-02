import { sendConnectedEmail } from "@/lib/connectedEmail";
import { recordActivityLog } from "@/lib/activityLogger";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { runAiConcierge, ConciergeMessage } from "../../../lib/concierge";
import { formatE164 } from "../../../lib/formatE164";
import {
  runAutonomousFulfillment,
  escalateToAgentOnlyWhenNeeded,
  sendTwilioSms,
} from "@/lib/autonomous-fulfillment";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";
import {
  resolveLeadDripTrack,
  buildNextTrackStep,
  DRIP_TRACK_LABELS,
} from "@/lib/dripTracks";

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
      timeline = "",
      utmSource = "",
      campaignName = "",
      adId = "",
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

    const { data: tenant } = resolvedTenantId
      ? await supabase
          .from("tenants")
          .select("*")
          .eq("id", resolvedTenantId)
          .maybeSingle()
      : { data: null };

    const workspaceName =
      tenant?.brokerage?.trim() ||
      tenant?.name?.trim() ||
      "OperReach Real Estate";
    const agentName = tenant?.agent_name?.trim() || "Your Listing Specialist";
    const brandColor = tenant?.brand_color || "#16a34a";
    const targetTenantId = tenant?.id || resolvedTenantId || null;
    const firstName = fullName.trim().split(" ")[0];

    const nowDate = new Date();
    const now = nowDate.toISOString();
    const contactWindow = canContactLeadNow(nowDate);
    const isAllowedRightNow = contactWindow.allowed;
    const nextBusinessWindowIso = getNextAllowedOutreachIso(nowDate);

    const isValuation =
      sourceType === "Valuation Funnel" ||
      String(leadRole).toLowerCase().includes("sell");

    const resolvedLeadRole = isValuation
      ? "Seller"
      : String(leadRole).trim() ||
        (sourceType.toLowerCase().includes("property") || listingId
          ? "Buyer"
          : "Unclassified");

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
      new URL(request.url).origin;

    const midEst = Number(estimatedValue) || 0;
    const lowEst =
      Number(valuationRangeLow) ||
      (midEst > 0 ? Math.round((midEst * 0.94) / 1000) * 1000 : 0);
    const highEst =
      Number(valuationRangeHigh) ||
      (midEst > 0 ? Math.round((midEst * 1.06) / 1000) * 1000 : 0);
    const netEst =
      Number(estimatedNetProceeds) ||
      (midEst > 0 ? Math.round(midEst * 0.93) : 0);

    const resolvedReportUrl =
      String(reportUrl || "").trim() ||
      (targetTenantId && propertyAddress
        ? `${origin}/valuation/${targetTenantId}?report=1&address=${encodeURIComponent(
            propertyAddress.trim()
          )}${midEst > 0 ? `&mid=${midEst}` : ""}`
        : `${origin}/valuation/${targetTenantId || ""}`);

    const initialContext = isValuation
      ? `[Home Valuation Request] ${propertyAddress || "Property"} | Est. $${lowEst.toLocaleString()} – $${highEst.toLocaleString()} (Mid: $${midEst.toLocaleString()})${
          inquiryNotes ? ` | ${inquiryNotes}` : ""
        }`
      : propertyAddress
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
        asset_type: resolvedLeadRole === "Seller" ? "Seller" : "Buyer",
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
        ? `Hi ${firstName}, thanks for requesting a value for ${
            propertyAddress || "your home"
          }. The preliminary online estimate range is $${lowEst.toLocaleString()} – $${highEst.toLocaleString()} — condition and updates can move the real number. Full report: ${resolvedReportUrl} Want recent sold comps near you?`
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

    const extractedTimeline =
      String(timeline || "").trim() ||
      (timelineMatch ? timelineMatch[0] : "") ||
      String(concierge.qualificationData?.timeline || "");

    const syntheticCaptureLead = {
      source: sourceType,
      added_via: campaignName || utmSource || sourceType,
      tag: isValuation ? "Seller / Valuation" : "Property Inquiry",
      qualification_score: isValuation
        ? Math.max(78, concierge.score)
        : concierge.score,
      qualification_data: {
        ...concierge.qualificationData,
        ...(extractedTimeline ? { timeline: extractedTimeline } : {}),
        ...(utmSource ? { utm_source: utmSource } : {}),
        ...(campaignName ? { campaign_name: campaignName } : {}),
        ...(adId ? { ad_id: adId } : {}),
      },
    };

    const resolvedTrack = resolveLeadDripTrack(syntheticCaptureLead, {
      timeline: extractedTimeline,
      score: syntheticCaptureLead.qualification_score,
    });

    const daytimeTrackStep = buildNextTrackStep({
      lead: syntheticCaptureLead,
      track: resolvedTrack,
      stepIndex: 0,
      nowMs: nowDate.getTime(),
      timeZone: tenant?.timezone || "America/New_York",
      callAttempts: 0,
    });

    const mergedQualData = {
      ...(existingLead?.qualification_data || {}),
      ...concierge.qualificationData,
      ...(extractedTimeline ? { timeline: extractedTimeline } : {}),
      ...(utmSource ? { utm_source: utmSource } : {}),
      ...(campaignName ? { campaign_name: campaignName } : {}),
      ...(adId ? { ad_id: adId } : {}),
      dnc: false,
      ai_paused: false,
      lead_role_confirmed: resolvedLeadRole !== "Unclassified",
      drip_track: resolvedTrack,
      drip_track_label: DRIP_TRACK_LABELS[resolvedTrack],
      drip_step_index: 0,
      ...(isValuation
        ? {
            asset_type: "Seller",
            valuation_low: lowEst,
            valuation_mid: midEst,
            valuation_high: highEst,
            valuation_net: netEst,
            valuation_report_url: resolvedReportUrl,
          }
        : {}),
      ...(isAllowedRightNow
        ? {
            next_step: daytimeTrackStep,
          }
        : {
            revival_queue: {
              sms_status: Boolean(tcpaConsent) && formattedPhone ? "queued" : "none",
              call_status: Boolean(tcpaConsent) && formattedPhone ? "queued" : "none",
              scheduled_at: nextBusinessWindowIso,
              queued_at: now,
            },
            next_step: {
              label: `Queued Overnight Speed-to-Lead (${
                contactWindow.reason || "Next Business Morning"
              })`,
              channel: formattedPhone ? "Call" : "Email",
              scheduled_at: nextBusinessWindowIso,
              status: "scheduled",
              track: resolvedTrack,
              step_index: 0,
            },
          }),
      ...(fulfillment.criteria && Object.keys(fulfillment.criteria).length > 0
        ? { saved_search: { ...fulfillment.criteria, updated_at: now } }
        : {}),
    };

    const stamp = nowDate.toLocaleString("en-US", {
      timeZone: tenant?.timezone || "America/New_York",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const captureNoteLine = `[${stamp} • ${sourceType}] ${initialContext}`;
    const activityLabel = !isAllowedRightNow
      ? `${sourceType} (Queued for Business Hours)`
      : isValuation
      ? "Home Valuation Submitted"
      : `${sourceType} Captured`;

    let createdLead: any = null;

    if (existingLead?.id) {
      // Re-activate and promote existing lead back into active "New Leads" (unless already in Active Offers / Property Tours)
      const keepAdvancedStage =
        existingLead.status === "Active Offers" ||
        existingLead.status === "Property Tours";
      const nextStatus = keepAdvancedStage ? existingLead.status : "New Leads";
      const combinedNotes = [captureNoteLine, existingLead.notes || ""]
        .filter(Boolean)
        .join("\n");

      const fullUpdatePayload: Record<string, any> = {
        full_name: fullName.trim() || existingLead.full_name,
        email: email?.trim() || existingLead.email,
        phone: formattedPhone || existingLead.phone,
        location: propertyAddress || existingLead.location,
        estimated_value: midEst || existingLead.estimated_value || 0,
        status: nextStatus,
        lead_role:
          isValuation || !existingLead.lead_role || existingLead.lead_role === "Unclassified"
            ? resolvedLeadRole
            : existingLead.lead_role,
        tag: isValuation ? "Seller / Valuation" : existingLead.tag || "Property Inquiry",
        source: sourceType,
        lead_source: sourceType,
        qualification_score: Math.max(
          Number(existingLead.qualification_score || 0),
          isValuation ? 78 : concierge.score
        ),
        intent_score: Math.max(
          Number(existingLead.intent_score || 0),
          isValuation ? 78 : concierge.score
        ),
        qualification_data: mergedQualData,
        conversation_history: [
          ...(Array.isArray(existingLead.conversation_history)
            ? existingLead.conversation_history
            : []),
          ...fullHistory,
        ],
        notes: combinedNotes,
        last_contacted_at: now,
        last_activity_label: activityLabel,
        last_activity_at: now,
        // Bump created_at on re-submission if it was previously archived/old so it surfaces at top of Leads!
        ...(existingLead.status === "Archived / DNC" ? { created_at: now } : {}),
        tcpa_consent:
          Boolean(tcpaConsent) || Boolean(existingLead.tcpa_consent),
        tcpa_consent_at: tcpaConsent ? now : existingLead.tcpa_consent_at,
        opted_out: false,
        sms_opted_out: false,
      };

      let { data: updated, error: updateErr } = await supabase
        .from("leads")
        .update(fullUpdatePayload)
        .eq("id", existingLead.id)
        .select()
        .single();

      // Schema fallback if optional columns don't exist yet
      if (updateErr && !updated) {
        const retry = await supabase
          .from("leads")
          .update({
            full_name: fullName.trim() || existingLead.full_name,
            email: email?.trim() || existingLead.email,
            phone: formattedPhone || existingLead.phone,
            location: propertyAddress || existingLead.location,
            estimated_value: midEst || existingLead.estimated_value || 0,
            status: nextStatus,
            tag: isValuation ? "Seller / Valuation" : "Property Inquiry",
            qualification_score: Math.max(
              Number(existingLead.qualification_score || 0),
              isValuation ? 78 : concierge.score
            ),
            qualification_data: mergedQualData,
            notes: combinedNotes,
            last_contacted_at: now,
            tcpa_consent:
              Boolean(tcpaConsent) || Boolean(existingLead.tcpa_consent),
            sms_opted_out: false,
          })
          .eq("id", existingLead.id)
          .select()
          .single();
        updated = retry.data;
        updateErr = retry.error;
      }

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 400 });
      }
      createdLead = updated;
    } else {
      const fullInsertPayload: Record<string, any> = {
        ...(targetTenantId ? { tenant_id: targetTenantId } : {}),
        full_name: fullName.trim(),
        email: email?.trim() || null,
        phone: formattedPhone,
        location: propertyAddress || null,
        estimated_value: midEst,
        status: "New Leads",
        lead_role: resolvedLeadRole,
        tag: isValuation ? "Seller / Valuation" : "Property Inquiry",
        source: sourceType,
        added_via: sourceType,
        lead_source: sourceType,
        qualification_score: isValuation
          ? Math.max(78, concierge.score)
          : concierge.score,
        intent_score: isValuation
          ? Math.max(78, concierge.score)
          : concierge.score,
        qualification_data: mergedQualData,
        conversation_history: fullHistory,
        notes: captureNoteLine,
        last_contacted_at: now,
        last_activity_label: activityLabel,
        last_activity_at: now,
        tcpa_consent: Boolean(tcpaConsent),
        tcpa_consent_at: tcpaConsent ? now : null,
        tcpa_consent_url: consentUrl || null,
        sms_opted_out: false,
      };

      let { data: inserted, error: leadError } = await supabase
        .from("leads")
        .insert([fullInsertPayload])
        .select()
        .single();

      // Resilient fallback so missing optional DB columns never drop a captured lead!
      if (leadError && !inserted) {
        const fallbackInsert = await supabase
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
              qualification_score: isValuation ? 78 : concierge.score,
              qualification_data: mergedQualData,
              notes: captureNoteLine,
              last_contacted_at: now,
              tcpa_consent: Boolean(tcpaConsent),
              sms_opted_out: false,
            },
          ])
          .select()
          .single();
        inserted = fallbackInsert.data;
        leadError = fallbackInsert.error;
      }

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

    // 1. Autonomous SMS Speed-to-Lead (ONLY during 9 AM – 7 PM non-holiday business hours; otherwise queued cleanly for morning!)
    let smsSent = false;
    if (Boolean(tcpaConsent) && cleanPhone && twilioFrom && isAllowedRightNow) {
      const smsText =
        isValuation && lowEst > 0 && highEst > 0
          ? `Hi ${firstName}, preliminary online estimate range for ${propertyAddress || "your home"}: $${lowEst.toLocaleString()}–$${highEst.toLocaleString()} (condition/updates can move it). Report: ${resolvedReportUrl} (Reply STOP to opt out)`
          : /reply\s+stop/i.test(finalReply) ? finalReply : `${finalReply}\n\n(Reply STOP to opt out)`;

      smsSent = await sendTwilioSms({
        to: cleanPhone,
        from: twilioFrom,
        body: smsText,
      });

      if (smsSent && createdLead?.id) {
        await Promise.all([
          supabase.from("lead_messages").insert([
            {
              lead_id: createdLead.id,
              direction: "OUTBOUND",
              body: smsText,
            },
          ]),
          recordActivityLog({
            tenantId: targetTenantId,
            leadId: createdLead.id,
            leadName: fullName.trim(),
            leadPhone: cleanPhone,
            category: "sms_outbound",
            title: `Welcome SMS Sent to ${fullName.trim()}`,
            detail: smsText,
            href: "/leads",
          }),
        ]);
      }
    }

    // 1B. Immediate Connected Gmail to Lead (with Attached Calendar Booking Link)
    if (
      cleanEmail &&
      createdLead?.id &&
      tenant?.mainline_config?.connected_email?.access_token
    ) {
      const capBookingUrl = String(
        tenant?.booking_url || tenant?.mainline_config?.booking_url || ""
      ).trim();
      const capAgent = String(tenant?.agent_name || workspaceName || "Our Team").trim();
      const capSubj = isValuation
        ? `Your Home Value Report${propertyAddress ? ` for ${propertyAddress}` : ""} — ${capAgent}`
        : `Details & Next Steps — ${capAgent}`;
      const capEmailBody = [
        `Hi ${firstName},`,
        "",
        isValuation && lowEst > 0 && highEst > 0
          ? `Your preliminary valuation range${propertyAddress ? ` for ${propertyAddress}` : ""} came in at $${lowEst.toLocaleString()} - $${highEst.toLocaleString()}.\n\nFull interactive report: ${resolvedReportUrl}`
          : finalReply,
        "",
        "Feel free to reply directly to this email with any questions.",
        capBookingUrl
          ? `\nWant to pick a quick time on ${capAgent}'s calendar? Book directly here:\n${capBookingUrl}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      const capEmRes = await sendConnectedEmail({
        supabase,
        tenant,
        toEmail: cleanEmail,
        toName: fullName.trim(),
        subject: capSubj,
        textBody: capEmailBody,
      });

      if (capEmRes.ok) {
        await Promise.all([
          supabase.from("lead_messages").insert([
            {
              lead_id: createdLead.id,
              direction: "OUTBOUND",
              body: `[Connected Gmail Sent • Welcome] To ${cleanEmail}: ${capEmailBody}`,
            },
          ]),
          recordActivityLog({
            tenantId: targetTenantId,
            leadId: createdLead.id,
            leadName: fullName.trim(),
            leadPhone: cleanEmail,
            category: "email_outbound",
            title: `Connected Gmail Sent to ${fullName.trim()}`,
            detail: `Subject: ${capSubj}\n\n${capEmailBody}`,
            href: "/leads",
          }),
        ]);
      }
    }

    // 2. System Alert Email to the Agent via Resend (Pipe 1: Platform Alerts Only!)
    const agentAlertEmail = String(tenant?.agent_alert_email || "").trim();
    if (false && agentAlertEmail) /* In-app activity log handles agent capture alerts */ {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from:
            process.env.RESEND_FROM_EMAIL ||
            `OperReach Alerts <concierge@operreach.com>`,
          to: [agentAlertEmail],
          subject: `New ${resolvedLeadRole} Lead Captured: ${fullName.trim()} (${sourceType})`,
          html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#0f172a;border:1px solid #e2e8f0;border-radius:12px;">
            <div style="font-size:12px;font-weight:700;color:${brandColor};text-transform:uppercase;">New ${sourceType} Lead</div>
            <h2 style="margin:6px 0 12px;">${fullName.trim()}</h2>
            <p style="margin:4px 0;font-size:14px;"><strong>Role:</strong> ${resolvedLeadRole}</p>
            ${cleanPhone ? `<p style="margin:4px 0;font-size:14px;"><strong>Phone:</strong> ${cleanPhone}</p>` : ""}
            ${cleanEmail ? `<p style="margin:4px 0;font-size:14px;"><strong>Email:</strong> ${cleanEmail}</p>` : ""}
            ${propertyAddress ? `<p style="margin:4px 0;font-size:14px;"><strong>Property:</strong> ${propertyAddress}</p>` : ""}
            ${
              isValuation && midEst > 0
                ? `<p style="margin:4px 0;font-size:14px;"><strong>Preliminary Range:</strong> $${lowEst.toLocaleString()} – $${highEst.toLocaleString()} (Mid: $${midEst.toLocaleString()})</p>`
                : ""
            }
            <p style="margin:12px 0 0;font-size:13px;color:#475569;">${
              isAllowedRightNow
                ? "Instant AI speed-to-lead outreach has been triggered."
                : `Captured outside calling hours (${contactWindow.reason}) — automatically queued for next business morning.`
            }</p>
          </div>`,
        }),
      }).catch(() => null);
    }

    // 3. Autonomous Outbound AI Voice Call (Schedules for 9:05 AM next business day if captured overnight or on a holiday!)
    const hasLiveVoice = Boolean(
      (tenant?.retell_api_key || process.env.RETELL_API_KEY) &&
        (tenant?.retell_agent_id ||
          process.env.RETELL_MASTER_AGENT_ID ||
          process.env.RETELL_AGENT_ID) &&
        (tenant?.mainline_phone_number ||
          tenant?.retell_from_number ||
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
      await fetch(`${origin}/api/call-center/dial`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: targetTenantId,
          leadIds: [createdLead.id],
          sessionName: `Auto Speed-to-Lead (${sourceType})`,
          scheduledFor: isAllowedRightNow ? (fulfillment.escalationReason ? null : new Date(Date.now() + 4 * 60 * 1000).toISOString()) : nextBusinessWindowIso,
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
                status: isAllowedRightNow
                  ? "Auto-Triggered on Capture"
                  : "Queued for Business Hours",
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
      dripTrack: resolvedTrack,
      smsSent,
      queuedForBusinessHours: !isAllowedRightNow,
      nextOutreachWindow: !isAllowedRightNow ? nextBusinessWindowIso : null,
      reportUrl: isValuation ? resolvedReportUrl : null,
      conciergeReply: finalReply,
      qualificationScore: createdLead?.qualification_score || concierge.score,
      stage: createdLead?.status || "New Leads",
      leadRole: resolvedLeadRole,
      listingId: listingId || null,
      bookingUrl: tenant?.booking_url || null,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Failed to submit capture form";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}