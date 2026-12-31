import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { resolveUserWorkspace } from "@/lib/resolveWorkspace";
import ReportsClient from "./ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { adminDb, tenantId } = await resolveUserWorkspace({
    userId: user.id,
    userEmail: user.email || "",
    fallbackSupabase: supabase,
  });

  const [
    { data: leads },
    { data: listings },
    { data: tasks },
    { data: callLogs },
  ] = await Promise.all([
    adminDb
      .from("leads")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
    adminDb.from("listings").select("*").eq("tenant_id", tenantId),
    adminDb.from("tasks").select("*").eq("tenant_id", tenantId),
    adminDb
      .from("call_logs")
      .select("id, lead_id, status, outcome, duration_seconds, created_at")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  const safeLeads = leads || [];
  const leadIds = safeLeads.map((l: any) => l.id).filter(Boolean);
  const leadMessages: any[] = [];

  for (let i = 0; i < leadIds.length; i += 150) {
    const chunk = leadIds.slice(i, i + 150);
    const { data: msgRows } = await adminDb
      .from("lead_messages")
      .select("id, lead_id, direction, body, created_at")
      .in("lead_id", chunk)
      .order("created_at", { ascending: false })
      .limit(1000);
    if (msgRows) leadMessages.push(...msgRows);
  }

  return (
    <ReportsClient
      userEmail={user.email || ""}
      leads={safeLeads}
      listings={listings || []}
      tasks={tasks || []}
      callLogs={callLogs || []}
      leadMessages={leadMessages}
    />
  );
}