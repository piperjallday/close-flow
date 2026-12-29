import { NextResponse } from "next/server";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    let tenantId: string | null = null;
    const { data: profile } = await admin
      .from("users")
      .select("tenant_id")
      .eq("id", user.id)
      .maybeSingle();
    tenantId = profile?.tenant_id || null;

    if (!tenantId && user.email) {
      const { data: byEmail } = await admin
        .from("users")
        .select("tenant_id")
        .eq("email", user.email)
        .maybeSingle();
      tenantId = byEmail?.tenant_id || null;
    }

    if (!tenantId) {
      return NextResponse.json({ logs: [] });
    }

    const url = new URL(request.url);
    const limit = Math.min(500, Math.max(20, Number(url.searchParams.get("limit") || 350)));

    const [{ data: actLogs }, { data: leads }, callLogsRes] = await Promise.all([
      admin
        .from("activity_logs")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(limit),
      admin
        .from("leads")
        .select(
          "id, full_name, phone, email, status, tag, opted_out, sms_opted_out, opted_out_at, opt_out_reason, last_called_at, last_call_status, last_call_summary, qualification_data, updated_at, created_at"
        )
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(600),
      admin
        .from("call_logs")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(120)
        .then(
          (r) => r,
          () => ({ data: [] as any[] })
        ),
    ]);

    const leadMap = new Map((leads || []).map((l: any) => [l.id, l]));
    const leadIds = Array.from(leadMap.keys());

    let recentMessages: any[] = [];
    if (leadIds.length > 0) {
      // Query in chunks of 200 lead IDs so PostgREST URL stays compact
      const chunks: string[][] = [];
      for (let i = 0; i < Math.min(leadIds.length, 600); i += 200) {
        chunks.push(leadIds.slice(i, i + 200));
      }
      const msgResults = await Promise.all(
        chunks.map((ids) =>
          admin
            .from("lead_messages")
            .select("id, lead_id, direction, body, created_at")
            .in("lead_id", ids)
            .order("created_at", { ascending: false })
            .limit(180)
        )
      );
      for (const r of msgResults) {
        if (Array.isArray(r.data)) recentMessages.push(...r.data);
      }
    }

    const merged: any[] = [];
    const seenFingerprints = new Set<string>();

    const makeFp = (cat: string, leadKey: string, text: string, iso: string) => {
      const minuteBucket = iso ? Math.floor(new Date(iso).getTime() / 180000) : 0;
      const snippet = String(text || "").replace(/\s+/g, " ").trim().slice(0, 45).toLowerCase();
      return `${cat}|${leadKey}|${minuteBucket}|${snippet}`;
    };

    // 1. Primary activity_logs rows
    for (const row of actLogs || []) {
      const fp = makeFp(
        row.category,
        row.lead_id || row.lead_phone || row.lead_name || "",
        row.detail || row.title,
        row.created_at
      );
      seenFingerprints.add(fp);
      merged.push(row);
    }

    // 2. Historical & live lead_messages (SMS, Connected Gmail, OperDeal congrats)
    for (const m of recentMessages) {
      const l = leadMap.get(m.lead_id);
      const bodyStr = String(m.body || "");
      const inbound = String(m.direction || "").toUpperCase() === "INBOUND";
      const isEmail = /\[Connected Gmail Sent/i.test(bodyStr);
      const isDeal = /\[OperDeal /i.test(bodyStr);

      const category = isEmail
        ? "email_outbound"
        : isDeal
        ? "deal_congrats"
        : inbound
        ? "sms_inbound"
        : "sms_outbound";

      const fp = makeFp(category, m.lead_id || "", bodyStr, m.created_at);
      if (seenFingerprints.has(fp)) continue;
      seenFingerprints.add(fp);

      const leadName = l?.full_name || "Lead";
      merged.push({
        id: `msg-${m.id}`,
        tenant_id: tenantId,
        lead_id: m.lead_id,
        lead_name: leadName,
        lead_phone: isEmail ? l?.email || l?.phone || "" : l?.phone || "",
        category,
        title: isEmail
          ? `Connected Email Sent to ${leadName}`
          : isDeal
          ? `Deal Milestone SMS Sent to ${leadName}`
          : inbound
          ? `Inbound SMS Reply from ${leadName}`
          : `Outbound SMS to ${leadName}`,
        detail: bodyStr,
        status: inbound ? "received" : "sent",
        href: isDeal ? "/deals" : "/leads",
        created_at: m.created_at,
      });
    }

    // 3. OperDeal milestone receipts stored on leads.qualification_data
    for (const l of leads || []) {
      const receipts = Array.isArray(l?.qualification_data?.operdeal_sms_receipts)
        ? l.qualification_data.operdeal_sms_receipts
        : [];
      for (const rc of receipts) {
        const ts = rc.sentAt || l.updated_at || l.created_at;
        const fp = makeFp("deal_congrats", l.id, rc.body || "", ts);
        if (seenFingerprints.has(fp)) continue;
        seenFingerprints.add(fp);
        merged.push({
          id: `rc-${rc.id || ts}-${l.id}`,
          tenant_id: tenantId,
          lead_id: l.id,
          lead_name: rc.toName || l.full_name || "Client",
          lead_phone: rc.toPhone || l.phone || "",
          category: "deal_congrats",
          title: `${rc.milestoneLabel || "Deal Milestone"} SMS Sent to ${rc.toName || l.full_name || "Client"}`,
          detail: `${rc.propertyAddress ? `${rc.propertyAddress}: ` : ""}${rc.body || ""}`,
          status: "sent",
          href: "/deals",
          created_at: ts,
        });
      }

      // Surface DNC / Opt-Outs from lead records
      if (
        l.status === "Archived / DNC" ||
        l.opted_out ||
        l.sms_opted_out ||
        l?.qualification_data?.dnc
      ) {
        const dncTs =
          l.opted_out_at ||
          l?.qualification_data?.dnc_at ||
          l.updated_at ||
          l.created_at;
        const reason =
          l.opt_out_reason ||
          l?.qualification_data?.dnc_reason ||
          "Moved to Archived / Do Not Call";
        const fp = makeFp("dnc_optout", l.id, reason, dncTs);
        if (!seenFingerprints.has(fp)) {
          seenFingerprints.add(fp);
          merged.push({
            id: `dnc-${l.id}`,
            tenant_id: tenantId,
            lead_id: l.id,
            lead_name: l.full_name || "Lead",
            lead_phone: l.phone || "",
            category: "dnc_optout",
            title: `Archived / DNC: ${l.full_name || l.phone || "Lead"}`,
            detail: reason,
            status: "archived",
            href: "/leads",
            created_at: dncTs,
          });
        }
      }
    }

    // 4. Historical AI Voice Calls from call_logs or lead call summaries
    for (const cl of callLogsRes?.data || []) {
      const l = cl.lead_id ? leadMap.get(cl.lead_id) : null;
      const summary = cl.summary || cl.transcript || cl.outcome || "AI Voice Call";
      const fp = makeFp("ai_call", cl.lead_id || cl.phone_dialed || "", summary, cl.created_at);
      if (seenFingerprints.has(fp)) continue;
      seenFingerprints.add(fp);
      merged.push({
        id: `call-${cl.id}`,
        tenant_id: tenantId,
        lead_id: cl.lead_id || null,
        lead_name: cl.lead_name || l?.full_name || "Lead",
        lead_phone: cl.phone_dialed || l?.phone || "",
        category: "ai_call",
        title: `AI Voice Call (${cl.outcome || cl.status || "Completed"}): ${
          cl.lead_name || l?.full_name || cl.phone_dialed || "Lead"
        }`,
        detail: summary,
        status: cl.status || "completed",
        href: "/call-center",
        created_at: cl.created_at,
      });
    }

    merged.sort(
      (a, b) =>
        new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );

    return NextResponse.json({ logs: merged.slice(0, limit) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to load logs" }, { status: 500 });
  }
}