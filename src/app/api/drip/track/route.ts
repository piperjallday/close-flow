import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";
import { canContactLeadNow } from "@/lib/complianceSchedule";
import { assistantPersona, canSendMarketingSmsUnderCap } from "@/lib/dripRenderer";
import {
  buildPropertyClickSms,
  evaluateBehaviorFollowUp,
  hasRepeatedInterest,
  ensureRepeatedInterestTask,
  shouldCountDistinctPageOpen,
} from "@/lib/behaviorFollowUp";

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

    // Browsers, messaging apps and security scanners may request the same
    // page repeatedly. Count at most one page-open signal per 30 minutes.
    const countThisPageOpen =
      eventType === "page_open" && shouldCountDistinctPageOpen(zd.lastPageOpenAt);
    const openCount = countThisPageOpen
      ? Number(qd.photos_open_count || 0) + 1
      : Number(qd.photos_open_count || 0);

    const viewedAddresses: string[] = Array.isArray(zd.viewedAddresses)
      ? [...zd.viewedAddresses]
      : [];
    const isNewViewedAddress = Boolean(address) && !viewedAddresses.includes(address);
    if (isNewViewedAddress) {
      viewedAddresses.unshift(address);
    }

    const updatedZd = {
      ...zd,
      ...(confirmZips ? { confirmed: true, confirmedAt: nowIso } : {}),
      openCount: Number(zd.openCount || 0) + (countThisPageOpen ? 1 : 0),
      ...(countThisPageOpen ? { lastOpenedAt: nowIso, lastPageOpenAt: nowIso } : {}),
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

      // Behavior follow-up about that exact property: daytime only,
      // throttled 12h, never twice for the same address inside 7 days,
      // suppressed on opt-out / reply-pause / licensed-state pause / cap.
      const lastClickFollowup = zd.lastClickFollowupAt
        ? new Date(zd.lastClickFollowupAt).getTime()
        : 0;
      const hoursSince = (Date.now() - lastClickFollowup) / (3600 * 1000);
      const sameAddressRecently =
        !isNewViewedAddress &&
        zd.lastClickFollowupAddress === address &&
        hoursSince < 7 * 24;
      const { count: recentInbound } = await supabase
        .from("lead_messages")
        .select("id", { count: "exact", head: true })
        .eq("lead_id", lead.id)
        .eq("direction", "INBOUND")
        .not("body", "like", "[Link Opened]%")
        .gte(
          "created_at",
          new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
        );
      const cap = await canSendMarketingSmsUnderCap({
        supabase,
        leadId: lead.id,
      });
      const decision = evaluateBehaviorFollowUp({
        lead,
        hasRecentInboundReply: Boolean(recentInbound && recentInbound > 0),
        capAllowed: cap.allowed,
      });
      const canText =
        decision.action === "send" &&
        !sameAddressRecently &&
        hoursSince >= 12 &&
        canContactLeadNow(new Date(), tenant?.timezone || "America/New_York").allowed;

      // Repeated interest earns a human follow-up task (deduped), whether
      // or not a text goes out right now.
      const leadWithViews = {
        ...lead,
        qualification_data: { ...qd, zip_drip: updatedZd },
      };
      if (hasRepeatedInterest(leadWithViews) && lead.tenant_id) {
        await ensureRepeatedInterestTask(supabase, {
          tenantId: lead.tenant_id,
          lead,
          detail: `${viewedAddresses.length} homes viewed`,
        });
      }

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
          const persona = assistantPersona(tenant);
          const askBody = buildPropertyClickSms({
            firstName,
            persona,
            shortStreet,
            viewedCount: viewedAddresses.length,
          });
          const sent = await sendTwilioSms({ to: toPhone, from: fromPhone, body: askBody });
          if (sent) {
            updatedQd.zip_drip.lastClickFollowupAt = nowIso;
            updatedQd.zip_drip.lastClickFollowupAddress = address;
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
    } else if (eventType === "page_open" && countThisPageOpen) {
      const leadWithOpens = {
        ...lead,
        qualification_data: { ...qd, zip_drip: updatedZd, photos_open_count: openCount },
      };
      if (hasRepeatedInterest(leadWithOpens) && lead.tenant_id) {
        await ensureRepeatedInterestTask(supabase, {
          tenantId: lead.tenant_id,
          lead,
          detail: `match list opened ${openCount} times`,
        });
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