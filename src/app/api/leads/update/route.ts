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
      ai_paused,
    } = body;

    if (!leadId) {
      return NextResponse.json(
        { error: "Lead ID is required." },
        { status: 400 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    // Quick toggle path when ONLY pausing/resuming AI nurture on a single lead
    if (typeof ai_paused === "boolean" && full_name === undefined) {
      const { data: existing, error: fetchErr } = await supabase
        .from("leads")
        .select("notes, qualification_data, tenant_id")
        .eq("id", leadId)
        .single();

      if (fetchErr || !existing) {
        return NextResponse.json(
          { error: fetchErr?.message || "Lead not found." },
          { status: 404 }
        );
      }

      const nowIso = new Date().toISOString();
      const prevQual = existing.qualification_data || {};
      const nextQual = {
        ...prevQual,
        ai_paused,
        next_step: ai_paused
          ? {
              label: "AI Nurture Paused (Manual Mode)",
              channel: "Manual",
              scheduled_at: null,
              status: "paused",
            }
          : null,
      };

      const { data: updated, error: updateErr } = await supabase
        .from("leads")
        .update({
          outreach_track: ai_paused ? "paused" : "active",
          qualification_data: nextQual,
          last_activity_label: ai_paused
            ? "AI Nurture Paused Manually"
            : "AI Nurture Resumed",
          last_activity_at: nowIso,
        })
        .eq("id", leadId)
        .select()
        .single();

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 400 });
      }

      // Stop any active workflow enrollments when pausing AI
      if (ai_paused) {
        try {
          await supabase
            .from("workflow_enrollments")
            .update({ status: "paused_manually", updated_at: nowIso })
            .eq("lead_id", leadId)
            .eq("status", "active");
        } catch {
          // Ignore if workflow_enrollments table does not exist yet
        }
      }

      return NextResponse.json({ success: true, lead: updated });
    }

    if (!full_name?.trim()) {
      return NextResponse.json(
        { error: "Full Name is required." },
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
    const isBuyersAgent =
      String(lead_role || "").toLowerCase().includes("agent");

    const updatePayload: Record<string, any> = {
      full_name: full_name.trim(),
      email: email?.trim() || null,
      phone: formattedPhone,
      location: location?.trim() || null,
      estimated_value: Number(estimated_value) || 0,
      status: isBuyersAgent ? "Co-Broke / Agent" : status || "New Leads",
      tag: tag?.trim() || (isBuyersAgent ? "Buyer's Agent" : "New"),
      notes: notes ?? null,
      assigned_agent_email: cleanAssignee,
      claimed_at: cleanAssignee ? new Date().toISOString() : null,
    };

    if (lead_role) {
      updatePayload.lead_role = String(lead_role).trim();
    }

    if (isBuyersAgent || ai_paused === true) {
      updatePayload.outreach_track = "paused";
    } else if (ai_paused === false) {
      updatePayload.outreach_track = "active";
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