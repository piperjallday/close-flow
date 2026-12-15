import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import TasksClient from "./TasksClient";

const ADMIN_EMAILS = ["frankieguerridoworks@gmail.com", "frankieguerridworks@gmail.com"];

export default async function TasksPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const email = (user.email || "").trim().toLowerCase();

  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  const tenantId = profile?.tenant_id || "";

  const [{ data: tenant }, { data: tasks }, { data: leads }, { data: teamMembers }] =
    await Promise.all([
      supabase
        .from("tenants")
        .select("has_clearclose_ai")
        .eq("id", tenantId)
        .maybeSingle(),
      supabase
        .from("tasks")
        .select("*, leads(id, full_name, status, estimated_value)")
        .eq("tenant_id", tenantId)
        .order("due_date", { ascending: true, nullsFirst: false }),
      supabase
        .from("leads")
        .select("id, full_name, status, estimated_value, intent_score")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }),
      supabase
        .from("users")
        .select("id, email, role")
        .eq("tenant_id", tenantId)
        .order("email", { ascending: true }),
    ]);

  // Auto-close any open tasks whose linked lead is already in "Closed Deals"
  const rawTasks = tasks || [];
  const staleClosedIds = rawTasks
    .filter((t) => !t.completed && t.leads?.status === "Closed Deals")
    .map((t) => t.id);

  if (staleClosedIds.length > 0) {
    await supabase
      .from("tasks")
      .update({ completed: true })
      .in("id", staleClosedIds);
  }

  const normalizedTasks = rawTasks.map((t) =>
    staleClosedIds.includes(t.id) ? { ...t, completed: true } : t
  );

  const isAdmin = ADMIN_EMAILS.includes(email);
  const hasOperDeal = isAdmin || Boolean(tenant?.has_clearclose_ai);

  return (
    <TasksClient
      userEmail={user.email || ""}
      tenantId={tenantId}
      hasClearCloseAI={hasOperDeal}
      initialTasks={normalizedTasks}
      initialLeads={leads || []}
      teamMembers={teamMembers || []}
    />
  );
}