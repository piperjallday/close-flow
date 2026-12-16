import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import CallCenterClient from "./CallCenterClient";

export const dynamic = "force-dynamic";

export default async function CallCenterPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  let tenantId = "";

  const { data: profileById } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  tenantId = profileById?.tenant_id || "";

  if (!tenantId && user.email) {
    const { data: profileByEmail } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = profileByEmail?.tenant_id || "";
  }

  if (!tenantId) {
    const { data: fallbackTenant } = await supabase
      .from("tenants")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    tenantId = fallbackTenant?.id || "";
  }

  const [tenantRes, leadsRes, sessionsRes, logsRes] = await Promise.all([
    tenantId
      ? supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle()
      : Promise.resolve({ data: null }),
    tenantId
      ? supabase
          .from("leads")
          .select("*")
          .eq("tenant_id", tenantId)
          .neq("status", "Closed Deals")
          .order("created_at", { ascending: false })
          .limit(200)
      : supabase
          .from("leads")
          .select("*")
          .neq("status", "Closed Deals")
          .order("created_at", { ascending: false })
          .limit(200),
    tenantId
      ? supabase
          .from("call_sessions")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] }),
    tenantId
      ? supabase
          .from("call_logs")
          .select("*, leads(id, full_name, phone, status, qualification_score)")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <CallCenterClient
      userEmail={user.email || ""}
      tenantId={tenantId}
      initialTenant={tenantRes.data || {}}
      initialLeads={leadsRes.data || []}
      initialSessions={sessionsRes.data || []}
      initialCallLogs={logsRes.data || []}
    />
  );
}