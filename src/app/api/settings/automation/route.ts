import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: tenant } = await supabase
    .from("tenants")
    .select("id, booking_url, touring_agreement_url, agent_alert_phone, agent_alert_email")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ settings: tenant || {} });
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, booking_url, touring_agreement_url, agent_alert_phone, agent_alert_email } =
    await request.json();

  let targetId = id;
  if (!targetId) {
    const { data: firstTenant } = await supabase
      .from("tenants")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    targetId = firstTenant?.id;
  }

  if (!targetId) {
    return NextResponse.json({ error: "No workspace tenant found." }, { status: 404 });
  }

  const { error } = await supabase
    .from("tenants")
    .update({
      booking_url: booking_url?.trim() || null,
      touring_agreement_url: touring_agreement_url?.trim() || null,
      agent_alert_phone: agent_alert_phone?.trim() || null,
      agent_alert_email: agent_alert_email?.trim() || null,
    })
    .eq("id", targetId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}