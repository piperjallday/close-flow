import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import LeadsClient from "./LeadsClient";

const ADMIN_EMAILS = ["frankieguerridoworks@gmail.com", "frankieguerridworks@gmail.com"];

export default async function LeadsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const email = (user.email || "").trim().toLowerCase();

  const [{ data: leads }, { data: member }] = await Promise.all([
    supabase.from("leads").select("*").order("created_at", { ascending: false }),
    supabase.from("team_members").select("plan").ilike("email", email).maybeSingle(),
  ]);

  const isAdmin = ADMIN_EMAILS.includes(email);
  const hasOperDealSubscription =
    isAdmin || (Boolean(member?.plan) && member?.plan !== "Free Tier");

  return (
    <LeadsClient
      userEmail={user.email || ""}
      initialLeads={leads || []}
      hasOperDealSubscription={hasOperDealSubscription}
    />
  );
}