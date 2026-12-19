import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const args = body.args || body;
    const callObj = body.call || {};

    const callerName = String(args.caller_name || "Mainline Caller").trim();
    const callerPhone =
      formatE164(args.caller_phone || callObj.from_number || "") ||
      String(args.caller_phone || callObj.from_number || "Unknown");
    const callerCategory = String(
      args.caller_category || "General Inquiry"
    ).trim();
    const requestedAssignee = String(args.assign_to || "").trim();
    const urgency = String(args.urgency || "Callback Requested").trim();
    const reasonSummary = String(
      args.reason || "Requested callback on main line."
    ).trim();
    const propertyAddress = String(args.property_address || "").trim();

    const tenantId =
      args.tenant_id ||
      callObj.metadata?.tenantId ||
      callObj.retell_llm_dynamic_variables?.tenant_id ||
      "";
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

    // Match against ONLY active roster members; if someone left/was removed, auto-fallback to primary agent
    const cfg = tenant.mainline_config || {};
    const activeRoster = (
      Array.isArray(cfg.team_roster) ? cfg.team_roster : []
    ).filter((m: any) => m && m.active !== false && m.name);

    const matchedMember =
      activeRoster.find(
        (m: any) =>
          m.name.toLowerCase().includes(requestedAssignee.toLowerCase()) ||
          requestedAssignee.toLowerCase().includes(m.name.toLowerCase())
      ) ||
      activeRoster[0] || {
        name: tenant.agent_name || "Lead Agent",
        phone: tenant.agent_alert_phone || tenant.agent_transfer_phone || "",
        email: tenant.agent_alert_email || "",
      };

    const assigneeName = matchedMember.name;
    const assigneeEmail =
      matchedMember.email || tenant.agent_alert_email || null;
    const assigneePhone = formatE164(
      matchedMember.phone ||
        tenant.agent_alert_phone ||
        tenant.agent_transfer_phone
    );
    const nowIso = new Date().toISOString();

    // 1. Upsert Lead / Contact Activity
    let leadId: string | null = null;
    const digits10 = callerPhone.replace(/\D/g, "").slice(-10);
    if (digits10) {
      const { data: existing } = await supabase
        .from("leads")
        .select("id, notes")
        .eq("tenant_id", tenant.id)
        .or(`phone.eq.${callerPhone},phone.ilike.%${digits10}`)
        .limit(1)
        .maybeSingle();

      const stamp = new Date().toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
      const noteLine = `[${stamp} • Mainline Triage → ${assigneeName}] (${callerCategory}) ${reasonSummary}`;

      if (existing?.id) {
        leadId = existing.id;
        await supabase
          .from("leads")
          .update({
            last_contacted_at: nowIso,
            last_activity_label: `Mainline Call (${assigneeName})`,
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
              full_name: callerName,
              phone: callerPhone,
              location: propertyAddress || null,
              status: "Contacted",
              lead_role: role,
              tag: `Mainline • ${role}`,
              source: "Mainline AI Receptionist",
              added_via: propertyAddress
                ? `${propertyAddress} • Mainline Call`
                : "Mainline AI Receptionist",
              last_activity_label: `Callback Queued (${assigneeName})`,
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

    // 2. Create High-Priority Task for the Assigned Team Member
    await supabase.from("tasks").insert([
      {
        tenant_id: tenant.id,
        lead_id: leadId,
        title: `[${assigneeName} • ${urgency}] ${callerName} (${callerCategory} • ${callerPhone}) — ${reasonSummary.slice(
          0,
          110
        )}`,
        task_type: `Mainline → ${assigneeName}`,
        priority: "High",
        due_date: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        assigned_to_email: assigneeEmail,
        created_by_email: "mainline-triage@operreach.com",
        completed: false,
      },
    ]);

    // 3. Instant SMS Alert to Assigned Team Member
    const fromPhone = formatE164(
      tenant.twilio_phone_number ||
        process.env.TWILIO_PHONE_NUMBER ||
        process.env.TWILIO_FROM_PHONE
    );

    if (assigneePhone && fromPhone) {
      await sendTwilioSms({
        to: assigneePhone,
        from: fromPhone,
        body: `[MAINLINE → ${assigneeName.toUpperCase()}] ${callerName} (${callerPhone} • ${callerCategory})${
          propertyAddress ? ` re: ${propertyAddress}` : ""
        }: ${reasonSummary.slice(0, 140)}`,
      });
    }

    return NextResponse.json({
      logged: true,
      assigned_to: assigneeName,
      message: `Callback logged and alerted directly to ${assigneeName}.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to log callback" },
      { status: 500 }
    );
  }
}