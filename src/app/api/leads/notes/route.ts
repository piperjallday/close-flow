import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { leadId, note } = await request.json();
    if (!leadId || !note?.trim()) {
      return NextResponse.json(
        { error: "Lead ID and note text are required." },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await supabase
      .from("leads")
      .select("notes, tenant_id")
      .eq("id", leadId)
      .single();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 404 });
    }

    let timeZone = "America/New_York";
    if (existing?.tenant_id) {
      const { data: tenant } = await supabase
        .from("tenants")
        .select("timezone")
        .eq("id", existing.tenant_id)
        .maybeSingle();
      if (tenant?.timezone) timeZone = tenant.timezone;
    }

    const now = new Date();
    const stamp = now.toLocaleString("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    const newEntry = `[${stamp}] ${note.trim()}`;
    const updatedNotes = existing?.notes
      ? `${newEntry}\n${existing.notes}`
      : newEntry;

    const { error: updateErr } = await supabase
      .from("leads")
      .update({
        notes: updatedNotes,
        last_contacted_at: now.toISOString(),
      })
      .eq("id", leadId);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      notes: updatedNotes,
      last_contacted_at: now.toISOString(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save note";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}