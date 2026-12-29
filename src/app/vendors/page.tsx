import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import VendorsClient from "./VendorsClient";

export const dynamic = "force-dynamic";

export default async function VendorsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id, role")
    .eq("id", user.id)
    .maybeSingle();

  const tenantId = profile?.tenant_id || "";

  const [{ data: tenant }, { data: vendors }] = await Promise.all([
    supabase
      .from("tenants")
      .select("id, name, brokerage, agent_name, brand_color, mainline_phone_number, twilio_phone_number")
      .eq("id", tenantId)
      .maybeSingle(),
    supabase
      .from("vendors")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <VendorsClient
      userEmail={user.email || ""}
      tenantId={tenantId}
      tenant={tenant}
      initialVendors={vendors || []}
    />
  );
}