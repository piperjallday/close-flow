import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import LogsClient from "./LogsClient";

export const dynamic = "force-dynamic";

export default async function LogsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return <LogsClient userEmail={user.email || ""} />;
}