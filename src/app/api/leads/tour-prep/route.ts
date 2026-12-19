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

async function sendResendEmailWithFallback(params: {
  brokerageName: string;
  to: string[];
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      error:
        "RESEND_API_KEY is missing in your Vercel Environment Variables.",
    };
  }

  const recipients = [...new Set(params.to.map((e) => e.trim()).filter(Boolean))];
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

  // If custom domain isn't verified in Resend yet, attempt Resend default onboarding sender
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
    if (agr.token && token && agr.token !== token) {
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
          tenant?.brokerage ||
          tenant?.name ||
          "Licensed Real Estate Brokerage",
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
    const replyToEmail =
      lead.assigned_agent_email || tenant?.agent_alert_email || undefined;

    // Reuse existing token if already generated so earlier links stay valid too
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

    // 1. Send Buyer's Agreement Email for E-Signature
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

    // 2. Also text the signing link if the buyer has a phone number on file
    let smsSent = false;
    const fromPhone =
      formatE164(
        tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER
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

    const updatedAgr = {
      ...existingAgr,
      ...(isSigned
        ? {
            signedAt: nowIso,
            signedName: signerDisplay,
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
    // ALERT AGENT & ENTIRE WORKSPACE TEAM WHEN BUYER E-SIGNS THE AGREEMENT
    // (1. In-App High-Priority Task + Live Realtime update, 2. Team Emails, 3. Agent SMS)
    // =========================================================================
    if (signedName && lead.tenant_id) {
      const [{ data: tenant }, { data: workspaceUsers }] = await Promise.all([
        supabase
          .from("tenants")
          .select("*")
          .eq("id", lead.tenant_id)
          .maybeSingle(),
        supabase
          .from("users")
          .select("email")
          .eq("tenant_id", lead.tenant_id),
      ]);

      const brokerageName =
        tenant?.brokerage || tenant?.name || "OperReach Real Estate";
      const buyerEmail = existingAgr.buyerEmail || lead.email || "";
      const buyerPhone = lead.phone || "No phone on file";
      const propertyScope =
        existingAgr.propertyScope || lead.location || "Target Market";
      const agreementType =
        existingAgr.agreementType || "Buyer's Touring Agreement";

      // 1. Create In-App Notification Task for the Agent / Team
      await supabase.from("tasks").insert([
        {
          tenant_id: lead.tenant_id,
          lead_id: leadId,
          title: `✓ Buyer's Agreement Signed by ${signedName} — Cleared to Tour (${propertyScope})`,
          task_type: "Agreement Signed",
          priority: "High",
          due_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          assigned_to_email:
            lead.assigned_agent_email || tenant?.agent_alert_email || null,
          created_by_email: "esign-alerts@operreach.com",
          completed: false,
        },
      ]);

      // 2. Collect assigned agent + workspace alert email + all teammates
      const teamEmails = [
        lead.assigned_agent_email,
        tenant?.agent_alert_email,
        ...(workspaceUsers || []).map((u: any) => u.email),
      ].filter(Boolean) as string[];

      if (teamEmails.length > 0) {
        await sendResendEmailWithFallback({
          brokerageName,
          to: teamEmails,
          subject: `✓ SIGNED: Buyer's Agreement — ${signedName} (${propertyScope})`,
          html: `<div style="font-family:Arial,sans-serif;max-width:580px;margin:0 auto;padding:24px;color:#111827;border:1px solid #10b981;border-radius:12px;">
            <div style="color:#059669;font-size:12px;font-weight:bold;text-transform:uppercase;">Buyer Cleared to Tour</div>
            <h2 style="margin:6px 0 14px;color:#111827;">Buyer's Agreement Signed &amp; Timestamped</h2>
            <p><strong>${signedName}</strong> just electronically signed their <strong>${agreementType}</strong>.</p>
            <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px;margin:16px 0;font-size:13px;line-height:1.7;">
              <div><strong>Signed By:</strong> ${signedName}</div>
              <div><strong>Email:</strong> ${buyerEmail || "N/A"}</div>
              <div><strong>Phone:</strong> ${buyerPhone}</div>
              <div><strong>Property / Scope:</strong> ${propertyScope}</div>
              <div><strong>Term:</strong> ${existingAgr.startDate || "Today"} to ${
            existingAgr.endDate || "Completion of Tour"
          }</div>
              <div><strong>Timestamp:</strong> ${new Date(
                nowIso
              ).toLocaleString()} (${nowIso})</div>
              <div><strong>Signer IP:</strong> ${ip}</div>
            </div>
            <p style="margin-top:18px;">
              <a href="${SITE_URL}/leads" style="background:#16a34a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold;display:inline-block;">
                Open in OperReach Leads &rarr;
              </a>
            </p>
          </div>`,
        });
      }

      // 3. Send Instant SMS Alert to Agent's Alert Phone
      const agentPhone =
        formatE164(tenant?.agent_alert_phone || tenant?.agent_transfer_phone) ||
        "";
      const twilioFrom =
        formatE164(
          tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER
        ) || "";

      if (agentPhone && twilioFrom) {
        await sendTwilioSms({
          to: agentPhone,
          from: twilioFrom,
          body: `[${brokerageName} • AGREEMENT SIGNED] ${signedName} (${buyerPhone}) just e-signed their Buyer's Agreement for ${propertyScope} — cleared to tour!`,
        });
      }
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