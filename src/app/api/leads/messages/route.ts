import { NextResponse } from "next/server";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(request.url);
    const leadId = url.searchParams.get("leadId");
    if (!leadId) {
      return NextResponse.json({ messages: [] });
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const [{ data: profile }, { data: lead }] = await Promise.all([
      admin.from("users").select("tenant_id").eq("id", user.id).maybeSingle(),
      admin
        .from("leads")
        .select("id, tenant_id, qualification_data")
        .eq("id", leadId)
        .maybeSingle(),
    ]);

    if (!lead || (profile?.tenant_id && lead.tenant_id !== profile.tenant_id)) {
      return NextResponse.json({ messages: [] });
    }

    const { data: rows } = await admin
      .from("lead_messages")
      .select("*")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: true });

    const messages = Array.isArray(rows) ? [...rows] : [];

    // Also surface any OperDeal congrats receipts if not already in lead_messages
    const receipts = Array.isArray(lead.qualification_data?.operdeal_sms_receipts)
      ? lead.qualification_data.operdeal_sms_receipts
      : [];
    for (const rc of receipts) {
      if (rc?.body && !messages.some((m: any) => String(m.body || "").includes(rc.body))) {
        messages.push({
          id: rc.id || `rc-${rc.sentAt}`,
          lead_id: leadId,
          direction: "OUTBOUND",
          body: `[${rc.milestoneLabel || "Deal Milestone"}] ${rc.body}`,
          created_at: rc.sentAt || new Date().toISOString(),
        });
      }
    }

    messages.sort(
      (a: any, b: any) =>
        new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    );

    return NextResponse.json({ messages });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to load messages" }, { status: 500 });
  }
}