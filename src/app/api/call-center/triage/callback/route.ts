import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";

export const dynamic = "force-dynamic";

const BROKERAGE_OR_AGENT_REGEX =
  /\b(berkshire\s+hathaway|bhhs|homeservices|re\s*\/?\s*max|keller\s+williams|coldwell\s+banker|century\s*21|compass|exp\s+realty|sotheby'?s|douglas\s+elliman|weichert|watson\s+realty|florida\s+homes\s+realty|exit\s+realty|fathom\s+realty|real\s+broker|lpt\s+realty|dalton\s+wade|charles\s+rutenberg|united\s+real\s+estate|realty|real\s+estate|properties|brokerage|realtors)\b/i;

const TRANSACTION_TOPIC_REGEX =
  /\b(repair\s+request|repair\s+addendum|inspection\s+response|binsr|earnest\s+money|escrow|binder|closing\s+disclosure|clear\s+to\s+close|lockbox|cbs\s+code|supra|showingtime|co-?op\s+commission|counter\s*offer)\b/i;

function parseAgentNameAndBrokerage(rawName: string): {
  cleanCallerName: string;
  brokerageLabel: string;
} {
  const cleaned = rawName.trim();
  const withMatch = cleaned.match(/^(.+?)\s+(?:with|from|at|over\s+at)\s+(.+)$/i);
  if (withMatch) {
    return {
      cleanCallerName: withMatch[1].trim(),
      brokerageLabel: withMatch[2].trim(),
    };
  }
  return { cleanCallerName: cleaned, brokerageLabel: "" };
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const args = body.args || body;
    const callObj = body.call || {};

    const rawCallerName = String(args.caller_name || "Mainline Caller").trim();
    const callerPhone =
      formatE164(args.caller_phone || callObj.from_number || "") ||
      String(args.caller_phone || callObj.from_number || "Unknown");
    const callerCategory = String(
      args.caller_category || args.role || "General Inquiry"
    ).trim();
    const requestedAssignee = String(args.assign_to || "").trim();
    const callbackRequested =
      args.callback_requested !== false &&
      args.callback_requested !== "false" &&
      !/fyi|no callback|answered on call/i.test(String(args.urgency || ""));
    const isLiveTransfer = /live transfer|transfer/i.test(
      String(args.urgency || "")
    );
    const urgency = isLiveTransfer
      ? "Live Transfer"
      : callbackRequested
      ? String(args.urgency || "Callback Requested").trim()
      : "FYI — Handled by AI";
    const reasonSummary = String(
      args.reason ||
        args.notes ||
        (isLiveTransfer
          ? "Live transfer initiated from main line."
          : callbackRequested
          ? "Requested callback on main line."
          : "Inquiry answered on call — no callback needed.")
    ).trim();
    const propertyAddress = String(args.property_address || "").trim();

    const isCobrokeAgent =
      /\bagent\b|\bbroker\b|\brealtor\b|\bco-?broke\b|\btc\b|\bcoordinator\b/i.test(
        callerCategory
      ) ||
      BROKERAGE_OR_AGENT_REGEX.test(rawCallerName) ||
      BROKERAGE_OR_AGENT_REGEX.test(String(args.brokerage || "")) ||
      TRANSACTION_TOPIC_REGEX.test(reasonSummary);

    const parsed = parseAgentNameAndBrokerage(rawCallerName);
    const cleanCallerName = isCobrokeAgent
      ? parsed.cleanCallerName
      : rawCallerName;
    const brokerageLabel =
      String(args.brokerage || "").trim() ||
      (isCobrokeAgent ? parsed.brokerageLabel : "");

    const displayCallerWithBrokerage =
      isCobrokeAgent && brokerageLabel
        ? `${cleanCallerName} (${brokerageLabel})`
        : cleanCallerName;

    const rawTenantId = String(
      args.tenant_id ||
        callObj.metadata?.tenantId ||
        callObj.retell_llm_dynamic_variables?.tenant_id ||
        ""
    ).trim();
    const tenantId =
      rawTenantId && !rawTenantId.includes("{") ? rawTenantId : "";

    const dialed10 = (formatE164(callObj.to_number || "") || "")
      .replace(/\D/g, "")
      .slice(-10);

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    let tenant: any = null;
    if (tenantId) {
      const { data } = await supabase
        .from("tenants")
        .select("*")
        .eq("id", tenantId)
        .maybeSingle();
      tenant = data;
    }
    if (!tenant) {
      const { data: list } = await supabase
        .from("tenants")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(100);
      tenant =
        (dialed10 &&
          (list || []).find((t: any) =>
            [
              t.mainline_phone_number,
              t.retell_phone_number,
              t.twilio_phone_number,
            ]
              .filter(Boolean)
              .some((n: string) =>
                String(n).replace(/\D/g, "").endsWith(dialed10)
              )
          )) ||
        list?.[0] ||
        null;
    }

    if (!tenant) {
      return NextResponse.json({ logged: false, error: "Workspace not found" });
    }

    const cfg = tenant.mainline_config || {};
    const activeRoster = (
      Array.isArray(cfg.team_roster) ? cfg.team_roster : []
    ).filter((m: any) => m && m.active !== false && m.name);

    const ownerMember =
      activeRoster.find(
        (m: any) =>
          /lead agent|owner|broker/i.test(String(m.role || "")) ||
          (tenant.agent_name &&
            m.name.toLowerCase().includes(String(tenant.agent_name).split(" ")[0].toLowerCase()))
      ) || {
        name: tenant.agent_name || "Frankie Guerrido",
        role: "Lead Agent / Owner",
        phone: tenant.agent_transfer_phone || tenant.agent_alert_phone || "",
        email: tenant.agent_alert_email || "",
      };

    const conciergeMember = activeRoster.find((m: any) =>
      /concierge|coordinator|admin|assistant/i.test(String(m.role || ""))
    );

    const combinedContext = `${requestedAssignee} ${callerCategory} ${reasonSummary} ${rawCallerName}`;
    const ownerFirstName = String(ownerMember.name || "Frankie").split(" ")[0];
    const ownerNameRegex = new RegExp(`\\b${ownerFirstName}\\b`, "i");

    const isTransferRetryOrFallback =
      Boolean(args.transfer_failed || args.fallback_to_owner) ||
      /\b(unavailable|didn't go through|could not complete|failed transfer|fallback|second try)\b/i.test(
        combinedContext
      );

    const wantsOwnerDirectly =
      isTransferRetryOrFallback ||
      ownerNameRegex.test(combinedContext) ||
      /\b(he sent me a text|sent me a text|texted me|returning his call|lead agent|owner|sell|seller|selling|list my|land)\b/i.test(
        combinedContext
      );

    const explicitRosterMatch =
      requestedAssignee && !isTransferRetryOrFallback
        ? activeRoster.find(
            (m: any) =>
              m.name.toLowerCase().includes(requestedAssignee.toLowerCase()) ||
              requestedAssignee.toLowerCase().includes(m.name.toLowerCase())
          )
        : null;

    const matchedMember = wantsOwnerDirectly
      ? ownerMember
      : explicitRosterMatch ||
        conciergeMember ||
        ownerMember;

    const assigneeName = matchedMember.name;
    const assigneeRole = matchedMember.role || "Lead Agent";
    const assigneeEmail =
      matchedMember.email ||
      tenant.agent_alert_email ||
      tenant.alert_email ||
      null;
    const assigneePhone = formatE164(
      matchedMember.phone ||
        tenant.agent_transfer_phone ||
        tenant.agent_alert_phone
    );

    const ownerFallbackPhone = formatE164(
      ownerMember.phone ||
        tenant.agent_transfer_phone ||
        tenant.agent_alert_phone
    );
    const hasOwnerFallback =
      Boolean(ownerFallbackPhone) && ownerFallbackPhone !== assigneePhone;
    const nowIso = new Date().toISOString();

    const stamp = new Date().toLocaleString("en-US", {
      timeZone: tenant.timezone || "America/New_York",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    // 1. Upsert Contact / Lead record (NO outreach_track column — paused state stored safely in qualification_data)
    let leadId: string | null = null;
    const digits10 = callerPhone.replace(/\D/g, "").slice(-10);

    if (digits10) {
      const { data: existing } = await supabase
        .from("leads")
        .select("id, notes, qualification_data")
        .eq("tenant_id", tenant.id)
        .or(`phone.eq.${callerPhone},phone.ilike.%${digits10}`)
        .limit(1)
        .maybeSingle();

      const categoryLabel = isCobrokeAgent ? "Co-Broke Agent" : callerCategory;
      const noteLine = `[${stamp} • Mainline Triage → ${assigneeName}] (${categoryLabel} • ${urgency}) ${reasonSummary}`;

      if (isCobrokeAgent) {
        const cleanedPrevQual = { ...(existing?.qualification_data || {}) };
        delete cleanedPrevQual.next_step;

        const agentQual = {
          ...cleanedPrevQual,
          is_cobroke_agent: true,
          ai_paused: true,
          outreach_track: "paused",
          brokerage:
            brokerageLabel || existing?.qualification_data?.brokerage || null,
          ...(propertyAddress ? { property_inquired: propertyAddress } : {}),
        };

        if (existing?.id) {
          leadId = existing.id;
          await supabase
            .from("leads")
            .update({
              full_name: displayCallerWithBrokerage,
              lead_role: "Co-Broke Agent",
              status: "Co-Broke / Agent",
              tag: brokerageLabel || "Co-Broke / Agent",
              ...(propertyAddress ? { location: propertyAddress } : {}),
              qualification_data: agentQual,
              last_contacted_at: nowIso,
              last_activity_label: propertyAddress
                ? `Agent Inquiry: ${propertyAddress}`
                : "Co-Broke Agent Call",
              last_activity_at: nowIso,
              notes: [noteLine, existing.notes || ""].filter(Boolean).join("\n"),
            })
            .eq("id", existing.id);
        } else {
          const { data: createdAgent } = await supabase
            .from("leads")
            .insert([
              {
                tenant_id: tenant.id,
                full_name: displayCallerWithBrokerage,
                phone: callerPhone,
                location: propertyAddress || null,
                status: "Co-Broke / Agent",
                lead_role: "Co-Broke Agent",
                tag: brokerageLabel || "Co-Broke / Agent",
                source: "Mainline AI Receptionist",
                added_via: propertyAddress
                  ? `${propertyAddress} • Agent Inquiry`
                  : "Mainline Agent Inquiry",
                qualification_data: agentQual,
                last_activity_label: propertyAddress
                  ? `Agent Inquiry: ${propertyAddress}`
                  : "Co-Broke Agent Call",
                last_activity_at: nowIso,
                last_contacted_at: nowIso,
                assigned_agent_email: assigneeEmail,
                notes: noteLine,
              },
            ])
            .select("id")
            .single();
          leadId = createdAgent?.id || null;
        }
      } else if (existing?.id) {
        leadId = existing.id;
        await supabase
          .from("leads")
          .update({
            last_contacted_at: nowIso,
            last_activity_label: isLiveTransfer
              ? `Live Transfer → ${assigneeName}`
              : callbackRequested
              ? `Callback Queued (${assigneeName})`
              : "Mainline Inquiry Answered",
            last_activity_at: nowIso,
            notes: [noteLine, existing.notes || ""].filter(Boolean).join("\n"),
          })
          .eq("id", existing.id);
      } else if (/seller|buyer|investor/i.test(callerCategory)) {
        const role = /seller/i.test(callerCategory)
          ? "Seller"
          : /invest/i.test(callerCategory)
          ? "Investor"
          : "Buyer";
        const { data: created } = await supabase
          .from("leads")
          .insert([
            {
              tenant_id: tenant.id,
              full_name: cleanCallerName,
              phone: callerPhone,
              location: propertyAddress || null,
              status: "Contacted",
              lead_role: role,
              tag: `Mainline • ${role}`,
              source: "Mainline AI Receptionist",
              added_via: propertyAddress
                ? `${propertyAddress} • Mainline Call`
                : "Mainline AI Receptionist",
              last_activity_label: isLiveTransfer
                ? `Live Transfer → ${assigneeName}`
                : `Callback Queued (${assigneeName})`,
              last_activity_at: nowIso,
              last_contacted_at: nowIso,
              assigned_agent_email: assigneeEmail,
              qualification_score: role === "Seller" ? 85 : 75,
              intent_score: role === "Seller" ? 85 : 75,
              notes: noteLine,
            },
          ])
          .select("id")
          .single();
        leadId = created?.id || null;
      }
    }

    // 2. Create Task for Assigned Team Member
    const categoryBadge = isCobrokeAgent ? "Co-Broke Agent" : callerCategory;
    const taskTitle =
      isCobrokeAgent && !isLiveTransfer && !callbackRequested
        ? `[Showing Check-In • ${assigneeName}] Follow up with ${displayCallerWithBrokerage} (${callerPhone})${
            propertyAddress ? ` re: ${propertyAddress}` : ""
          } — ask if their buyer had any other questions`
        : `[${assigneeName} • ${urgency}] ${displayCallerWithBrokerage} (${categoryBadge} • ${callerPhone})${
            propertyAddress ? ` re: ${propertyAddress}` : ""
          } — ${reasonSummary.slice(0, 100)}`;

    const taskDueMs =
      isCobrokeAgent && !isLiveTransfer && !callbackRequested
        ? Date.now() + 24 * 60 * 60 * 1000
        : Date.now() + 60 * 60 * 1000;

    await supabase.from("tasks").insert([
      {
        tenant_id: tenant.id,
        lead_id: leadId,
        title: taskTitle,
        task_type: isCobrokeAgent
          ? "Buyer's Agent Follow-Up"
          : `Mainline → ${assigneeName}`,
        priority: isLiveTransfer || callbackRequested ? "High" : "Medium",
        due_date: new Date(taskDueMs).toISOString(),
        assigned_to_email: assigneeEmail,
        created_by_email: "mainline-triage@operreach.com",
        completed: false,
      },
    ]);

    // 3. Instant SMS + Backup System Email Alert to Assigned Team Member
    const fromPhone = formatE164(
      tenant.twilio_phone_number ||
        process.env.TWILIO_PHONE_NUMBER ||
        process.env.TWILIO_FROM_PHONE
    );

    const smsHeader = isLiveTransfer
      ? `[INCOMING TRANSFER → ${assigneeName.toUpperCase()}]`
      : callbackRequested
      ? `[CALLBACK REQUESTED → ${assigneeName.toUpperCase()}]`
      : `[FYI AGENT INQUIRY → ${assigneeName.toUpperCase()}]`;

    const alertSummaryLine = `${smsHeader} ${displayCallerWithBrokerage} (${callerPhone} • ${categoryBadge})${
      propertyAddress ? ` re: ${propertyAddress}` : ""
    }: ${reasonSummary.slice(0, 140)}`;

    if (assigneePhone && fromPhone) {
      await sendTwilioSms({
        to: assigneePhone,
        from: fromPhone,
        body: alertSummaryLine,
      });
    }
    // Backup SMS alert to Owner/Frankie on live transfers & callbacks routed to Concierge so no lead is missed if Concierge phone has issues
    if (hasOwnerFallback && fromPhone && (isLiveTransfer || callbackRequested)) {
      await sendTwilioSms({
        to: ownerFallbackPhone!,
        from: fromPhone,
        body: `${alertSummaryLine} (Backup copy to ${ownerMember.name})`,
      }).catch(() => null);
    }

    if (
      (isLiveTransfer || callbackRequested) &&
      false && assigneeEmail /* Handled via in-app Call Center log & SMS alert */
    ) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from:
            process.env.RESEND_FROM_EMAIL ||
            "OperReach Mainline <alerts@operreach.com>",
          to: [assigneeEmail],
          subject: `${smsHeader} ${displayCallerWithBrokerage}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;">
            <p>${alertSummaryLine}</p>
          </div>`,
        }),
      }).catch(() => null);
    }

    const fallbackWhisper = `${assigneeName} was unavailable. ${ownerMember.name}, I have ${cleanCallerName} on the line regarding ${reasonSummary.slice(0, 90)} — are you able to take this call?`;

    return NextResponse.json({
      logged: true,
      assigned_to: assigneeName,
      assigned_role: assigneeRole,
      transfer_phone: assigneePhone || ownerFallbackPhone || null,
      fallback_transfer_to: hasOwnerFallback ? ownerMember.name : null,
      fallback_transfer_phone: hasOwnerFallback ? ownerFallbackPhone : null,
      fallback_whisper: hasOwnerFallback ? fallbackWhisper : null,
      is_cobroke_agent: isCobrokeAgent,
      callback_requested: callbackRequested,
      message: isLiveTransfer
        ? hasOwnerFallback
          ? `SMS briefing sent to ${assigneeName} (${assigneeRole}). Proceed with transfer_call to ${assigneePhone}. IMPORTANT FALLBACK: If transfer to ${assigneePhone} fails or cannot complete, IMMEDIATELY call transfer_call to ${ownerMember.name} at ${ownerFallbackPhone} with handoff message: "${fallbackWhisper}"`
          : `SMS briefing sent to ${assigneeName} (${assigneeRole}). Proceed with transfer_call to ${assigneePhone}.`
        : callbackRequested
        ? `Callback logged and sent to ${assigneeName} (${assigneeRole}).`
        : `Co-Broke Agent saved and next-day showing check-in queued for ${assigneeName}.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to log callback" },
      { status: 500 }
    );
  }
}