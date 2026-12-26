import { NextResponse } from "next/server";

const SITE_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "";

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> }
) {
  try {
    const { tenantId } = await context.params;
    const payload = await request.json();

    const fullName =
      payload.fullName ||
      payload.full_name ||
      payload.name ||
      [payload.first_name || payload.firstName, payload.last_name || payload.lastName]
        .filter(Boolean)
        .join(" ")
        .trim() ||
      "New Inquiry";

    const email = payload.email || payload.email_address || "";
    const phone =
      payload.phone ||
      payload.phone_number ||
      payload.mobile ||
      payload.cell ||
      "";

    const sourceType =
      payload.sourceType ||
      payload.source ||
      payload.lead_source ||
      payload.utm_source ||
      "Paid Ad / External Webhook";

    const leadRole =
      payload.leadRole || payload.lead_role || payload.role || "";

    const propertyAddress =
      payload.propertyAddress ||
      payload.property_address ||
      payload.address ||
      payload.location ||
      "";

    const timeline =
      payload.timeline ||
      payload.time_frame ||
      payload.timeframe ||
      payload.move_timeline ||
      "";

    const utmSource = payload.utm_source || payload.utmSource || "";
    const campaignName =
      payload.campaign_name ||
      payload.campaignName ||
      payload.campaign ||
      payload.ad_name ||
      "";
    const adId = payload.ad_id || payload.adId || payload.leadgen_id || "";

    const rawValue =
      payload.estimatedValue ||
      payload.estimated_value ||
      payload.price ||
      payload.budget ||
      0;
    const estimatedValue =
      Number(String(rawValue).replace(/[^0-9.]/g, "")) || 0;

    const inquiryNotes =
      payload.inquiryNotes ||
      payload.notes ||
      payload.message ||
      payload.comments ||
      `Captured via ${sourceType}${campaignName ? ` (${campaignName})` : ""}`;

    // Form/ad lead webhooks represent consumer-submitted inquiries; only disable outreach if explicitly opted out
    const explicitOptOut =
      payload.tcpaConsent === false ||
      payload.tcpa_consent === false ||
      payload.sms_opt_in === false ||
      payload.opted_out === true;
    const tcpaConsent = !explicitOptOut;

    const origin = SITE_URL || new URL(request.url).origin;
    const captureRes = await fetch(`${origin}/api/capture`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId,
        fullName,
        email,
        phone,
        sourceType,
        leadRole,
        propertyAddress,
        estimatedValue,
        inquiryNotes,
        timeline,
        utmSource,
        campaignName,
        adId,
        tcpaConsent,
        autoDial: payload.autoDial !== false,
        consentUrl: payload.consentUrl || payload.page_url || request.url,
      }),
    });

    const data = await captureRes.json();
    if (!captureRes.ok) {
      return NextResponse.json(
        { error: data.error || "Failed to process webhook lead." },
        { status: captureRes.status }
      );
    }

    return NextResponse.json({
      success: true,
      leadId: data.leadId,
      dripTrack: data.dripTrack,
      smsSent: data.smsSent,
      queuedForBusinessHours: data.queuedForBusinessHours,
      qualificationScore: data.qualificationScore,
      stage: data.stage,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid webhook payload";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}