import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const leadId = searchParams.get("leadId") || "";
    const token = searchParams.get("token") || "";

    if (!leadId) {
      return NextResponse.json({ error: "Missing leadId" }, { status: 400 });
    }

    const supabase = getAdminSupabase();
    const { data: lead } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .maybeSingle();

    if (!lead) {
      return NextResponse.json({ error: "Agreement not found" }, { status: 404 });
    }

    const agr = lead.qualification_data?.buyer_agreement || {};
    if (agr.token && token && agr.token !== token) {
      return NextResponse.json({ error: "Invalid agreement link" }, { status: 403 });
    }

    const { data: tenant } = lead.tenant_id
      ? await supabase
          .from("tenants")
          .select("name, brokerage, agent_name")
          .eq("id", lead.tenant_id)
          .maybeSingle()
      : { data: null };

    return NextResponse.json({
      agreement: {
        buyerName: agr.buyerName || lead.full_name || "Buyer",
        buyerEmail: agr.buyerEmail || lead.email || "",
        agreementType:
          agr.agreementType || "Florida Pre-Tour Showing & Buyer Agreement",
        propertyScope:
          agr.propertyScope || lead.location || "Residential Properties",
        startDate: agr.startDate || new Date().toISOString().slice(0, 10),
        endDate: agr.endDate || "",
        compensationTerms:
          agr.compensationTerms || "As agreed in writing prior to offer.",
        customPdfUrl: agr.customPdfUrl || null,
        brokerageName:
          tenant?.brokerage || tenant?.name || "Licensed Real Estate Brokerage",
        agentName: tenant?.agent_name || "Licensed Real Estate Agent",
        signedAt: agr.signedAt || null,
        signedName: agr.signedName || null,
        agreementSigned: Boolean(lead.agreement_signed || agr.signedAt),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Could not load agreement" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      leadId,
      buyerName,
      buyerEmail,
      propertyScope,
      agreementType,
      startDate,
      endDate,
      compensationTerms,
      customPdfUrl,
    } = body;

    if (!leadId || !buyerEmail) {
      return NextResponse.json(
        { error: "Lead ID and verified buyer email are required." },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();
    const { data: lead } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .maybeSingle();

    if (!lead) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }

    const { data: tenant } = lead.tenant_id
      ? await supabase
          .from("tenants")
          .select("*")
          .eq("id", lead.tenant_id)
          .maybeSingle()
      : { data: null };

    const brokerageName =
      tenant?.brokerage || tenant?.name || "Our Real Estate Team";
    const agentName = tenant?.agent_name || brokerageName;
    const token = crypto.randomUUID().replace(/-/g, "");
    const nowIso = new Date().toISOString();
    const signingUrl = `${SITE_URL}/agreements/${leadId}?token=${token}`;

    const agreementRecord = {
      ...(lead.qualification_data?.buyer_agreement || {}),
      token,
      buyerName: buyerName || lead.full_name || "Buyer",
      buyerEmail,
      propertyScope,
      agreementType,
      startDate,
      endDate,
      compensationTerms,
      customPdfUrl: customPdfUrl || null,
      sentAt: nowIso,
    };

    const nextQual = {
      ...(lead.qualification_data || {}),
      buyer_agreement: agreementRecord,
    };

    const stamp = new Date().toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const nextNotes = [
      `[${stamp} • Buyer's Agreement Sent] Sent ${agreementType} (${startDate} to ${endDate}) to ${buyerEmail} for e-signature.`,
      lead.notes || "",
    ]
      .filter(Boolean)
      .join("\n");

    const nextStatus =
      lead.status === "Active Offers" || lead.status === "Closed Deals"
        ? lead.status
        : "Property Tours";

    let { data: updatedLead, error: upErr } = await supabase
      .from("leads")
      .update({
        full_name: buyerName || lead.full_name,
        email: buyerEmail,
        status: nextStatus,
        tour_prep_sent_at: nowIso,
        last_contacted_at: nowIso,
        qualification_data: nextQual,
        notes: nextNotes,
      })
      .eq("id", leadId)
      .select()
      .single();

    if (upErr && !updatedLead) {
      const retry = await supabase
        .from("leads")
        .update({
          full_name: buyerName || lead.full_name,
          email: buyerEmail,
          status: nextStatus,
          last_contacted_at: nowIso,
          qualification_data: nextQual,
          notes: nextNotes,
        })
        .eq("id", leadId)
        .select()
        .single();
      updatedLead = retry.data;
    }

    // 1. Send Buyer's Agreement Email for E-Signature
    let emailed = false;
    if (process.env.RESEND_API_KEY) {
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from:
            process.env.RESEND_FROM_EMAIL ||
            `${brokerageName} <concierge@operreach.com>`,
          to: [buyerEmail],
          subject: `Action Required: Buyer's Touring Agreement — ${brokerageName}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:580px;margin:0 auto;padding:24px;color:#111827;line-height:1.6;border:1px solid #e5e7eb;border-radius:12px;">
            <h2 style="margin:0 0 12px;color:#111827;">${agreementType}</h2>
            <p>Hi ${agreementRecord.buyerName.split(" ")[0]},</p>
            <p>Prior to touring properties together, industry rules require a brief written showing/representation agreement confirming our timeframe and terms.</p>
            <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px;margin:16px 0;font-size:13px;">
              <div><strong>Brokerage / Agent:</strong> ${brokerageName} (${agentName})</div>
              <div><strong>Target Area / Property:</strong> ${propertyScope}</div>
              <div><strong>Effective Dates:</strong> ${startDate} through ${endDate}</div>
              <div><strong>Compensation Disclosure:</strong> ${compensationTerms}</div>
            </div>
            <p style="margin:22px 0;">
              <a href="${signingUrl}" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block;">
                Review &amp; E-Sign Buyer&apos;s Agreement &rarr;
              </a>
            </p>
            ${
              customPdfUrl
                ? `<p style="font-size:13px;"><a href="${customPdfUrl}" style="color:#4f46e5;">View Attached Brokerage PDF Document</a></p>`
                : ""
            }
            <p style="font-size:12px;color:#6b7280;margin-top:24px;">Timestamped electronic signature powered for ${brokerageName}.</p>
          </div>`,
        }),
      }).catch(() => null);
      emailed = Boolean(emailRes?.ok);
    }

    // 2. Optional SMS heads-up if lead has phone & consent
    const fromPhone =
      formatE164(tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER) || "";
    const toPhone = formatE164(lead.phone) || "";
    if (toPhone && fromPhone && !lead.sms_opted_out) {
      const smsBody = `Hi ${
        agreementRecord.buyerName.split(" ")[0]
      }! ${agentName} just emailed your quick Buyer Touring Agreement to ${buyerEmail} so we're cleared to tour. You can also review & e-sign straight from your phone here: ${signingUrl}`;
      const sentSms = await sendTwilioSms({
        to: toPhone,
        from: fromPhone,
        body: smsBody,
      });
      if (sentSms) {
        await supabase.from("lead_messages").insert([
          {
            lead_id: leadId,
            direction: "OUTBOUND",
            body: `[Buyer's Agreement Link] ${smsBody}`,
          },
        ]);
      }
    }

    return NextResponse.json({
      success: true,
      emailed,
      signingUrl,
      tour_prep_sent_at: nowIso,
      lead: updatedLead || { ...lead, email: buyerEmail, status: nextStatus },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to send Buyer's Agreement" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { leadId, agreementSigned, signedName, token } = body;

    if (!leadId) {
      return NextResponse.json({ error: "Missing leadId" }, { status: 400 });
    }

    const supabase = getAdminSupabase();
    const { data: lead } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .maybeSingle();

    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const existingAgr = lead.qualification_data?.buyer_agreement || {};
    if (signedName && existingAgr.token && token && existingAgr.token !== token) {
      return NextResponse.json({ error: "Invalid signing token" }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "verified-web";

    const isSigned = signedName ? true : Boolean(agreementSigned);
    const updatedAgr = {
      ...existingAgr,
      ...(isSigned
        ? {
            signedAt: nowIso,
            signedName: signedName || existingAgr.buyerName || lead.full_name || "Agent Verified",
            signerIp: ip,
          }
        : {
            signedAt: null,
            signedName: null,
          }),
    };

    const stamp = new Date().toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    const nextNotes = signedName
      ? [
          `[${stamp} • Buyer's Agreement E-Signed] Signed electronically by "${signedName}" (Timestamp: ${nowIso}, IP: ${ip}).`,
          lead.notes || "",
        ]
          .filter(Boolean)
          .join("\n")
      : lead.notes;

    const { error } = await supabase
      .from("leads")
      .update({
        agreement_signed: isSigned,
        last_contacted_at: nowIso,
        qualification_data: {
          ...(lead.qualification_data || {}),
          buyer_agreement: updatedAgr,
        },
        ...(signedName ? { notes: nextNotes } : {}),
      })
      .eq("id", leadId);

    if (error) {
      // Fallback if agreement_signed column is only stored in qualification_data
      await supabase
        .from("leads")
        .update({
          last_contacted_at: nowIso,
          qualification_data: {
            ...(lead.qualification_data || {}),
            agreement_signed: isSigned,
            buyer_agreement: updatedAgr,
          },
          ...(signedName ? { notes: nextNotes } : {}),
        })
        .eq("id", leadId);
    }

    return NextResponse.json({
      success: true,
      agreementSigned: isSigned,
      signedAt: updatedAgr.signedAt,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to update signature" },
      { status: 500 }
    );
  }
}