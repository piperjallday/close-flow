import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdsStudioClient from "./AdsStudioClient";

export const dynamic = "force-dynamic";

export default async function AdsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  let tenantId: string | null = null;
  let userRole: string = "";

  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id, role")
    .eq("id", user.id)
    .maybeSingle();

  tenantId = profile?.tenant_id || null;
  userRole = String(profile?.role || "").toLowerCase();

  if (!tenantId && user.email) {
    const { data: byEmail } = await supabase
      .from("users")
      .select("tenant_id, role")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || null;
    if (!userRole) userRole = String(byEmail?.role || "").toLowerCase();
  }

  const [
    { data: tenant },
    { data: listings },
    { data: campaigns },
    { data: transactions },
    { data: earliestUser },
  ] = tenantId
    ? await Promise.all([
        supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle(),
        supabase
          .from("listings")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("ad_campaigns")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("ad_bank_transactions")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("users")
          .select("id")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ])
    : [
        { data: null },
        { data: [] },
        { data: [] },
        { data: [] },
        { data: null },
      ];

  const isRestrictedRole = [
    "agent",
    "member",
    "assistant",
    "associate",
    "concierge",
    "staff",
  ].includes(userRole);

  const isOriginalOwner =
    Boolean(earliestUser?.id && earliestUser.id === user.id) ||
    Boolean(tenant?.owner_id && tenant.owner_id === user.id) ||
    userRole === "owner" ||
    userRole === "admin";

  const isWorkspaceAdmin = isOriginalOwner || !isRestrictedRole;

  return (
    <AdsStudioClient
      userEmail={user.email || ""}
      isWorkspaceAdmin={isWorkspaceAdmin}
      initialTenant={tenant || {}}
      initialListings={listings || []}
      initialCampaigns={campaigns || []}
      initialTransactions={transactions || []}
    />
  );
}