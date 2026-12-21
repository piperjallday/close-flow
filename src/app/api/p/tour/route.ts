import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

async function sendTwilioSms(params: {
  from: string;
  to: string;
  body: string;
}) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !auth || !params.from || !params.to) return;

  const form = new URLSearchParams();
  form.set("From", params.from);
  form.set("To", params.to);
  form.set("Body", params.body);

  await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
      sid
    )}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${auth}`).toString(
          "base64"
        )}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    }
  );
}

function buildResourceEmailHtml(params: {
  firstName: string;
  propertyLabel: string;
  propertyUrl: string;
  tourType: string;
  isTour: boolean;
  preferredDate?: string;
  preferredTime?: string;
  agentName: string;
  brokerageName: string;
  agentPhone: string;
  brandColor: string;
  priceStr: string;
}) {
  const {
    firstName,
    propertyLabel,
    propertyUrl,
    tourType,
    isTour,
    preferredDate,
    preferredTime,
    agentName,
    brokerageName,
    agentPhone,
    brandColor,
    priceStr,
  } = params;

  const lowerTag = (tourType || "").toLowerCase();

  let subject = `Photos & Property Details Unlocked: ${propertyLabel}`;
  let heading = `All Photos Unlocked for ${propertyLabel}`;
  let contentBlock = `
    <p style="margin:0 0 14px 0;">Hi ${firstName},</p>
    <p style="margin:0 0 16px 0;">You now have full access to the interior photo gallery and property details for <strong>${propertyLabel}</strong> (${priceStr}).</p>
  `;

  if (isTour) {
    subject = `Tour Request Received: ${propertyLabel}`;
    heading = `Your Private Tour Request Is In!`;
    contentBlock = `
      <p style="margin:0 0 14px 0;">Hi ${firstName},</p>
      <p style="margin:0 0 16px 0;">We received your <strong>${
        tourType || "In-Person Tour"
      }</strong> request for <strong>${propertyLabel}</strong> and are confirming your showing window right now.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:18px;font-size:14px;">
        <div><strong>Property:</strong> ${propertyLabel} (${priceStr})</div>
        <div><strong>Tour Type:</strong> ${tourType || "In-Person Tour"}</div>
        <div><strong>Requested Window:</strong> ${preferredDate || "ASAP"} • ${
      preferredTime || "Flexible"
    }</div>
      </div>
    `;
  } else if (lowerTag.includes("buyer's guide")) {
    subject = `Your Complete Home Buyer's Guide (${brokerageName})`;
    heading = `Complete Home Buyer's Guide & Checklist`;
    contentBlock = `
      <p style="margin:0 0 14px 0;">Hi ${firstName},</p>
      <p style="margin:0 0 14px 0;">Here is your step-by-step Home Buyer's Roadmap from <strong>${agentName}</strong> at <strong>${brokerageName}</strong>:</p>
      <div style="background:#f8fafc;border-left:4px solid ${brandColor};border-radius:8px;padding:16px;margin-bottom:18px;font-size:14px;">
        <ol style="margin:0;padding-left:18px;line-height:1.7;">
          <li><strong>Pre-Approval Power:</strong> Lock in a verified pre-approval letter so your offer stands out against competing buyers.</li>
          <li><strong>Off-Market & Priority Alerts:</strong> Get instant alerts on new & coming-soon homes matching your price point around ${propertyLabel}.</li>
          <li><strong>4-Point Inspection Focus:</strong> Always verify Roof age, HVAC, Electrical panel, and Water Heater/Plumbing early to keep insurance premiums low.</li>
          <li><strong>Negotiation & Closing Credits:</strong> Structure seller concessions to buy down your interest rate or cover closing costs.</li>
        </ol>
      </div>
    `;
  } else if (lowerTag.includes("100+ point") || lowerTag.includes("marketing plan")) {
    subject = `Our 100+ Point Home Marketing Plan (${brokerageName})`;
    heading = `How We Position Listings for Maximum Buyer Competition`;
    contentBlock = `
      <p style="margin:0 0 14px 0;">Hi ${firstName},</p>
      <p style="margin:0 0 14px 0;">Here is an executive overview of the multi-channel marketing system <strong>${agentName}</strong> (${brokerageName}) uses to maximize your sale price:</p>
      <div style="background:#f8fafc;border-left:4px solid ${brandColor};border-radius:8px;padding:16px;margin-bottom:18px;font-size:14px;">
        <ul style="margin:0;padding-left:18px;line-height:1.7;">
          <li><strong>Dedicated Single-Property Capture Website:</strong> Custom link, high-resolution gallery, school ratings & instant mobile tour booking.</li>
          <li><strong>Targeted Facebook & Instagram Ad Campaigns:</strong> Geo-targeted buyer campaigns reaching active movers within 15–30 miles.</li>
          <li><strong>24/7 AI Call Center & Speed-to-Lead SMS:</strong> Every inquiry is answered in seconds so no qualified buyer slips through the cracks.</li>
          <li><strong>Matched-Buyer Database Blast:</strong> Direct SMS alerts to pre-screened buyers already shopping in your price bracket.</li>
        </ul>
      </div>
    `;
  } else if (
    lowerTag.includes("market & comps") ||
    lowerTag.includes("homes list")
  ) {
    subject = `Local Market Snapshot & Active Homes Near ${propertyLabel}`;
    heading = `Neighborhood Market Snapshot: ${propertyLabel}`;
    contentBlock = `
      <p style="margin:0 0 14px 0;">Hi ${firstName},</p>
      <p style="margin:0 0 14px 0;">Thank you for requesting our local market & active inventory update around <strong>${propertyLabel}</strong> (${priceStr}).</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:18px;font-size:14px;">
        <p style="margin:0;"><strong>${agentName}</strong> is pulling the freshest comparable sales and active/coming-soon homes matching this neighborhood right now. Reply directly to this email with your ideal bedroom count or price range to customize your list!</p>
      </div>
    `;
  } else if (lowerTag.includes("follow this home")) {
    subject = `Price & Status Alerts Activated: ${propertyLabel}`;
    heading = `You're Following ${propertyLabel}!`;
    contentBlock = `
      <p style="margin:0 0 14px 0;">Hi ${firstName},</p>
      <p style="margin:0 0 16px 0;">You are now subscribed to instant price-change, open-house, and status alerts for <strong>${propertyLabel}</strong> (${priceStr}), and the full interior photo gallery is unlocked.</p>
    `;
  }

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#0f172a;">
      <div style="background:${brandColor};padding:22px 26px;color:#ffffff;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;opacity:0.9;">${brokerageName}</div>
        <h2 style="margin:6px 0 0 0;font-size:20px;">${heading}</h2>
      </div>
      <div style="padding:26px;font-size:15px;line-height:1.6;">
        ${contentBlock}
        <a href="${propertyUrl}" style="display:inline-block;background:${brandColor};color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;font-size:14px;">
          View Unlocked Photos &amp; Property Page
        </a>
        <div style="margin-top:26px;padding-top:18px;border-top:1px solid #e2e8f0;font-size:13px;color:#475569;">
          <strong style="color:#0f172a;">${agentName}</strong><br/>
          ${brokerageName}${agentPhone ? ` • ${agentPhone}` : ""}
        </div>
      </div>
    </div>
  `;

  return { subject, html };
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      listingId,
      tenantId: rawTenantId,
      address,
      fullName,
      email,
      phone,
      preferredDate,
      preferredTime,
      tourType,
      requestType,
    } = body;

    if (!fullName || (!phone && !email)) {
      return NextResponse.json(
        { error: "Name and either a phone number or email are required." },
        { status: 400 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    let tenantId: string | null = rawTenantId || null;
    let listingRow: any = null;
    if (listingId) {
      const { data } = await supabase
        .from("listings")
        .select("id, tenant_id, slug, price, address")
        .eq("id", listingId)
        .maybeSingle();
      listingRow = data;
      if (!tenantId && data?.tenant_id) {
        tenantId = data.tenant_id;
      }
    }

    const cleanName = String(fullName).trim();
    const firstName = cleanName.split(/\s+/)[0] || "there";
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    const formattedPhone = phone
      ? formatE164(phone) || String(phone).trim()
      : null;

    const nowIso = new Date().toISOString();
    const isTour = requestType === "tour";
    const propertyLabel = address || listingRow?.address || "this property";
    const actionTag = isTour
      ? "Tour Requested"
      : tourType
      ? String(tourType).slice(0, 40)
      : "Photo Unlock";

    const noteLine = isTour
      ? `[Property Website Tour Request] ${propertyLabel} — ${
          tourType || "In-Person Tour"
        } requested for ${preferredDate || "ASAP"} (${
          preferredTime || "Flexible"
        }).`
      : `[Property Website Lead] ${actionTag} on ${propertyLabel}.`;

    // Check for an existing lead by phone or email within this tenant
    let existingLead: any = null;
    if (tenantId && (formattedPhone || cleanEmail)) {
      let query = supabase
        .from("leads")
        .select("id, notes, qualification_data")
        .eq("tenant_id", tenantId);

      if (formattedPhone && cleanEmail) {
        query = query.or(
          `phone.eq.${formattedPhone},email.eq.${cleanEmail}`
        );
      } else if (formattedPhone) {
        query = query.eq("phone", formattedPhone);
      } else if (cleanEmail) {
        query = query.eq("email", cleanEmail);
      }

      const { data: matched } = await query.limit(1).maybeSingle();
      existingLead = matched || null;
    }

    const qualificationData = {
      ...(existingLead?.qualification_data || {}),
      listing_id: listingId || null,
      property_address: propertyLabel,
      tour_type: tourType || null,
      preferred_date: preferredDate || null,
      preferred_time: preferredTime || null,
    };

    let leadId: string | null = null;

    if (existingLead?.id) {
      const mergedNotes = existingLead.notes
        ? `${existingLead.notes}\n${noteLine}`
        : noteLine;

      const fullUpdate: Record<string, any> = {
        full_name: cleanName,
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(formattedPhone ? { phone: formattedPhone } : {}),
        location: propertyLabel,
        ...(isTour ? { status: "Property Tours" } : {}),
        tag: actionTag,
        qualification_score: isTour ? 90 : 72,
        tier: isTour ? "HOT" : "WARM",
        last_activity_label: isTour ? "Requested Property Tour" : actionTag,
        last_activity_at: nowIso,
        notes: mergedNotes,
        qualification_data: qualificationData,
      };

      let { data: updated, error: updErr } = await supabase
        .from("leads")
        .update(fullUpdate)
        .eq("id", existingLead.id)
        .select("id")
        .single();

      // Schema-safe fallback if optional columns (like tier or last_activity_label) don't exist yet
      if (updErr) {
        const safeUpdate = {
          full_name: cleanName,
          ...(cleanEmail ? { email: cleanEmail } : {}),
          ...(formattedPhone ? { phone: formattedPhone } : {}),
          location: propertyLabel,
          ...(isTour ? { status: "Property Tours" } : {}),
          tag: actionTag,
          notes: mergedNotes,
          qualification_data: qualificationData,
        };
        const retry = await supabase
          .from("leads")
          .update(safeUpdate)
          .eq("id", existingLead.id)
          .select("id")
          .single();
        if (retry.error) throw retry.error;
        updated = retry.data;
      }

      leadId = updated?.id || existingLead.id;
    } else {
      const fullPayload: Record<string, any> = {
        ...(tenantId ? { tenant_id: tenantId } : {}),
        full_name: cleanName,
        email: cleanEmail,
        phone: formattedPhone,
        location: propertyLabel,
        lead_role: "Buyer",
        status: isTour ? "Property Tours" : "New Leads",
        tag: actionTag,
        source: "Single Property Website",
        added_via: "Single Property Website",
        qualification_score: isTour ? 90 : 72,
        tier: isTour ? "HOT" : "WARM",
        last_activity_label: isTour ? "Requested Property Tour" : actionTag,
        last_activity_at: nowIso,
        notes: noteLine,
        qualification_data: qualificationData,
      };

      let { data: lead, error: insErr } = await supabase
        .from("leads")
        .insert([fullPayload])
        .select("id")
        .single();

      // Schema-safe fallback if optional columns aren't in leads table yet
      if (insErr) {
        const safePayload: Record<string, any> = {
          ...(tenantId ? { tenant_id: tenantId } : {}),
          full_name: cleanName,
          email: cleanEmail,
          phone: formattedPhone,
          location: propertyLabel,
          status: isTour ? "Property Tours" : "New Leads",
          tag: actionTag,
          source: "Single Property Website",
          notes: noteLine,
          qualification_data: qualificationData,
        };
        const retry = await supabase
          .from("leads")
          .insert([safePayload])
          .select("id")
          .single();
        if (retry.error) throw retry.error;
        lead = retry.data;
      }

      leadId = lead?.id || null;
    }

    // Instant SMS + Branded HTML Email Fulfillment
    if (tenantId) {
      try {
        const { data: tenant } = await supabase
          .from("tenants")
          .select(
            "agent_name, brokerage, name, brand_color, agent_alert_email, twilio_phone_number, agent_transfer_phone, business_phone"
          )
          .eq("id", tenantId)
          .maybeSingle();

        const rawFrom =
          tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
        const fromNumber = formatE164(rawFrom) || rawFrom;
        const agentPhoneRaw =
          tenant?.agent_transfer_phone || tenant?.business_phone || "";
        const agentPhone = agentPhoneRaw
          ? formatE164(agentPhoneRaw) || agentPhoneRaw
          : "";
        const agentName = tenant?.agent_name || "Your Listing Specialist";
        const brokerageName =
          tenant?.brokerage || tenant?.name || "Real Estate Team";
        const brandColor = tenant?.brand_color || "#dc2626";

        const origin =
          process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
          new URL(request.url).origin;
        const propertyUrl = `${origin}/p/${
          listingRow?.slug || listingId || ""
        }`;
        const priceStr =
          Number(listingRow?.price) > 0
            ? `$${Number(listingRow.price).toLocaleString()}`
            : "Active Listing";

        const tasks: Promise<any>[] = [];

        // 1. SMS to Buyer
        if (fromNumber && formattedPhone) {
          tasks.push(
            sendTwilioSms({
              from: fromNumber,
              to: formattedPhone,
              body: isTour
                ? `Hi ${firstName}! This is ${agentName} with ${brokerageName}. I received your ${
                    tourType || "private tour"
                  } request for ${propertyLabel} (${
                    preferredDate || "ASAP"
                  }, ${
                    preferredTime || "flexible"
                  }). I'll confirm shortly — reply here anytime with questions!`
                : `Hi ${firstName}! This is ${agentName} with ${brokerageName}. Your requested info & interior photos for ${propertyLabel} are unlocked here: ${propertyUrl} — reply anytime if you'd like to book a tour!`,
            })
          );
        }

        // 2. Hot-lead SMS Alert to Agent
        if (fromNumber && agentPhone && agentPhone !== formattedPhone) {
          tasks.push(
            sendTwilioSms({
              from: fromNumber,
              to: agentPhone,
              body: `New ${actionTag}: ${cleanName} (${
                formattedPhone || cleanEmail
              }) on ${propertyLabel}.${
                isTour
                  ? ` Requested ${tourType || "Tour"} for ${
                      preferredDate || "ASAP"
                    } @ ${preferredTime || "Flexible"}.`
                  : ""
              }`,
            })
          );
        }

        // 3. Branded HTML Email to Lead (Delivers Reports, Guides, or Tour Confirmation!)
        if (process.env.RESEND_API_KEY && cleanEmail) {
          const emailContent = buildResourceEmailHtml({
            firstName,
            propertyLabel,
            propertyUrl,
            tourType: tourType || "",
            isTour,
            preferredDate,
            preferredTime,
            agentName,
            brokerageName,
            agentPhone: agentPhoneRaw,
            brandColor,
            priceStr,
          });

          tasks.push(
            fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                from:
                  process.env.RESEND_FROM_EMAIL ||
                  `${brokerageName} <concierge@operreach.com>`,
                to: [cleanEmail],
                subject: emailContent.subject,
                html: emailContent.html,
              }),
            })
          );
        }

        if (tasks.length > 0) {
          await Promise.allSettled(tasks);
        }
      } catch {
        // Never fail the lead submission if SMS/email delivery encounters an error
      }
    }

    return NextResponse.json({ success: true, leadId });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Could not submit request." },
      { status: 500 }
    );
  }
}