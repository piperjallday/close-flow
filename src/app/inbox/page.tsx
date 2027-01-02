import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolveUserWorkspace } from "@/lib/resolveWorkspace";
import InboxClient from "./InboxClient";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const email = (user.email || "").trim().toLowerCase();
  const { adminDb, tenantId } = await resolveUserWorkspace({
    userId: user.id,
    userEmail: email,
    fallbackSupabase: supabase,
  });

  const { data: leads } = await adminDb
    .from("leads")
    .select("id, full_name, phone, email, status, lead_role, location, estimated_value, tag, sms_opted_out, opted_out, last_activity_label")
    .eq("tenant_id", tenantId);

  const leadMap = new Map((leads || []).map((l: any) => [l.id, l]));
  const leadIds = (leads || []).map((l: any) => l.id);

  let messages: any[] = [];
  if (leadIds.length > 0) {
    const { data: msgRows } = await adminDb
      .from("lead_messages")
      .select("id, lead_id, direction, body, created_at")
      .in("lead_id", leadIds)
      .order("created_at", { ascending: false })
      .limit(1000);
    messages = (msgRows || []).filter((m: any) => !String(m.body || "").startsWith("[Email Sent"));
  }

  // Group into conversations sorted by newest message first
  const threadMap = new Map<string, any>();
  for (const m of messages) {
    const lead = leadMap.get(m.lead_id);
    if (!lead) continue;
    if (!threadMap.has(m.lead_id)) {
      threadMap.set(m.lead_id, {
        leadId: m.lead_id,
        fullName: lead.full_name || lead.phone || "Unknown Lead",
        phone: lead.phone || "",
        email: lead.email || "",
        status: lead.status || "",
        leadRole: lead.lead_role || "Unclassified",
        location: lead.location || "",
        tag: lead.tag || "",
        optedOut: Boolean(lead.sms_opted_out || lead.opted_out),
        lastMessage: m.body || "",
        lastDirection: m.direction || "OUTBOUND",
        lastAt: m.created_at,
        hasInbound: m.direction === "INBOUND",
        messages: [m],
      });
    } else {
      const t = threadMap.get(m.lead_id);
      if (m.direction === "INBOUND") t.hasInbound = true;
      t.messages.push(m);
    }
  }

  const threads = Array.from(threadMap.values()).map((t) => ({
    ...t,
    messages: [...t.messages].reverse(),
  }));

  return <InboxClient userEmail={user.email || ""} initialThreads={threads} />;
}