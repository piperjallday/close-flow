import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import SettingsClient from "./SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  let tenantId = "";
  let currentUserRole = "admin";

  const { data: profileById } = await supabase
    .from("users")
    .select("tenant_id, role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileById?.tenant_id) {
    tenantId = profileById.tenant_id;
    currentUserRole = profileById.role || "admin";
  } else if (user.email) {
    const { data: profileByEmail } = await supabase
      .from("users")
      .select("tenant_id, role")
      .eq("email", user.email)
      .maybeSingle();
    if (profileByEmail?.tenant_id) {
      tenantId = profileByEmail.tenant_id;
      currentUserRole = profileByEmail.role || "admin";
    }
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

  const [
    { data: tenant },
    { data: members },
    { data: invites },
    { data: lenders },
  ] = await Promise.all([
    supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle(),
    supabase
      .from("users")
      .select("id, email, role")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true }),
    supabase
      .from("tenant_invites")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
    supabase
      .from("partner_lenders")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true }),
  ]);

  return (
    <SettingsClient
      currentUserId={user.id}
      userEmail={user.email || ""}
      currentUserRole={currentUserRole}
      tenantId={tenantId}
      initialWorkspaceName={tenant?.name || "OperReach Workspace"}
      initialAgentName={tenant?.agent_name || ""}
      initialAgentSlogan={String((tenant?.mainline_config as any)?.agent_slogan || "")}
      initialLicensedStates={(
        ((tenant?.mainline_config as any)?.licensed_states || []) as string[]
      ).join(", ")}
      initialBrokerageLogoUrl={tenant?.brokerage_logo_url || ""}
      initialOperDealBundle={Boolean(tenant?.has_clearclose_ai)}
      initialPlanTier={tenant?.plan_tier || "agent"}
      initialSubscriptionStatus={tenant?.subscription_status || "trialing"}
      initialTrialEndsAt={tenant?.trial_ends_at || null}
      isUnlimited={Boolean(tenant?.is_unlimited)}
      initialThemeMode={tenant?.theme_mode || "dark"}
      initialBrandColor={tenant?.brand_color || "#22c55e"}
      initialOpeningScript={
        tenant?.ai_opening_script ||
        "Hi {{first_name}}, thanks for reaching out about {{source_label}}! Are you looking to buy, sell, or invest in the next 90 days?"
      }
      initialFacebookUrl={tenant?.social_facebook_url || ""}
      initialXUrl={tenant?.social_x_url || ""}
      initialInstagramUrl={tenant?.social_instagram_url || ""}
      initialYoutubeUrl={tenant?.social_youtube_url || ""}
      initialLinkedinUrl={tenant?.social_linkedin_url || ""}
      initialTiktokUrl={tenant?.social_tiktok_url || ""}
      initialMetaPageId={tenant?.meta_page_id || ""}
      initialMetaAccessToken={tenant?.meta_access_token || ""}
      initialLinkedinAccessToken={tenant?.linkedin_access_token || ""}
      initialTiktokAccessToken={tenant?.tiktok_access_token || ""}
      initialSocialWebhookUrl={tenant?.social_webhook_url || ""}
      initialMembers={members || []}
      initialInvites={invites || []}
      initialLenders={lenders || []}
    />
  );
}