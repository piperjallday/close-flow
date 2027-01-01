import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";
import { canContactLeadNow } from "@/lib/complianceSchedule";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { leadId, eventType, address, price, confirmZips } = await request.json();
    if (!leadId) return NextResponse.json({ ok: false }, { status: 400 });

    const supabase = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: lead } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .maybeSingle();
    if (!lead) return NextResponse.json({ ok: false }, { status: 404 });

    const { data: tenant } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", lead.tenant_id)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const qd = (lead.qualification_data || {}) as Record<string, any>;
    const zd = (qd.zip_drip || {}) as Record<string, any>;

    const openCount =
      eventType === "page_open"
        ? Number(qd.photos_open_count || 0) + 1
        : Number(qd.photos_open_count || 1);

    const viewedAddresses: string[] = Array.isArray(zd.viewedAddresses)
      ? [...zd.viewedAddresses]
      : [];
    if (address && !viewedAddresses.includes(address)) {
      viewedAddresses.unshift(address);
    }

    const updatedZd = {
      ...zd,
      ...(confirmZips ? { confirmed: true, confirmedAt: nowIso } : {}),
      openCount: Number(zd.openCount || 0) + (eventType === "page_open" ? 1 : 0),
      lastOpenedAt: nowIso,
      viewedAddresses: viewedAddresses.slice(0, 15),
    };

    const updatedQd: Record<string, any> = {
      ...qd,
      photos_link_opened: true,
      photos_open_count: openCount,
      photos_first_opened_at: qd.photos_first_opened_at || nowIso,
      photos_last_opened_at: nowIso,
      ...(address ? { photos_listing_address: address } : {}),
      zip_drip: updatedZd,
    };

    // Log open/click in lead_messages so Reports & Leads inbox show the exact engagement!
    if (eventType === "property_interest" && address) {
      await supabase.from("lead_messages").insert([
        {
          lead_id: lead.id,
          direction: "INBOUND",
          body: `[Link Opened] Viewed & clicked interest on ${address}${price ? ` ($${Number(price).toLocaleString()})` : ""}`,
        },
      ]);

      // Send immediate conversational AI check-in about that exact property during daytime hours (throttled once per 12h)
      const lastClickFollowup = zd.lastClickFollowupAt
        ? new Date(zd.lastClickFollowupAt).getTime()
        : 0;
      const hoursSince = (Date.now() - lastClickFollowup) / (3600 * 1000);
      const canText =
        !lead.sms_opted_out &&
        lead.status !== "Archived / DNC" &&
        hoursSince >= 12 &&
        canContactLeadNow(new Date(), tenant?.timezone || "America/New_York").allowed;

      if (canText && lead.phone && tenant) {
        const rawFirst = String(lead.full_name || "").trim().split(/\s+/)[0] || "there";
        const firstName = /^(sms|inbound|unnamed|lead)/i.test(rawFirst) ? "there" : rawFirst;
        const fromPhone =
          formatE164(
            tenant.twilio_phone_number ||
              tenant.mainline_phone_number ||
              process.env.TWILIO_PHONE_NUMBER
          ) || "";
        const toPhone = formatE164(lead.phone) || "";
        const shortStreet = address.split(",")[0] || address;

        if (fromPhone && toPhone) {
          const askBody = `Hi ${firstName}! Saw you were checking out the photos on ${shortStreet} — would you like me to pull the seller disclosures/condition details on that one, or keep sending similar homes in those zip codes?`;
          const sent = await sendTwilioSms({ to: toPhone, from: fromPhone, body: askBody });
          if (sent) {
            updatedQd.zip_drip.lastClickFollowupAt = nowIso;
            updatedQd.photos_followup_sent_at = nowIso;
            await supabase.from("lead_messages").insert([
              {
                lead_id: lead.id,
                direction: "OUTBOUND",
                body: `[Zip Drip Link-Click Follow-Up] ${askBody}`,
              },
            ]);
          }
        }
      }
    } else if (confirmZips) {
      await supabase.from("lead_messages").insert([
        {
          lead_id: lead.id,
          direction: "INBOUND",
          body: `[Link Opened] Confirmed target ZIP codes: ${(zd.zipCodes || []).join(", ")}`,
        },
      ]);
    }

    await supabase
      .from("leads")
      .update({
        qualification_data: updatedQd,
        last_activity_label:
          eventType === "property_interest" && address
            ? `Clicked Match: ${address.split(",")[0]}`
            : confirmZips
            ? `Confirmed Drip ZIPs (${(zd.zipCodes || []).join(", ")})`
            : "Opened Zip Property Match Link",
        last_activity_at: nowIso,
      })
      .eq("id", lead.id);

    return NextResponse.json({ ok: true, openCount });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}