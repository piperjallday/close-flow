import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { resolveUserWorkspace } from "@/lib/resolveWorkspace";
import ListingsClient from "./ListingsClient";

export default async function ListingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { adminDb, tenantId } = await resolveUserWorkspace({
    userId: user.id,
    userEmail: user.email || "",
    fallbackSupabase: supabase,
  });

  const { data: listings } = await adminDb
    .from("listings")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false });

  return <ListingsClient userEmail={user.email || ""} initialListings={listings || []} />;
}