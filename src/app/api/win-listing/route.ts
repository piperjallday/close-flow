import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveUserWorkspace } from "@/lib/resolveWorkspace";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import {
  buildWinListingSchedule,
  extractShortStreet,
  formatDecisionDayLabel,
  formatDecisionWeekday,
  formatMetWhenPhrase,
  formatPriceRangeClean,
  buildWinListingSellerEmailHtml,
  buildWinListingTcEmailHtml,
  type WinListingCampaign,
} from "@/lib/winListing";
import { canContactLeadNow } from "@/lib/complianceSchedule";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { sendConnectedEmail } from "@/lib/connectedEmail";
import { formatE164 } from "@/lib/formatE164";
import { recordActivityLog } from "@/lib/activityLogger";

export const dynamic = "force-dynamic";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://operreach.com").replace(/\/$/, "");

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { adminDb: admin, tenantId } = await resolveUserWorkspace({
      userId: user.id,
      userEmail: (user.email || "").trim().toLowerCase(),
      fallbackSupabase: supabase,
    });
    if (!tenantId) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    const { data: tenant } = await admin
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .single();

    const body = await request.json();
    const {
      leadId,
      fullName,
      phone,
      email,
      propertyAddress,
      priceRange,
      frontPhotoUrl,
      highlights = [],
      appointmentDate,
      decisionDate,
      decisionAssigneeEmail,
      decisionAssigneeId,
      tcEmail,
      sendFirstSmsNow = true,
      sendEmailNow = true,
    } = body;

    if (!frontPhotoUrl || !String(frontPhotoUrl).trim()) {
      return NextResponse.json(
        { error: "Please upload a front-facing photo of the house before launching." },
        { status: 400 }
      );
    }
    if (!propertyAddress || !String(propertyAddress).trim()) {
      return NextResponse.json({ error: "Property address is required." }, { status: 400 });
    }
    if (!decisionDate) {
      return NextResponse.json({ error: "Decision / follow-up date is required." }, { status: 400 });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const streetShort = extractShortStreet(propertyAddress);
    const cleanHighlights = (Array.isArray(highlights) ? highlights : [])
      .map((h: any) => String(h || "").trim())
      .filter(Boolean)
      .slice(0, 5);

    const firstPriceToken = String(priceRange || "").split(/\s*(?:-|–|—|to)\s*/i)[0] || "";
    const isK = /k\b/i.test(firstPriceToken);
    const rawNum = Number(firstPriceToken.replace(/[^0-9.]/g, "")) || 0;
    const parsedNumericPrice = rawNum > 0 ? Math.round(isK && rawNum < 10000 ? rawNum * 1000 : rawNum) : null;

    // 1. Resolve or create Lead
    let targetLead: any = null;
    if (leadId) {
      const { data: existing } = await admin
        .from("leads")
        .select("*")
        .eq("id", leadId)
        .eq("tenant_id", tenantId)
        .maybeSingle();
      targetLead = existing;
    }

    if (!targetLead) {
      if (!fullName || !String(fullName).trim()) {
        return NextResponse.json({ error: "Seller name is required." }, { status: 400 });
      }
      const { data: inserted, error: insErr } = await admin
        .from("leads")
        .insert([
          {
            tenant_id: tenantId,
            full_name: String(fullName).trim(),
            phone: phone ? formatE164(phone) || String(phone).trim() : null,
            email: email ? String(email).trim() : null,
            lead_role: "Seller",
            status: "Contacted",
            location: String(propertyAddress).trim(),
            estimated_value: parsedNumericPrice,
            source: "Listing Appointment",
            assigned_to: decisionAssigneeId || user.id,
            assigned_agent_email: decisionAssigneeEmail || user.email || null,
            qualification_data: {},
          },
        ])
        .select("*")
        .single();
      if (insErr || !inserted) {
        return NextResponse.json({ error: insErr?.message || "Failed to create seller lead" }, { status: 400 });
      }
      targetLead = inserted;
    }

    const previewUrl = `${SITE_URL}/pitch/${targetLead.id}`;
    const firstName = String(targetLead.full_name || fullName || "there").trim().split(/\s+/)[0] || "there";
    const agentName = String(tenant?.agent_name || tenant?.name || "Your Agent").trim();
    const brokerage = String(tenant?.brokerage || "").trim();
    const tz = tenant?.timezone || "America/New_York";

    const touches = buildWinListingSchedule({
      firstName,
      agentName,
      brokerage,
      streetShort,
      propertyAddress: String(propertyAddress).trim(),
      priceRange: String(priceRange || "").trim(),
      highlights: cleanHighlights,
      appointmentDate: String(appointmentDate || nowIso.slice(0, 10)),
      decisionDate: String(decisionDate),
      previewUrl,
      timeZone: tz,
      nowMs: now.getTime(),
    });

    // 2. Send Touch 1 SMS immediately if allowed during daytime hours
    let firstSmsSent = false;
    const leadPhone = formatE164(targetLead.phone || phone) || "";
    const fromPhone = formatE164(
      tenant?.twilio_phone_number || tenant?.mainline_phone_number || process.env.TWILIO_PHONE_NUMBER
    ) || "";

    if (
      sendFirstSmsNow &&
      leadPhone &&
      fromPhone &&
      !targetLead.sms_opted_out &&
      canContactLeadNow(now, tz).allowed &&
      touches[0]?.channel === "SMS"
    ) {
      firstSmsSent = await sendTwilioSms({
        to: leadPhone,
        from: fromPhone,
        body: touches[0].body,
      });
      if (firstSmsSent) {
        touches[0].status = "sent";
        touches[0].sentAt = nowIso;
        await admin.from("lead_messages").insert([
          {
            lead_id: targetLead.id,
            direction: "OUTBOUND",
            body: `[Win the Listing • Preview SMS] ${touches[0].body}`,
          },
        ]);
      }
    }

    // Stop any generic workflow enrollments (e.g., KW 8x8) so Win the Listing owns the cadence
    await admin
      .from("workflow_enrollments")
      .update({ status: "stopped", updated_at: nowIso })
      .eq("lead_id", targetLead.id)
      .neq("status", "stopped");

    // 2b. Send Seller Launch Blueprint Email immediately via Connected Gmail/Outlook
    let sellerEmailSent = false;
    const sellerEmail = String(targetLead.email || email || "").trim();
    if (sendEmailNow && sellerEmail) {
      const emailTouch = touches.find((t) => t.channel === "Email");
      const cleanPrice = formatPriceRangeClean(String(priceRange || ""));
      const highlightLines = cleanHighlights.length > 0
        ? cleanHighlights.map((h: string) => `• ${h}`).join("\n")
        : "• Strategic pricing & launch-week positioning\n• Professional HD media & targeted social exposure";
      const subject =
        emailTouch?.subject || `Launch blueprint + pricing gameplan for ${streetShort}`;
      const textBody =
        emailTouch?.body ||
        `Hi ${firstName},\n\nThank you again for having me over to walk through ${streetShort}. A few standout features we'd spotlight to buyers:\n\n${highlightLines}\n\nHere is your private Marketing Launch Preview${cleanPrice ? ` (${cleanPrice})` : ""}:\n${previewUrl}\n\nTake a look whenever you have a minute, and feel free to reply with any questions or net-sheet numbers you'd like me to run before we talk.`;

      const sellerHtml = buildWinListingSellerEmailHtml({
        firstName,
        metPhrase: formatMetWhenPhrase(String(appointmentDate || nowIso.slice(0, 10)), now),
        streetShort,
        propertyAddress: String(propertyAddress).trim(),
        priceRange: String(priceRange || "").trim(),
        frontPhotoUrl: String(frontPhotoUrl).trim(),
        highlights: cleanHighlights,
        decisionWeekday: formatDecisionWeekday(String(decisionDate)),
        previewUrl,
        agentName,
        brokerage,
        brandColor: String(tenant?.brand_color || "#1E3A8A"),
        agentHeadshotUrl: String(tenant?.agent_headshot_url || tenant?.agent_photo_url || ""),
        brokerageLogoUrl: String(tenant?.brokerage_logo_url || tenant?.logo_url || ""),
      });

      const emRes = await sendConnectedEmail({
        supabase: admin,
        tenant,
        toEmail: sellerEmail,
        toName: targetLead.full_name || fullName || "",
        subject,
        textBody,
        htmlBody: sellerHtml,
      }).catch(() => ({ ok: false }));

      if (emRes?.ok) {
        sellerEmailSent = true;
        if (emailTouch) {
          emailTouch.status = "sent";
          emailTouch.sentAt = nowIso;
        }
        await admin.from("lead_messages").insert([
          {
            lead_id: targetLead.id,
            direction: "OUTBOUND",
            body: `[Connected Email Sent • Win the Listing] To ${sellerEmail}: ${subject}`,
          },
        ]);
      }
    }

    // 2c. Email Transaction Coordinator / attached party immediately if provided
    let tcEmailSent = false;
    const cleanTcEmail = String(tcEmail || "").trim();
    if (cleanTcEmail) {
      const cleanPrice = formatPriceRangeClean(String(priceRange || ""));
      const tcHtml = buildWinListingTcEmailHtml({
        sellerName: targetLead.full_name || fullName || "Seller",
        propertyAddress: String(propertyAddress).trim(),
        streetShort,
        priceRange: cleanPrice,
        decisionDayLabel: formatDecisionDayLabel(String(decisionDate)),
        previewUrl,
        frontPhotoUrl: String(frontPhotoUrl).trim(),
        agentName,
        brandColor: String(tenant?.brand_color || "#1E3A8A"),
      });

      const tcRes = await sendConnectedEmail({
        supabase: admin,
        tenant,
        toEmail: cleanTcEmail,
        toName: "Transaction Coordinator",
        subject: `Pre-Listing Heads-Up: ${streetShort}${cleanPrice ? ` (${cleanPrice})` : ""}`,
        textBody: `Hi,\n\nHeads-up on a potential new listing currently in our Win the Listing nurture:\n\n• Seller: ${targetLead.full_name || fullName}\n• Property: ${String(propertyAddress).trim()}\n• Target Positioning: ${cleanPrice || "TBD"}\n• Expected Decision Date: ${formatDecisionDayLabel(String(decisionDate))}\n• Private Preview Link: ${previewUrl}\n\nA Pre-Listing Heads-Up task has also been added in OperReach.`,
        htmlBody: tcHtml,
      }).catch(() => ({ ok: false }));
      tcEmailSent = Boolean(tcRes?.ok);
    }

    const assigneeEmail = String(decisionAssigneeEmail || targetLead.assigned_agent_email || user.email || "").trim();
    const decisionDayLabel = formatDecisionDayLabel(String(decisionDate));

    const campaign: WinListingCampaign = {
      active: true,
      status: "active",
      propertyAddress: String(propertyAddress).trim(),
      streetShort,
      priceRange: String(priceRange || "").trim(),
      frontPhotoUrl: String(frontPhotoUrl).trim(),
      highlights: cleanHighlights,
      appointmentDate: String(appointmentDate || nowIso.slice(0, 10)),
      decisionDate: String(decisionDate),
      decisionDayLabel,
      decisionAssigneeEmail: assigneeEmail,
      decisionAssigneeId: decisionAssigneeId || targetLead.assigned_to || user.id,
      tcEmail: tcEmail ? String(tcEmail).trim() : null,
      previewUrl,
      openCount: Number(targetLead.qualification_data?.win_listing?.openCount || 0),
      lastOpenedAt: targetLead.qualification_data?.win_listing?.lastOpenedAt || null,
      lastOpenAlertAt: targetLead.qualification_data?.win_listing?.lastOpenAlertAt || null,
      interactions: Array.isArray(targetLead.qualification_data?.win_listing?.interactions)
        ? targetLead.qualification_data.win_listing.interactions
        : [],
      touches,
      createdAt: nowIso,
      wonAt: null,
    };

    // Pause generic AI cold drips so Alex doesn't cold-call a face-to-face listing appointment
    const updatedQual = {
      ...(targetLead.qualification_data || {}),
      ai_paused: true,
      property_address: String(propertyAddress).trim(),
      win_listing: campaign,
    };

    const { data: updatedLead } = await admin
      .from("leads")
      .update({
        lead_role: "Seller",
        location: String(propertyAddress).trim(),
        ...(parsedNumericPrice ? { estimated_value: parsedNumericPrice } : {}),
        ...(decisionAssigneeId ? { assigned_to: decisionAssigneeId } : {}),
        ...(assigneeEmail ? { assigned_agent_email: assigneeEmail } : {}),
        qualification_data: updatedQual,
        last_activity_label: `Win the Listing Active (${decisionDayLabel})`,
        last_activity_at: nowIso,
        ...(firstSmsSent ? { last_contacted_at: nowIso } : {}),
      })
      .eq("id", targetLead.id)
      .select("*")
      .single();

    // 3. Create Decision-Day Human Call Task for the assigned agent (or solo agent)
    const [dy, dm, dd] = String(decisionDate).split("-").map(Number);
    const dueIso = dy && dm && dd
      ? new Date(dy, dm - 1, dd, 9, 0, 0).toISOString()
      : new Date(now.getTime() + 48 * 3600 * 1000).toISOString();

    await admin.from("tasks").insert([
      {
        tenant_id: tenantId,
        lead_id: targetLead.id,
        title: `Win the Listing Decision Call: ${targetLead.full_name} — ${streetShort}${priceRange ? ` (${priceRange})` : ""}`,
        task_type: "Win the Listing Call",
        priority: "High",
        due_date: dueIso,
        assigned_to_email: assigneeEmail || user.email || null,
        created_by_email: user.email || "operreach@operreach.com",
        completed: false,
      },
    ]);

    // 4. Optional Transaction Coordinator / Ops Pre-Listing Heads-Up Task
    if (tcEmail && String(tcEmail).trim()) {
      await admin.from("tasks").insert([
        {
          tenant_id: tenantId,
          lead_id: targetLead.id,
          title: `TC Pre-Listing Heads-Up: ${streetShort}${priceRange ? ` (${priceRange})` : ""} — Decision expected ${decisionDayLabel}`,
          task_type: "TC Pre-Listing Heads-Up",
          priority: "Medium",
          due_date: dueIso,
          assigned_to_email: String(tcEmail).trim(),
          created_by_email: user.email || "operreach@operreach.com",
          completed: false,
        },
      ]);
    }

    await recordActivityLog({
      tenantId,
      leadId: targetLead.id,
      leadName: targetLead.full_name || "Seller",
      leadPhone: leadPhone || undefined,
      category: "sms_outbound",
      title: `Win the Listing Launched: ${streetShort}`,
      detail: `Decision ${decisionDayLabel} • Assigned to ${assigneeEmail || "You"}${tcEmail ? ` • TC: ${tcEmail}` : ""}`,
      href: "/leads",
    }).catch(() => null);

    return NextResponse.json({
      ok: true,
      lead: updatedLead || targetLead,
      campaign,
      firstSmsSent,
      sellerEmailSent,
      tcEmailSent,
      previewUrl,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to launch Win the Listing campaign" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { leadId, action } = await request.json();
    if (!leadId || !action) {
      return NextResponse.json({ error: "leadId and action are required" }, { status: 400 });
    }

    const { data: lead } = await admin.from("leads").select("*").eq("id", leadId).single();
    if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

    const nowIso = new Date().toISOString();
    const qd = { ...(lead.qualification_data || {}) };
    const wl = { ...(qd.win_listing || {}) };

    if (action === "won") {
      wl.active = false;
      wl.status = "won";
      wl.wonAt = nowIso;
      qd.win_listing = wl;

      const { data: updated } = await admin
        .from("leads")
        .update({
          status: "Active Offers",
          qualification_data: qd,
          last_activity_label: `Won the Listing: ${wl.streetShort || "Property"}`,
          last_activity_at: nowIso,
        })
        .eq("id", lead.id)
        .select("*")
        .single();

      // Notify TC / Assignee to kick off listing onboarding
      await admin.from("tasks").insert([
        {
          tenant_id: lead.tenant_id,
          lead_id: lead.id,
          title: `WON LISTING — Kick off Paperwork, Photos & MLS Prep: ${wl.propertyAddress || lead.location || lead.full_name}`,
          task_type: "TC Listing Onboarding",
          priority: "High",
          due_date: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
          assigned_to_email: wl.tcEmail || wl.decisionAssigneeEmail || user.email || null,
          created_by_email: user.email || "operreach@operreach.com",
          completed: false,
        },
      ]);

      return NextResponse.json({ ok: true, lead: updated });
    }

    if (action === "pause") {
      wl.active = false;
      wl.status = "paused";
      qd.win_listing = wl;
      const { data: updated } = await admin
        .from("leads")
        .update({ qualification_data: qd })
        .eq("id", lead.id)
        .select("*")
        .single();
      return NextResponse.json({ ok: true, lead: updated });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Update failed" }, { status: 500 });
  }
}