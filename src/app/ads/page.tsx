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
  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();
  tenantId = profile?.tenant_id || null;

  if (!tenantId && user.email) {
    const { data: byEmail } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || null;
  }

  const [{ data: tenant }, { data: listings }, { data: campaigns }, { data: transactions }] =
    tenantId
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
        ])
      : [{ data: null }, { data: [] }, { data: [] }, { data: [] }];

  return (
    <AdsStudioClient
      userEmail={user.email || ""}
      initialTenant={tenant || {}}
      initialListings={listings || []}
      initialCampaigns={campaigns || []}
      initialTransactions={transactions || []}
    />
  );
}