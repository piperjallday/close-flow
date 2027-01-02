import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";
import { recordActivityLog } from "@/lib/activityLogger";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { leadId, eventType, note } = await request.json();
    if (!leadId) return NextResponse.json({ ok: false }, { status: 400 });

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: lead } = await admin
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .maybeSingle();
    if (!lead) return NextResponse.json({ ok: false }, { status: 404 });

    const { data: tenant } = await admin
      .from("tenants")
      .select("*")
      .eq("id", lead.tenant_id)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const qd = { ...(lead.qualification_data || {}) };
    const wl = { ...(qd.win_listing || {}) };

    if (!wl.propertyAddress) return NextResponse.json({ ok: true });

    let shouldAlertAgent = false;
    let alertSummary = "";

    if (eventType === "page_open") {
      const lastOpenMs = wl.lastOpenedAt ? new Date(wl.lastOpenedAt).getTime() : 0;
      // Throttle distinct opens to once per 15 minutes
      if (!lastOpenMs || nowMs - lastOpenMs >= 15 * 60 * 1000) {
        wl.openCount = Number(wl.openCount || 0) + 1;
        wl.lastOpenedAt = nowIso;
        const lastAlertMs = wl.lastOpenAlertAt ? new Date(wl.lastOpenAlertAt).getTime() : 0;
        if (!lastAlertMs || nowMs - lastAlertMs >= 4 * 3600 * 1000) {
          shouldAlertAgent = true;
          wl.lastOpenAlertAt = nowIso;
          alertSummary = `opened their Marketing Launch Preview for ${wl.streetShort} (view #${wl.openCount})`;
        }
      }
    } else if (eventType === "net_sheet_request" || eventType === "ready_to_list") {
      const label =
        eventType === "ready_to_list"
          ? "Clicked 'Ready to Move Forward!'"
          : `Requested Net-Sheet / Pricing Tweak${note ? `: "${String(note).slice(0, 120)}"` : ""}`;
      wl.interactions = [
        { type: eventType, note: note ? String(note).slice(0, 240) : "", at: nowIso },
        ...(Array.isArray(wl.interactions) ? wl.interactions : []),
      ].slice(0, 20);
      shouldAlertAgent = true;
      alertSummary = label;

      await admin.from("lead_messages").insert([
        {
          lead_id: lead.id,
          direction: "INBOUND",
          body: `[Win the Listing Preview] ${label}`,
        },
      ]);
    }

    qd.win_listing = wl;
    await admin
      .from("leads")
      .update({
        qualification_data: qd,
        last_activity_label:
          eventType === "ready_to_list"
            ? `Seller Ready to List: ${wl.streetShort}`
            : `Opened Marketing Preview (${wl.openCount || 1}x)`,
        last_activity_at: nowIso,
      })
      .eq("id", lead.id);

    if (shouldAlertAgent && alertSummary) {
      await recordActivityLog({
        tenantId: lead.tenant_id,
        leadId: lead.id,
        leadName: lead.full_name || "Seller",
        category: "sms_outbound",
        title: `Win the Listing Alert: ${lead.full_name || "Seller"}`,
        detail: alertSummary,
        href: "/leads",
      }).catch(() => null);

      const agentPhone = formatE164(tenant?.agent_alert_phone || tenant?.agent_transfer_phone);
      const fromPhone = formatE164(
        tenant?.twilio_phone_number || tenant?.mainline_phone_number || process.env.TWILIO_PHONE_NUMBER
      );
      if (agentPhone && fromPhone) {
        await sendTwilioSms({
          to: agentPhone,
          from: fromPhone,
          body: `[Win the Listing] ${lead.full_name || "Your seller"} just ${alertSummary}!`,
        }).catch(() => null);
      }
    }

    return NextResponse.json({ ok: true, openCount: wl.openCount || 1 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}