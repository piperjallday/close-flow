import { NextResponse } from "next/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> }
) {
  try {
    const { tenantId } = await context.params;
    const payload = await request.json();

    // Normalize common field names from Zapier, Facebook Lead Ads, Zillow, etc.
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
      "External Webhook";

    const propertyAddress =
      payload.propertyAddress ||
      payload.property_address ||
      payload.address ||
      payload.location ||
      "";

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
      `Imported via ${sourceType}`;

    const tcpaConsent =
      payload.tcpaConsent ?? payload.tcpa_consent ?? payload.sms_opt_in ?? false;

    const origin = new URL(request.url).origin;
    const captureRes = await fetch(`${origin}/api/capture`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId,
        fullName,
        email,
        phone,
        sourceType,
        propertyAddress,
        estimatedValue,
        inquiryNotes,
        tcpaConsent: Boolean(tcpaConsent),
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
    if (data.leadId) {
      await fetch(`${origin}/api/concierge/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: data.leadId,
          tenantId,
          startOutreach: true,
        }),
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      leadId: data.leadId,
      qualificationScore: data.qualificationScore,
      stage: data.stage,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid webhook payload";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}