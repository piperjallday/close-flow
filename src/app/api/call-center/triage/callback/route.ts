import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";

export const dynamic = "force-dynamic";

function parseAgentNameAndBrokerage(rawName: string): {
  cleanCallerName: string;
  brokerageLabel: string;
} {
  const cleaned = rawName.trim();
  const withMatch = cleaned.match(/^(.+?)\s+(?:with|from|at)\s+(.+)$/i);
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
      /\bagent\b|\bbroker\b|\brealtor\b|\bco-broke\b/i.test(callerCategory) ||
      /\swith\s+.*(realty|real estate|properties|group|brokerage|keller|remax|re\/max|exp|compass|coldwell|century)/i.test(
        rawCallerName
      );

    const { cleanCallerName, brokerageLabel } = isCobrokeAgent
      ? parseAgentNameAndBrokerage(rawCallerName)
      : { cleanCallerName: rawCallerName, brokerageLabel: "" };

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

    // Match active roster member; prefer Client Concierge (Cheyzelle) for front-line routing when no specific name was requested
    const cfg = tenant.mainline_config || {};
    const activeRoster = (
      Array.isArray(cfg.team_roster) ? cfg.team_roster : []
    ).filter((m: any) => m && m.active !== false && m.name);

    const conciergeMember = activeRoster.find((m: any) =>
      /concierge|coordinator|admin|assistant/i.test(String(m.role || ""))
    );

    const matchedMember =
      (requestedAssignee &&
        activeRoster.find(
          (m: any) =>
            m.name.toLowerCase().includes(requestedAssignee.toLowerCase()) ||
            requestedAssignee.toLowerCase().includes(m.name.toLowerCase())
        )) ||
      conciergeMember ||
      activeRoster[0] || {
        name: tenant.agent_name || "Client Concierge",
        role: "Client Concierge",
        phone: tenant.agent_alert_phone || tenant.agent_transfer_phone || "",
        email: tenant.agent_alert_email || "",
      };

    const assigneeName = matchedMember.name;
    const assigneeRole = matchedMember.role || "Client Concierge";
    const assigneeEmail =
      matchedMember.email || tenant.agent_alert_email || null;
    const assigneePhone = formatE164(
      matchedMember.phone ||
        tenant.agent_alert_phone ||
        tenant.agent_transfer_phone
    );
    const nowIso = new Date().toISOString();

    const stamp = new Date().toLocaleString("en-US", {
      timeZone: tenant.timezone || "America/New_York",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    // 1. Upsert Contact / Lead record:
    // - Buyer's Agents are saved as lead_role="Buyer's Agent", status="Co-Broke / Agent", outreach_track="paused"
    //   so they appear in Contacts Directory + Follow-Up Tasks, NOT in Leads & Assignment or buyer drips!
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

      const categoryLabel = isCobrokeAgent ? "Buyer's Agent" : callerCategory;
      const noteLine = `[${stamp} • Mainline Triage → ${assigneeName}] (${categoryLabel} • ${urgency}) ${reasonSummary}`;

      if (isCobrokeAgent) {
        const agentQual = {
          ...(existing?.qualification_data || {}),
          is_cobroke_agent: true,
          ai_paused: true,
          brokerage: brokerageLabel || existing?.qualification_data?.brokerage || null,
          ...(propertyAddress ? { property_inquired: propertyAddress } : {}),
        };

        if (existing?.id) {
          leadId = existing.id;
          await supabase
            .from("leads")
            .update({
              full_name: displayCallerWithBrokerage,
              lead_role: "Buyer's Agent",
              status: "Co-Broke / Agent",
              tag: brokerageLabel || "Buyer's Agent",
              ...(propertyAddress ? { location: propertyAddress } : {}),
              outreach_track: "paused",
              qualification_data: agentQual,
              last_contacted_at: nowIso,
              last_activity_label: propertyAddress
                ? `Agent Inquiry: ${propertyAddress}`
                : "Buyer's Agent Inquiry",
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
                lead_role: "Buyer's Agent",
                tag: brokerageLabel || "Buyer's Agent",
                source: "Mainline AI Receptionist",
                added_via: propertyAddress
                  ? `${propertyAddress} • Agent Inquiry`
                  : "Mainline Agent Inquiry",
                outreach_track: "paused",
                qualification_data: agentQual,
                last_activity_label: propertyAddress
                  ? `Agent Inquiry: ${propertyAddress}`
                  : "Buyer's Agent Inquiry",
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

    // 2. Create Task for Assigned Team Member (Plus Showing Feedback Check-In Task for Buyer's Agents)
    const categoryBadge = isCobrokeAgent ? "Buyer's Agent" : callerCategory;
    const taskTitle = isCobrokeAgent && !isLiveTransfer && !callbackRequested
      ? `[Showing Check-In • ${assigneeName}] Follow up with ${displayCallerWithBrokerage} (${callerPhone})${
          propertyAddress ? ` re: ${propertyAddress}` : ""
        } — ask if their buyer had any other questions`
      : `[${assigneeName} • ${urgency}] ${displayCallerWithBrokerage} (${categoryBadge} • ${callerPhone})${
          propertyAddress ? ` re: ${propertyAddress}` : ""
        } — ${reasonSummary.slice(0, 100)}`;

    const taskDueMs =
      isCobrokeAgent && !isLiveTransfer && !callbackRequested
        ? Date.now() + 24 * 60 * 60 * 1000 // Next-day courtesy showing check-in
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

    // 3. Instant SMS Alert to Assigned Team Member (Cheyzelle)
    const fromPhone = formatE164(
      tenant.twilio_phone_number ||
        process.env.TWILIO_PHONE_NUMBER ||
        process.env.TWILIO_FROM_PHONE
    );

    if (assigneePhone && fromPhone) {
      const smsHeader = isLiveTransfer
        ? `[INCOMING TRANSFER → ${assigneeName.toUpperCase()}]`
        : callbackRequested
        ? `[CALLBACK REQUESTED → ${assigneeName.toUpperCase()}]`
        : `[FYI AGENT INQUIRY → ${assigneeName.toUpperCase()}]`;

      await sendTwilioSms({
        to: assigneePhone,
        from: fromPhone,
        body: `${smsHeader} ${displayCallerWithBrokerage} (${callerPhone} • ${categoryBadge})${
          propertyAddress ? ` re: ${propertyAddress}` : ""
        }: ${reasonSummary.slice(0, 140)}`,
      });
    }

    return NextResponse.json({
      logged: true,
      assigned_to: assigneeName,
      assigned_role: assigneeRole,
      transfer_phone: assigneePhone || null,
      is_cobroke_agent: isCobrokeAgent,
      callback_requested: callbackRequested,
      message: isLiveTransfer
        ? `SMS briefing sent to ${assigneeName} (${assigneeRole}). Proceed with transfer_call to ${assigneePhone}.`
        : callbackRequested
        ? `Callback logged and texted to ${assigneeName} (${assigneeRole}).`
        : `Buyer's Agent saved to Contacts Directory and next-day showing check-in queued for ${assigneeName}.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to log callback" },
      { status: 500 }
    );
  }
}