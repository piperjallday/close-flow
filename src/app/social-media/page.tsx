import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SocialMediaClient from "./SocialMediaClient";

export const dynamic = "force-dynamic";

export default async function SocialMediaPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  let tenantId = profile?.tenant_id || null;
  if (!tenantId && user.email) {
    const { data: byEmail } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || null;
  }

  const tenantQuery = supabase.from("tenants").select("*");
  const { data: tenant } = tenantId
    ? await tenantQuery.eq("id", tenantId).maybeSingle()
    : await tenantQuery
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

  const resolvedTenantId = tenant?.id || tenantId || "";

  const { data: listings } = resolvedTenantId
    ? await supabase
        .from("listings")
        .select("*")
        .eq("tenant_id", resolvedTenantId)
        .order("created_at", { ascending: false })
    : { data: [] };

  return (
    <SocialMediaClient
      userEmail={user.email || ""}
      tenantId={resolvedTenantId}
      initialTenant={tenant || {}}
      initialListings={listings || []}
    />
  );
}