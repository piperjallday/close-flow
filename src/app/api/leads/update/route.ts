import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const {
      leadId,
      full_name,
      email,
      phone,
      location,
      estimated_value,
      lead_role,
      status,
      tag,
      notes,
      assigned_agent_email,
    } = body;

    if (!leadId || !full_name?.trim()) {
      return NextResponse.json(
        { error: "Lead ID and Full Name are required." },
        { status: 400 }
      );
    }

    const rawPhone = String(phone || "").trim();
    const formattedPhone = rawPhone ? formatE164(rawPhone) : null;
    if (rawPhone && !formattedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit phone number." },
        { status: 400 }
      );
    }

    const cleanAssignee = assigned_agent_email?.trim() || null;

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const updatePayload: Record<string, any> = {
      full_name: full_name.trim(),
      email: email?.trim() || null,
      phone: formattedPhone,
      location: location?.trim() || null,
      estimated_value: Number(estimated_value) || 0,
      status: status || "New Leads",
      tag: tag?.trim() || "New",
      notes: notes ?? null,
      assigned_agent_email: cleanAssignee,
      claimed_at: cleanAssignee ? new Date().toISOString() : null,
    };

    if (lead_role) {
      updatePayload.lead_role = String(lead_role).trim();
    }

    const { data, error } = await supabase
      .from("leads")
      .update(updatePayload)
      .eq("id", leadId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, lead: data });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update lead";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}