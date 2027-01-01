import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const messageStatus = String(
      formData.get("MessageStatus") || formData.get("SmsStatus") || ""
    )
      .trim()
      .toLowerCase();
    const errorCode = String(formData.get("ErrorCode") || "").trim();
    const rawTo = String(formData.get("To") || "").trim();
    const toE164 = formatE164(rawTo);

    if (
      !toE164 ||
      !["undelivered", "failed"].includes(messageStatus)
    ) {
      return NextResponse.json({ received: true });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const digits10 = toE164.replace(/\D/g, "").slice(-10);
    const { data: matchedLeads } = await supabase
      .from("leads")
      .select("id, notes, qualification_data")
      .or(`phone.eq.${toE164},phone.ilike.%${digits10}`)
      .neq("status", "Archived / DNC");

    if (!matchedLeads || matchedLeads.length === 0) {
      return NextResponse.json({ received: true, matched: 0 });
    }

    const nowIso = new Date().toISOString();
    const stamp = new Date().toLocaleString("en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    const isCarrierOptOut = errorCode === "21610";
    const reasonLabel = isCarrierOptOut
      ? "Opted Out via SMS (Carrier STOP 21610)"
      : `Undeliverable SMS / Bad Number${
          errorCode ? ` (Twilio Error ${errorCode})` : ""
        }`;
    const tagLabel = isCarrierOptOut ? "Do Not Call" : "Undeliverable / Bad #";
    const noteLine = `[${stamp} • ARCHIVED / DNC] ${reasonLabel} — removed from active nurture & drips.`;

    await Promise.all(
      matchedLeads.map(async (lead) => {
        await supabase
          .from("workflow_enrollments")
          .update({ status: "stopped", updated_at: nowIso })
          .eq("lead_id", lead.id)
          .eq("status", "active");

        const updatePayload: Record<string, any> = {
          status: "Archived / DNC",
          tag: tagLabel,
          sms_opted_out: true,
          opted_out: true,
          opted_out_at: nowIso,
          opt_out_channel: "SMS Delivery Check",
          opt_out_reason: reasonLabel,
          outreach_track: "paused",
          qualification_score: 0,
          intent_score: 0,
          last_activity_label: `Archived / DNC: ${tagLabel}`,
          last_activity_at: nowIso,
          qualification_data: {
            ...(lead.qualification_data || {}),
            dnc: true,
            dnc_reason: reasonLabel,
            dnc_at: nowIso,
            ai_paused: true,
            routing_lane: "ARCHIVED_DNC",
            revival_queue: {
              sms_status: "stopped",
              email_status: "stopped",
            },
            next_step: {
              label: `Archived / DNC (${tagLabel})`,
              channel: "None",
              scheduled_at: null,
              status: "stopped",
            },
          },
          notes: [noteLine, lead.notes || ""].filter(Boolean).join("\n"),
        };

        const { error } = await supabase
          .from("leads")
          .update(updatePayload)
          .eq("id", lead.id);

        if (error) {
          await supabase
            .from("leads")
            .update({
              status: "Archived / DNC",
              tag: tagLabel,
              sms_opted_out: true,
              qualification_data: updatePayload.qualification_data,
              notes: updatePayload.notes,
            })
            .eq("id", lead.id);
        }
      })
    );

    return NextResponse.json({
      received: true,
      archivedCount: matchedLeads.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Twilio status webhook error" },
      { status: 500 }
    );
  }
}