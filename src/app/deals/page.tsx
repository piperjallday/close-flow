import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { checkDualAppSubscriptionEntitlement } from "@/lib/operdealSync";
import DealsClient from "./DealsClient";

export const dynamic = "force-dynamic";

export default async function DealsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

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

  const [
    { data: tenant },
    { data: leadDeals },
    { data: listings },
    { data: teamUsers },
  ] = await Promise.all([
    tenantId
      ? supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle()
      : Promise.resolve({ data: null }),
    tenantId
      ? supabase
          .from("leads")
          .select("*")
          .eq("tenant_id", tenantId)
          .in("status", ["Active Offers", "Fav Offers", "Closed Deals"])
          .order("created_at", { ascending: false })
      : supabase
          .from("leads")
          .select("*")
          .in("status", ["Active Offers", "Fav Offers", "Closed Deals"])
          .order("created_at", { ascending: false }),
    tenantId
      ? supabase
          .from("listings")
          .select(
            "id, address, price, status, mls_number, beds, baths, sqft, is_borrowed"
          )
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    tenantId
      ? supabase.from("users").select("email").eq("tenant_id", tenantId)
      : Promise.resolve({ data: [] }),
  ]);

  const teamEmails = Array.from(
    new Set(
      [
        user.email || "",
        ...(teamUsers || []).map((u: any) => String(u?.email || "").trim()),
      ].filter(Boolean)
    )
  );

  const entitlement = checkDualAppSubscriptionEntitlement({
    tenant,
    workspaceEmails: teamEmails,
  });

  const initialAutoCongratsSms =
    tenant?.mainline_config?.operdeal_auto_congrats_sms !== false;

  const normalizedDeals = (leadDeals || []).map((d) => ({
    ...d,
    status: d.status === "Fav Offers" ? "Active Offers" : d.status,
  }));

  return (
    <DealsClient
      userEmail={user.email || ""}
      tenantId={tenantId}
      themeMode={tenant?.theme_mode || "dark"}
      brandColor={tenant?.brand_color || "#16a34a"}
      hasOperDealSubscription={entitlement.allowed}
      isFounderUnlimited={entitlement.isFounderUnlimited}
      initialAutoCongratsSms={initialAutoCongratsSms}
      initialDeals={normalizedDeals}
      listings={listings || []}
      teamEmails={teamEmails}
    />
  );
}