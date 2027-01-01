import { redirect } from "next/navigation";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "../../lib/supabase/server";
import { ensureOperReachDripPackInstalled } from "@/lib/operreachDripPack";
import WorkflowsClient from "./WorkflowsClient";

export const dynamic = "force-dynamic";

export default async function WorkflowsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const adminDb = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: profile } = await adminDb
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  let tenantId = profile?.tenant_id || "";
  if (!tenantId && user.email) {
    const { data: byEmail } = await adminDb
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || "";
  }

  const { data: tenant } = await adminDb
    .from("tenants")
    .select("*")
    .eq("id", tenantId)
    .maybeSingle();

  if (tenant) {
    await ensureOperReachDripPackInstalled({ supabase: adminDb, tenant }).catch(
      () => null
    );
  }

  const [{ data: workflows }, { data: logs }, { data: enrollments }] =
    await Promise.all([
      adminDb
        .from("workflows")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: true }),
      adminDb
        .from("workflow_logs")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(30),
      adminDb
        .from("workflow_enrollments")
        .select("workflow_id, status")
        .eq("tenant_id", tenantId),
    ]);

  const enrollCountByWf = new Map<string, number>();
  for (const e of enrollments || []) {
    if (e.status === "active" || e.status === "completed" || e.status === "booked_completed") {
      const k = String(e.workflow_id);
      enrollCountByWf.set(k, (enrollCountByWf.get(k) || 0) + 1);
    }
  }

  const enrichedWorkflows = (workflows || []).map((w: any) => ({
    ...w,
    enrolled_count: enrollCountByWf.get(String(w.id)) || 0,
  }));

  return (
    <WorkflowsClient
      userEmail={user.email || ""}
      tenantId={tenantId}
      initialWorkflows={enrichedWorkflows}
      initialLogs={logs || []}
    />
  );
}