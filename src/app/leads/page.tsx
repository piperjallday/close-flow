import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { resolveUserWorkspace } from "@/lib/resolveWorkspace";
import LeadsClient from "./LeadsClient";

export const dynamic = "force-dynamic";

const ADMIN_EMAILS = ["frankieguerridoworks@gmail.com", "frankieguerridworks@gmail.com"];

export default async function LeadsPage() {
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

  const [{ data: leads }, { data: member }, { data: tenant }] = await Promise.all([
    adminDb
      .from("leads")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
    adminDb.from("team_members").select("plan").ilike("email", email).maybeSingle(),
    adminDb.from("tenants").select("has_clearclose_ai").eq("id", tenantId).maybeSingle(),
  ]);

  const isAdmin = ADMIN_EMAILS.includes(email);
  const hasOperDealSubscription =
    isAdmin ||
    Boolean(tenant?.has_clearclose_ai) ||
    (Boolean(member?.plan) && member?.plan !== "Free Tier");

  return (
    <LeadsClient
      userEmail={user.email || ""}
      initialLeads={leads || []}
      hasOperDealSubscription={hasOperDealSubscription}
    />
  );
}