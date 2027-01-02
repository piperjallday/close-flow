import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { leadId } = await request.json();
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required" }, { status: 400 });
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: profile } = await admin
      .from("users")
      .select("tenant_id")
      .eq("id", user.id)
      .maybeSingle();

    const tenantId = profile?.tenant_id;
    if (!tenantId) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    const { data: lead } = await admin
      .from("leads")
      .select("id, tenant_id")
      .eq("id", leadId)
      .maybeSingle();

    if (!lead) {
      return NextResponse.json({ ok: true, alreadyDeleted: true });
    }
    if (lead.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Clear child rows that might block deletion via foreign-key constraints
    const childTables = [
      "lead_messages",
      "tasks",
      "workflow_enrollments",
      "activity_logs",
    ];
    for (const tbl of childTables) {
      await admin.from(tbl).delete().eq("lead_id", leadId);
    }

    const { error: delErr } = await admin
      .from("leads")
      .delete()
      .eq("id", leadId)
      .eq("tenant_id", tenantId);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, deletedId: leadId });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete lead" },
      { status: 500 }
    );
  }
}