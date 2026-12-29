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
    const limit = Math.min(500, Math.max(10, Number(url.searchParams.get("limit") || 250)));

    const { data: logs } = await admin
      .from("activity_logs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(limit);

    // Backfill recent lead_messages + call_logs on the fly if activity_logs is brand-new
    if (!logs || logs.length === 0) {
      const { data: leads } = await admin
        .from("leads")
        .select("id, full_name, phone, last_activity_label, last_contacted_at, created_at")
        .eq("tenant_id", tenantId)
        .order("last_contacted_at", { ascending: false })
        .limit(40);

      const leadMap = new Map((leads || []).map((l: any) => [l.id, l]));
      const leadIds = Array.from(leadMap.keys());
      let msgLogs: any[] = [];
      if (leadIds.length > 0) {
        const { data: msgs } = await admin
          .from("lead_messages")
          .select("id, lead_id, direction, body, created_at")
          .in("lead_id", leadIds)
          .order("created_at", { ascending: false })
          .limit(80);

        msgLogs = (msgs || []).map((m: any) => {
          const l = leadMap.get(m.lead_id);
          const inbound = String(m.direction || "").toUpperCase() === "INBOUND";
          return {
            id: `msg-${m.id}`,
            tenant_id: tenantId,
            lead_id: m.lead_id,
            lead_name: l?.full_name || "Lead",
            lead_phone: l?.phone || "",
            category: inbound ? "sms_inbound" : "sms_outbound",
            title: `${inbound ? "Inbound SMS from" : "SMS Sent to"} ${l?.full_name || "Lead"}`,
            detail: m.body,
            status: inbound ? "received" : "sent",
            href: "/leads",
            created_at: m.created_at,
          };
        });
      }
      return NextResponse.json({ logs: msgLogs });
    }

    return NextResponse.json({ logs });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to load logs" }, { status: 500 });
  }
}