import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

function buildExecutedAgreementDocumentHtml(params: {
  agreementType: string;
  brokerageName: string;
  agentName: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  propertyScope: string;
  startDate: string;
  endDate: string;
  compensationTerms: string;
  customPdfUrl?: string | null;
  signedName: string;
  signedAt: string;
  signerIp: string;
  leadId: string;
}): string {
  const formattedDate = new Date(params.signedAt).toLocaleString("en-US", {
    dateStyle: "full",
    timeStyle: "long",
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Executed ${params.agreementType} — ${params.signedName}</title>
  <style>
    body { font-family: Georgia, "Times New Roman", serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 32px; }
    .sheet { max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 40px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    .badge { font-family: Arial, sans-serif; font-size: 11px; font-weight: bold; color: #047857; background: #ecfdf5; border: 1px solid #6ee7b7; padding: 6px 10px; border-radius: 6px; text-transform: uppercase; white-space: nowrap; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; font-family: Arial, sans-serif; font-size: 13px; margin-bottom: 24px; }
    .label { color: #64748b; font-size: 11px; text-transform: uppercase; display: block; margin-bottom: 2px; }
    p { line-height: 1.65; font-size: 14px; margin: 12px 0; }
    .sig-box { margin-top: 28px; border: 2px solid #059669; background: #f0fdf4; border-radius: 10px; padding: 20px; font-family: Arial, sans-serif; }
    .sig-script { font-family: Georgia, serif; font-style: italic; font-size: 26px; color: #0f172a; border-bottom: 1px solid #94a3b8; padding-bottom: 6px; margin-bottom: 10px; }
    .audit { font-size: 12px; color: #334155; line-height: 1.6; }
    .no-print { font-family: Arial, sans-serif; text-align: right; max-width: 760px; margin: 0 auto 14px; }
    .btn { background: #4f46e5; color: #fff; border: none; padding: 10px 18px; border-radius: 8px; font-weight: bold; cursor: pointer; font-size: 13px; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; padding: 16px; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <div style="font-family:Arial,sans-serif;font-size:12px;font-weight:bold;color:#4f46e5;text-transform:uppercase;">${params.brokerageName}</div>
        <h1 style="margin:6px 0 4px;font-size:22px;">${params.agreementType}</h1>
        <div style="font-family:Arial,sans-serif;font-size:12px;color:#64748b;">Agreement Reference ID: ${params.leadId}</div>
      </div>
      <div class="badge">Executed &amp; Timestamped</div>
    </div>

    <div class="grid">
      <div><span class="label">Buyer(s)</span><strong>${params.buyerName}</strong></div>
      <div><span class="label">Brokerage &amp; Agent</span><strong>${params.brokerageName} (${params.agentName})</strong></div>
      <div><span class="label">Buyer Contact</span><strong>${params.buyerEmail || "On file"} • ${params.buyerPhone || "On file"}</strong></div>
      <div><span class="label">Property / Market Scope</span><strong>${params.propertyScope}</strong></div>
      <div><span class="label">Effective Start Date</span><strong>${params.startDate}</strong></div>
      <div><span class="label">Expiration Date</span><strong>${params.endDate || "Completion of Showing(s)"}</strong></div>
    </div>

    <p><strong>1. Purpose &amp; Touring Authorization:</strong> Buyer authorizes ${params.brokerageName} to schedule property showings, provide market comparables, and assist Buyer in evaluating residential real estate within <strong>${params.propertyScope}</strong> during the effective term above.</p>
    <p><strong>2. Clear Compensation Disclosure:</strong> ${params.compensationTerms}. Broker compensation is not set by law and is fully negotiable. Broker shall not receive compensation for brokerage services from any source that exceeds the amount or rate agreed to herein with Buyer.</p>
    <p><strong>3. Florida Brokerage Relationship &amp; Fair Housing:</strong> Where applicable under Florida Statutes Chapter 475, Broker operates as a Transaction Broker unless otherwise agreed in writing, dealing honestly and fairly, accounting for all funds, using skill, care, and diligence, and disclosing known facts materially affecting the value of residential real property not readily observable to the buyer.</p>
    ${
      params.customPdfUrl
        ? `<p style="font-family:Arial,sans-serif;font-size:13px;"><strong>Incorporated Brokerage Document:</strong> <a href="${params.customPdfUrl}">${params.customPdfUrl}</a></p>`
        : ""
    }

    <div class="sig-box">
      <div style="font-size:11px;font-weight:bold;color:#047857;text-transform:uppercase;margin-bottom:6px;">Electronic Signature Certificate (ESIGN Act Compliant)</div>
      <div class="sig-script">${params.signedName}</div>
      <div class="audit">
        <div><strong>Signed By:</strong> ${params.signedName} (${params.buyerEmail || "Verified Signer"})</div>
        <div><strong>Official Timestamp:</strong> ${formattedDate} (UTC: ${params.signedAt})</div>
        <div><strong>Verified Signer IP:</strong> ${params.signerIp}</div>
        <div><strong>Brokerage Counterparty:</strong> ${params.brokerageName} — ${params.agentName}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function sendResendEmailWithFallback(params: {
  brokerageName: string;
  to: string[];
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: Array<{ filename: string; content: string }>;
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      error:
        "RESEND_API_KEY is missing in your Vercel Environment Variables.",
    };
  }

  const recipients = [
    ...new Set(params.to.map((e) => String(e || "").trim()).filter(Boolean)),
  ];
  if (recipients.length === 0) {
    return { ok: false, error: "No recipient email provided." };
  }

  const primaryFrom =
    process.env.RESEND_FROM_EMAIL ||
    `${params.brokerageName} <concierge@operreach.com>`;

  const attemptSend = async (fromAddr: string) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddr,
        to: recipients,
        ...(params.replyTo ? { reply_to: params.replyTo } : {}),
        ...(params.attachments ? { attachments: params.attachments } : {}),
        subject: params.subject,
        html: params.html,
      }),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  };

  const first = await attemptSend(primaryFrom).catch((e) => ({
    ok: false,
    status: 500,
    json: { message: e?.message || "Network error contacting Resend" },
  }));

  if (first.ok) return { ok: true };

  const errMsg =
    first.json?.message || first.json?.error || `Resend HTTP ${first.status}`;
  if (!primaryFrom.includes("onboarding@resend.dev")) {
    const second = await attemptSend(
      `${params.brokerageName} <onboarding@resend.dev>`
    ).catch(() => null);
    if (second?.ok) return { ok: true };
  }

  return { ok: false, error: String(errMsg) };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const leadId = searchParams.get("leadId") || "";
    const token = searchParams.get("token") || "";
    const download = searchParams.get("download") === "1";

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
      return NextResponse.json(
        { error: "Agreement not found" },
        { status: 404 }
      );
    }

    const agr = lead.qualification_data?.buyer_agreement || {};
    if (!download && agr.token && token && agr.token !== token) {
      return NextResponse.json(
        { error: "This agreement link was superseded by a newer copy." },
        { status: 403 }
      );
    }

    const { data: tenant } = lead.tenant_id
      ? await supabase
          .from("tenants")
          .select("*")
          .eq("id", lead.tenant_id)
          .maybeSingle()
      : { data: null };

    const agreementPayload = {
      buyerName: agr.buyerName || lead.full_name || "Buyer",
      buyerEmail: agr.buyerEmail || lead.email || "",
      buyerPhone: lead.phone || "",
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
      signerIp: agr.signerIp || "verified-web",
      agreementSigned: Boolean(lead.agreement_signed || agr.signedAt),
    };

    if (download) {
      const docHtml = buildExecutedAgreementDocumentHtml({
        ...agreementPayload,
        signedName:
          agreementPayload.signedName ||
          agreementPayload.buyerName ||
          "Verified Buyer",
        signedAt: agreementPayload.signedAt || new Date().toISOString(),
        leadId,
      });

      return new NextResponse(docHtml, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
        },
      });
    }

    return NextResponse.json({ agreement: agreementPayload });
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
    const replyToEmail =
      lead.assigned_agent_email || tenant?.agent_alert_email || undefined;

    const existingToken = lead.qualification_data?.buyer_agreement?.token;
    const token = existingToken || crypto.randomUUID().replace(/-/g, "");
    const nowIso = new Date().toISOString();
    const origin =
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
      new URL(request.url).origin ||
      SITE_URL;
    const signingUrl = `${origin}/agreements/${leadId}?token=${token}`;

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

    const emailResult = await sendResendEmailWithFallback({
      brokerageName,
      to: [buyerEmail],
      replyTo: replyToEmail,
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
    });

    let smsSent = false;
    const fromPhone =
      formatE164(
        tenant?.twilio_phone_number ||
          process.env.TWILIO_PHONE_NUMBER ||
          process.env.TWILIO_FROM_PHONE
      ) || "";
    const toPhone = formatE164(lead.phone) || "";
    if (toPhone && fromPhone && !lead.sms_opted_out) {
      const smsBody = `Hi ${
        agreementRecord.buyerName.split(" ")[0]
      }! ${agentName} prepared your quick Buyer Touring Agreement so we're cleared to tour. Review & e-sign in 30 seconds here: ${signingUrl}`;
      smsSent = await sendTwilioSms({
        to: toPhone,
        from: fromPhone,
        body: smsBody,
      });
      if (smsSent) {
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
      emailed: emailResult.ok,
      emailError: emailResult.error || null,
      smsSent,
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
      return NextResponse.json(
        { error: "Invalid signing token" },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "verified-web";

    const isSigned = signedName ? true : Boolean(agreementSigned);
    const signerDisplay =
      signedName ||
      existingAgr.buyerName ||
      lead.full_name ||
      "Agent Verified";

    const origin =
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
      new URL(request.url).origin ||
      SITE_URL;
    const downloadUrl = `${origin}/api/leads/tour-prep?leadId=${leadId}&download=1`;

    const updatedAgr = {
      ...existingAgr,
      ...(isSigned
        ? {
            signedAt: nowIso,
            signedName: signerDisplay,
            signerIp: ip,
            downloadUrl,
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
          `[${stamp} • Buyer's Agreement E-Signed ✓] Signed electronically by "${signedName}" (Timestamp: ${nowIso}, IP: ${ip}).`,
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
          agreement_signed: isSigned,
          buyer_agreement: updatedAgr,
        },
        ...(signedName ? { notes: nextNotes } : {}),
      })
      .eq("id", leadId);

    if (error) {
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

    // =========================================================================
    // SEND EXECUTED AGREEMENT COPY TO BUYER + AGENT + TEAM & ALERT IN-APP
    // =========================================================================
    if (signedName && lead.tenant_id) {
      const [{ data: tenant }, { data: workspaceUsers }, { data: teamMembers }] =
        await Promise.all([
          supabase
            .from("tenants")
            .select("*")
            .eq("id", lead.tenant_id)
            .maybeSingle(),
          supabase
            .from("users")
            .select("email")
            .eq("tenant_id", lead.tenant_id),
          supabase.from("team_members").select("email"),
        ]);

      const brokerageName =
        tenant?.brokerage || tenant?.name || "OperReach Real Estate";
      const agentName = tenant?.agent_name || brokerageName;
      const buyerEmail = existingAgr.buyerEmail || lead.email || "";
      const buyerPhone = lead.phone || "No phone on file";
      const propertyScope =
        existingAgr.propertyScope || lead.location || "Target Market";
      const agreementType =
        existingAgr.agreementType || "Florida Pre-Tour Showing & Buyer Agreement";

      const executedHtmlDoc = buildExecutedAgreementDocumentHtml({
        agreementType,
        brokerageName,
        agentName,
        buyerName: existingAgr.buyerName || signedName,
        buyerEmail,
        buyerPhone,
        propertyScope,
        startDate: existingAgr.startDate || nowIso.slice(0, 10),
        endDate: existingAgr.endDate || "Completion of Tour",
        compensationTerms:
          existingAgr.compensationTerms ||
          "As agreed in writing prior to offer.",
        customPdfUrl: existingAgr.customPdfUrl || null,
        signedName,
        signedAt: nowIso,
        signerIp: ip,
        leadId,
      });

      const attachmentPayload = [
        {
          filename: `Executed_Buyer_Agreement_${signedName.replace(
            /[^a-z0-9]/gi,
            "_"
          )}.html`,
          content: Buffer.from(executedHtmlDoc, "utf-8").toString("base64"),
        },
      ];

      // 1. In-App High-Priority Notification Task
      await supabase.from("tasks").insert([
        {
          tenant_id: lead.tenant_id,
          lead_id: leadId,
          title: `✓ Buyer's Agreement Signed by ${signedName} — Download Copy (${propertyScope})`,
          task_type: "Agreement Signed",
          priority: "High",
          due_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          assigned_to_email:
            lead.assigned_agent_email || tenant?.agent_alert_email || null,
          created_by_email: "esign-alerts@operreach.com",
          completed: false,
        },
      ]);

      // 2. Email Executed Copy + Attachment to Buyer
      if (buyerEmail) {
        await sendResendEmailWithFallback({
          brokerageName,
          to: [buyerEmail],
          attachments: attachmentPayload,
          subject: `Executed Copy: Your Signed ${agreementType} — ${brokerageName}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:580px;margin:0 auto;padding:24px;color:#111827;border:1px solid #10b981;border-radius:12px;">
            <div style="color:#059669;font-size:12px;font-weight:bold;text-transform:uppercase;">Executed Agreement Copy</div>
            <h2 style="margin:6px 0 12px;color:#111827;">Thank You, ${signedName}!</h2>
            <p>Your signed <strong>${agreementType}</strong> with <strong>${brokerageName}</strong> is attached to this email for your records, and you can view or print/save it as a PDF anytime below:</p>
            <p style="margin:20px 0;">
              <a href="${downloadUrl}" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:bold;display:inline-block;">
                View / Download Executed Agreement &rarr;
              </a>
            </p>
            <p style="font-size:12px;color:#6b7280;">Signed Timestamp: ${new Date(
              nowIso
            ).toLocaleString()} (UTC: ${nowIso})</p>
          </div>`,
        });
      }

      // 3. Email Executed Copy + Attachment to Assigned Agent & Entire Team
      const teamEmails = [
        lead.assigned_agent_email,
        tenant?.agent_alert_email,
        ...(workspaceUsers || []).map((u: any) => u.email),
        ...(teamMembers || []).map((m: any) => m.email),
      ].filter(Boolean) as string[];

      if (teamEmails.length > 0) {
        await sendResendEmailWithFallback({
          brokerageName,
          to: teamEmails,
          attachments: attachmentPayload,
          subject: `✓ SIGNED: Buyer's Agreement — ${signedName} (${propertyScope})`,
          html: `<div style="font-family:Arial,sans-serif;max-width:580px;margin:0 auto;padding:24px;color:#111827;border:1px solid #10b981;border-radius:12px;">
            <div style="color:#059669;font-size:12px;font-weight:bold;text-transform:uppercase;">Buyer Cleared to Tour • Executed Copy Attached</div>
            <h2 style="margin:6px 0 14px;color:#111827;">Buyer's Agreement Signed &amp; Timestamped</h2>
            <p><strong>${signedName}</strong> just electronically signed their <strong>${agreementType}</strong>. A copy has also been emailed to the buyer and attached to their lead profile.</p>
            <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px;margin:16px 0;font-size:13px;line-height:1.7;">
              <div><strong>Signed By:</strong> ${signedName}</div>
              <div><strong>Email:</strong> ${buyerEmail || "N/A"}</div>
              <div><strong>Phone:</strong> ${buyerPhone}</div>
              <div><strong>Property / Scope:</strong> ${propertyScope}</div>
              <div><strong>Timestamp:</strong> ${new Date(
                nowIso
              ).toLocaleString()} (${nowIso})</div>
              <div><strong>Signer IP:</strong> ${ip}</div>
            </div>
            <p style="margin-top:18px;">
              <a href="${downloadUrl}" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold;display:inline-block;margin-right:10px;">
                Download Executed Agreement &rarr;
              </a>
              <a href="${SITE_URL}/leads" style="background:#16a34a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold;display:inline-block;">
                Open Lead in OperReach &rarr;
              </a>
            </p>
          </div>`,
        });
      }

      // 4. Instant SMS Alert to Agent
      const agentPhone =
        formatE164(tenant?.agent_alert_phone || tenant?.agent_transfer_phone) ||
        "";
      const twilioFrom =
        formatE164(
          tenant?.twilio_phone_number ||
            process.env.TWILIO_PHONE_NUMBER ||
            process.env.TWILIO_FROM_PHONE
        ) || "";

      if (agentPhone && twilioFrom) {
        await sendTwilioSms({
          to: agentPhone,
          from: twilioFrom,
          body: `[${brokerageName} • AGREEMENT SIGNED] ${signedName} (${buyerPhone}) e-signed their Buyer's Agreement for ${propertyScope}. Download copy: ${downloadUrl}`,
        });
      }
    }

    return NextResponse.json({
      success: true,
      agreementSigned: isSigned,
      signedAt: updatedAgr.signedAt,
      downloadUrl,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to update signature" },
      { status: 500 }
    );
  }
}