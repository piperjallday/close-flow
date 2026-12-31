import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { resolveUserWorkspace } from "@/lib/resolveWorkspace";
import ReportsClient from "./ReportsClient";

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

  const [{ data: leads }, { data: listings }, { data: tasks }] =
    await Promise.all([
      adminDb.from("leads").select("*").eq("tenant_id", tenantId),
      adminDb.from("listings").select("*").eq("tenant_id", tenantId),
      adminDb.from("tasks").select("*").eq("tenant_id", tenantId),
    ]);

  return (
    <ReportsClient
      userEmail={user.email || ""}
      leads={leads || []}
      listings={listings || []}
      tasks={tasks || []}
    />
  );
}