import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { resolveUserWorkspace } from "@/lib/resolveWorkspace";
import { ensureOperReachDripPackInstalled } from "@/lib/operreachDripPack";
import DashboardClient from "../DashboardClient";

const ADMIN_EMAILS = ["frankieguerridoworks@gmail.com", "frankieguerridworks@gmail.com"];

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const email = (user.email || "").trim().toLowerCase();
  const { adminDb, tenantId, userRole } = await resolveUserWorkspace({
    userId: user.id,
    userEmail: email,
    fallbackSupabase: supabase,
  });

  const [
    { data: tenant },
    { data: leads },
    { data: listings },
    { data: workflows },
    { data: partnerLenders },
    { data: wfEnrollments },
  ] = await Promise.all([
    adminDb
      .from("tenants")
      .select("id, theme_mode, brand_color, has_clearclose_ai, twilio_phone_number, mainline_phone_number")
      .eq("id", tenantId)
      .maybeSingle(),
    adminDb
      .from("leads")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
    adminDb
      .from("listings")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
    adminDb
      .from("workflows")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true }),
    adminDb
      .from("partner_lenders")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true }),
    adminDb
      .from("workflow_enrollments")
      .select("workflow_id")
      .eq("tenant_id", tenantId),
  ]);

  if (tenant) { await ensureOperReachDripPackInstalled({ supabase: adminDb, tenant }).catch(() => null); }
  const wfCountMap = new Map<string, number>();
  for (const row of wfEnrollments || []) {
    if (row?.workflow_id) {
      wfCountMap.set(row.workflow_id, (wfCountMap.get(row.workflow_id) || 0) + 1);
    }
  }
  const enrichedWorkflows = (workflows || []).map((wf: any) => {
    const enrolled = wfCountMap.get(wf.id) || 0;
    const bestCount = Math.max(Number(wf.triggers_count || 0), Number(wf.runs_count || 0), enrolled);
    return { ...wf, enrolled_count: enrolled, triggers_count: bestCount, runs_count: bestCount };
  });

  const isAdmin = ADMIN_EMAILS.includes(email);
  const hasOperDealSubscription = isAdmin || Boolean(tenant?.has_clearclose_ai);

  return (
    <DashboardClient
      userEmail={user.email || ""}
      userRole={userRole}
      tenantId={tenantId}
      themeMode={tenant?.theme_mode || "dark"}
      brandColor={tenant?.brand_color || "#22c55e"}
      leads={leads || []}
      listings={listings || []}
      workflows={enrichedWorkflows}
      partnerLenders={partnerLenders || []}
      hasOperDealSubscription={hasOperDealSubscription}
    />
  );
}