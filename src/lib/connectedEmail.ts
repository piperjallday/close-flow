import { type SupabaseClient } from "@supabase/supabase-js";
import { recordActivityLog } from "@/lib/activityLogger";

function encodeMimeSubject(subject: string): string {
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

function toBase64Url(input: string | Buffer): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function wrapBase64Lines(b64: string): string {
  return b64.replace(/(.{76})/g, "$1\r\n");
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr|br)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&rarr;/gi, "->")
    .replace(/&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface EmailAttachmentInput {
  filename: string;
  content: string; // Base64 encoded content (or raw text if contentType is text/* and not base64)
  contentType?: string;
}

export async function sendConnectedEmail(params: {
  supabase: SupabaseClient;
  tenant: any;
  toEmail: string;
  toName?: string;
  subject: string;
  textBody?: string;
  htmlBody?: string;
  attachments?: EmailAttachmentInput[];
  allowResendWhenUnconnected?: boolean;
}): Promise<{ ok: boolean; provider?: string; error?: string }> {
  const {
    supabase,
    toEmail,
    subject,
    textBody,
    htmlBody,
    attachments = [],
    allowResendWhenUnconnected = true,
  } = params;

  let tenant = params.tenant;
  const cleanTo = String(toEmail || "").trim();
  if (!tenant?.id || !cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return { ok: false, error: "Invalid recipient email or missing workspace" };
  }

  // Ensure mainline_config is loaded even if the caller only selected partial tenant columns
  if (!tenant.mainline_config) {
    const { data: fullTenant } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", tenant.id)
      .maybeSingle();
    if (fullTenant) tenant = fullTenant;
  }

  const cfg = (tenant.mainline_config || {}) as Record<string, any>;
  const conn = cfg.connected_email;

  const displayFromName = String(
    conn?.from_name ||
      tenant.agent_name ||
      tenant.brokerage ||
      tenant.name ||
      "Real Estate Team"
  )
    .replace(/["<>]/g, "")
    .trim();

  const rawText =
    typeof textBody === "string" && textBody.trim().length > 0
      ? textBody
      : htmlBody
      ? stripHtmlToText(htmlBody)
      : "";

  const cleanBody = rawText
    .replace(/\s*\(Reply STOP to opt out\)\s*/gi, "")
    .trim();

  const phone =
    tenant.mainline_phone_number ||
    tenant.business_phone ||
    tenant.twilio_phone_number ||
    "";
  const slogan = String(cfg.agent_slogan || "").trim();

  const signature = [
    "",
    "--",
    displayFromName,
    tenant.brokerage || tenant.name || "",
    slogan || "",
    phone ? `Direct: ${phone}` : "",
  ]
    .filter((line, idx) => idx < 2 || Boolean(line))
    .join("\r\n");

  const finalPlain = htmlBody ? cleanBody : `${cleanBody}\r\n${signature}`;

  // =========================================================================
  // 1. PRIMARY: Connected Google Workspace / Gmail OAuth
  // =========================================================================
  const hasGoogleConnected =
    conn?.provider === "google" &&
    Boolean(conn?.access_token || conn?.refresh_token);

  if (hasGoogleConnected) {
    let accessToken = String(conn.access_token || "").trim();
    const refreshToken = String(conn.refresh_token || "").trim();
    const expiresAt = Number(conn.expires_at || 0);

    const refreshGoogleToken = async (): Promise<string | null> => {
      if (!refreshToken) return null;
      const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
      const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
      if (!clientId || !clientSecret) return null;

      const refRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: "refresh_token",
        }),
      }).catch(() => null);

      const refJson = refRes ? await refRes.json().catch(() => ({})) : {};
      if (refRes?.ok && refJson?.access_token) {
        const nextTok = String(refJson.access_token).trim();
        const nextExpires =
          Date.now() + Number(refJson.expires_in || 3500) * 1000;
        const updatedConn = {
          ...conn,
          access_token: nextTok,
          expires_at: nextExpires,
        };
        tenant.mainline_config = { ...cfg, connected_email: updatedConn };
        await supabase
          .from("tenants")
          .update({ mainline_config: tenant.mainline_config })
          .eq("id", tenant.id);
        return nextTok;
      }
      return null;
    };

    if (
      refreshToken &&
      (!accessToken || !expiresAt || Date.now() >= expiresAt - 3 * 60 * 1000)
    ) {
      const refreshed = await refreshGoogleToken();
      if (refreshed) accessToken = refreshed;
    }

    const fromEmail = String(conn.email || "").trim();
    const fromHeader = fromEmail
      ? `"${displayFromName}" <${fromEmail}>`
      : displayFromName;

    const altBoundary = `oper_alt_${Date.now().toString(36)}`;
    const mixBoundary = `oper_mix_${Date.now().toString(36)}`;

    let mimeBody = "";
    if (!htmlBody && attachments.length === 0) {
      mimeBody = [
        `From: ${fromHeader}`,
        `To: ${cleanTo}`,
        `Subject: ${encodeMimeSubject(subject)}`,
        "MIME-Version: 1.0",
        'Content-Type: text/plain; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64Lines(Buffer.from(finalPlain, "utf8").toString("base64")),
      ].join("\r\n");
    } else if (htmlBody && attachments.length === 0) {
      mimeBody = [
        `From: ${fromHeader}`,
        `To: ${cleanTo}`,
        `Subject: ${encodeMimeSubject(subject)}`,
        "MIME-Version: 1.0",
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        "",
        `--${altBoundary}`,
        'Content-Type: text/plain; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64Lines(Buffer.from(finalPlain, "utf8").toString("base64")),
        `--${altBoundary}`,
        'Content-Type: text/html; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64Lines(Buffer.from(htmlBody, "utf8").toString("base64")),
        `--${altBoundary}--`,
      ].join("\r\n");
    } else {
      const lines: string[] = [
        `From: ${fromHeader}`,
        `To: ${cleanTo}`,
        `Subject: ${encodeMimeSubject(subject)}`,
        "MIME-Version: 1.0",
        `Content-Type: multipart/mixed; boundary="${mixBoundary}"`,
        "",
        `--${mixBoundary}`,
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        "",
        `--${altBoundary}`,
        'Content-Type: text/plain; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64Lines(Buffer.from(finalPlain, "utf8").toString("base64")),
      ];
      if (htmlBody) {
        lines.push(
          `--${altBoundary}`,
          'Content-Type: text/html; charset="UTF-8"',
          "Content-Transfer-Encoding: base64",
          "",
          wrapBase64Lines(Buffer.from(htmlBody, "utf8").toString("base64"))
        );
      }
      lines.push(`--${altBoundary}--`);

      for (const att of attachments) {
        const cType =
          att.contentType ||
          (att.filename.endsWith(".html")
            ? "text/html"
            : att.filename.endsWith(".pdf")
            ? "application/pdf"
            : "application/octet-stream");
        lines.push(
          `--${mixBoundary}`,
          `Content-Type: ${cType}; name="${att.filename}"`,
          `Content-Disposition: attachment; filename="${att.filename}"`,
          "Content-Transfer-Encoding: base64",
          "",
          wrapBase64Lines(att.content.replace(/\s+/g, ""))
        );
      }
      lines.push(`--${mixBoundary}--`);
      mimeBody = lines.join("\r\n");
    }

    const sendViaGmail = async (tok: string) =>
      fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tok}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw: toBase64Url(mimeBody) }),
      }).catch(() => null);

    let sendRes = accessToken ? await sendViaGmail(accessToken) : null;

    // Retry once on 401 by forcing a fresh OAuth token refresh
    if ((!sendRes || sendRes.status === 401) && refreshToken) {
      const freshTok = await refreshGoogleToken();
      if (freshTok) {
        sendRes = await sendViaGmail(freshTok);
      }
    }

    if (sendRes?.ok) {
      return { ok: true, provider: "google" };
    }

    const gErr = sendRes ? await sendRes.json().catch(() => ({})) : {};
    const errMsg =
      gErr?.error?.message ||
      `Gmail send failed (HTTP ${sendRes?.status || 0})`;

    // Log in-app warning and DO NOT silently burn Resend when Gmail is connected
    await recordActivityLog({
      tenantId: tenant.id,
      category: "deal_congrats",
      title: "Connected Gmail Needs Attention",
      detail: `Could not send email to ${cleanTo} via Gmail (${fromEmail}): ${errMsg}. Reconnect Gmail under Settings -> Outreach Email if needed.`,
      href: "/settings",
    }).catch(() => null);

    return { ok: false, provider: "google", error: errMsg };
  }

  // =========================================================================
  // 2. SECONDARY: Connected Microsoft Outlook / 365 OAuth
  // =========================================================================
  const hasOutlookConnected =
    conn?.provider === "outlook" &&
    Boolean(conn?.access_token || conn?.refresh_token);

  if (hasOutlookConnected) {
    let accessToken = String(conn.access_token || "").trim();
    const refreshToken = String(conn.refresh_token || "").trim();
    const expiresAt = Number(conn.expires_at || 0);

    if (
      refreshToken &&
      (!accessToken || !expiresAt || Date.now() >= expiresAt - 3 * 60 * 1000)
    ) {
      const clientId = (process.env.MICROSOFT_CLIENT_ID || "").trim();
      const clientSecret = (process.env.MICROSOFT_CLIENT_SECRET || "").trim();
      if (clientId && clientSecret) {
        const refRes = await fetch(
          "https://login.microsoftonline.com/common/oauth2/v2.0/token",
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              client_id: clientId,
              client_secret: clientSecret,
              refresh_token: refreshToken,
              grant_type: "refresh_token",
              scope: "https://graph.microsoft.com/Mail.Send offline_access",
            }),
          }
        ).catch(() => null);
        const refJson = refRes ? await refRes.json().catch(() => ({})) : {};
        if (refRes?.ok && refJson?.access_token) {
          accessToken = String(refJson.access_token).trim();
          const updatedConn = {
            ...conn,
            access_token: accessToken,
            expires_at:
              Date.now() + Number(refJson.expires_in || 3500) * 1000,
          };
          tenant.mainline_config = { ...cfg, connected_email: updatedConn };
          await supabase
            .from("tenants")
            .update({ mainline_config: tenant.mainline_config })
            .eq("id", tenant.id);
        }
      }
    }

    const graphRes = await fetch(
      "https://graph.microsoft.com/v1.0/me/sendMail",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            subject,
            body: {
              contentType: htmlBody ? "HTML" : "Text",
              content: htmlBody || finalPlain,
            },
            toRecipients: [{ emailAddress: { address: cleanTo } }],
            attachments: attachments.map((a) => ({
              "@odata.type": "#microsoft.graph.fileAttachment",
              name: a.filename,
              contentBytes: a.content.replace(/\s+/g, ""),
            })),
          },
          saveToSentItems: true,
        }),
      }
    ).catch(() => null);

    if (graphRes?.ok) {
      return { ok: true, provider: "outlook" };
    }

    const mErr = graphRes ? await graphRes.json().catch(() => ({})) : {};
    const errMsg =
      mErr?.error?.message ||
      `Outlook send failed (HTTP ${graphRes?.status || 0})`;

    await recordActivityLog({
      tenantId: tenant.id,
      category: "deal_congrats",
      title: "Connected Outlook Needs Attention",
      detail: `Could not send email to ${cleanTo} via Outlook: ${errMsg}. Reconnect under Settings -> Outreach Email if needed.`,
      href: "/settings",
    }).catch(() => null);

    return { ok: false, provider: "outlook", error: errMsg };
  }

  // =========================================================================
  // 3. FALLBACK ONLY WHEN NO CONNECTED MAILBOX IS CONFIGURED ON THE WORKSPACE
  // =========================================================================
  if (!allowResendWhenUnconnected) {
    return {
      ok: false,
      error: "Connect Gmail or Outlook in Settings -> Outreach Email to send lead emails",
    };
  }

  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (resendKey) {
    let replyToEmail = String(
      conn?.email || tenant.notification_email || tenant.agent_email || ""
    ).trim();

    if (!replyToEmail) {
      const { data: ownerUser } = await supabase
        .from("users")
        .select("email")
        .eq("tenant_id", tenant.id)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      replyToEmail = String(ownerUser?.email || "").trim();
    }

    const fromDomain =
      (process.env.RESEND_FROM_EMAIL || "").trim() ||
      "notifications@operreach.com";
    const resendPayload: Record<string, any> = {
      from: `${displayFromName} <${fromDomain}>`,
      to: [cleanTo],
      subject,
      ...(htmlBody
        ? { html: htmlBody }
        : { text: `${cleanBody}\n${signature.replace(/\r\n/g, "\n")}` }),
    };
    if (attachments.length > 0) {
      resendPayload.attachments = attachments.map((a) => ({
        filename: a.filename,
        content: a.content,
      }));
    }
    if (replyToEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyToEmail)) {
      resendPayload.reply_to = replyToEmail;
    }

    const rRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(resendPayload),
    }).catch(() => null);

    if (rRes?.ok) {
      return { ok: true, provider: "resend" };
    }
    const rErr = rRes ? await rRes.json().catch(() => ({})) : {};
    return {
      ok: false,
      provider: "resend",
      error: rErr?.message || `Email send HTTP ${rRes?.status || 0}`,
    };
  }

  return {
    ok: false,
    error: "No Connected Gmail or RESEND_API_KEY configured",
  };
}