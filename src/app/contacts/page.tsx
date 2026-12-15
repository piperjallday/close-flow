import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import ContactsClient from "./ContactsClient";

export default async function ContactsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  const tenantId = profile?.tenant_id || "";

  let query = supabase
    .from("leads")
    .select("*")
    .order("full_name", { ascending: true });

  if (tenantId) {
    query = query.eq("tenant_id", tenantId);
  }

  const { data: contacts } = await query;

  const hasGoogleIdentity =
    user.app_metadata?.provider === "google" ||
    Boolean(user.identities?.some((id) => id.provider === "google"));
  const isGmailConnected =
    hasGoogleIdentity && user.user_metadata?.gmail_disconnected !== true;

  return (
    <ContactsClient
      userEmail={user.email || ""}
      tenantId={tenantId}
      initialGmailConnected={isGmailConnected}
      initialContacts={contacts || []}
    />
  );
}