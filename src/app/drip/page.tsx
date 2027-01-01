import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { resolveUserWorkspace } from "@/lib/resolveWorkspace";
import DripClient from "./DripClient";

export const dynamic = "force-dynamic";

export default async function ZipDripPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { adminDb, tenantId } = await resolveUserWorkspace({
    userId: user.id,
    userEmail: user.email || "",
    fallbackSupabase: supabase,
  });

  const { data: leads } = await adminDb
    .from("leads")
    .select("*")
    .eq("tenant_id", tenantId)
    .neq("status", "Archived / DNC")
    .order("last_contacted_at", { ascending: false })
    .limit(400);

  return (
    <DripClient
      userEmail={user.email || ""}
      tenantId={tenantId}
      initialLeads={leads || []}
    />
  );
}