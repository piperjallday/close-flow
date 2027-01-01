import { type SupabaseClient } from "@supabase/supabase-js";

function encodeMimeSubject(subject: string): string {
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function sendConnectedEmail(params: {
  supabase: SupabaseClient;
  tenant: any;
  toEmail: string;
  toName?: string;
  subject: string;
  textBody: string;
}): Promise<{ ok: boolean; provider?: string; error?: string }> {
  const { supabase, tenant, toEmail, subject, textBody } = params;
  const cleanTo = String(toEmail || "").trim();
  if (!tenant?.id || !cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return { ok: false, error: "Invalid recipient email" };
  }

  const cfg = (tenant.mainline_config || {}) as Record<string, any>;
  const conn = cfg.connected_email;

  const displayFromName = String(
    tenant.agent_name || conn?.from_name || tenant.brokerage || tenant.name || "Real Estate Team"
  )
    .replace(/["<>]/g, "")
    .trim();

  const cleanBody = textBody.replace(/\s*\(Reply STOP to opt out\)\s*/gi, "").trim();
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

  // 1. PRIMARY: Connected Google Workspace / Gmail OAuth
  if (conn?.provider === "google" && conn?.access_token) {
    let accessToken = String(conn.access_token).trim();
    const refreshToken = String(conn.refresh_token || "").trim();
    const expiresAt = Number(conn.expires_at || 0);

    if (refreshToken && (!expiresAt || Date.now() >= expiresAt - 3 * 60 * 1000)) {
      const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
      const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
      if (clientId && clientSecret) {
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
          accessToken = String(refJson.access_token).trim();
          const nextExpires = Date.now() + Number(refJson.expires_in || 3500) * 1000;
          const updatedConn = {
            ...conn,
            access_token: accessToken,
            expires_at: nextExpires,
          };
          tenant.mainline_config = { ...cfg, connected_email: updatedConn };
          await supabase
            .from("tenants")
            .update({ mainline_config: tenant.mainline_config })
            .eq("id", tenant.id);
        }
      }
    }

    const fromEmail = String(conn.email || "").trim();
    const fromHeader = fromEmail
      ? `"${displayFromName}" <${fromEmail}>`
      : displayFromName;

    const mimeMessage = [
      `From: ${fromHeader}`,
      `To: ${cleanTo}`,
      `Subject: ${encodeMimeSubject(subject)}`,
      "MIME-Version: 1.0",
      'Content-Type: text/plain; charset="UTF-8"',
      "",
      `${cleanBody}\r\n${signature}`,
    ].join("\r\n");

    const sendRes = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw: toBase64Url(mimeMessage) }),
      }
    ).catch(() => null);

    if (sendRes?.ok) {
      return { ok: true, provider: "google" };
    }
  }

  // 2. AUTOMATIC FALLBACK: Resend Transactional Delivery (so emails NEVER get stuck in queued!)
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
      text: `${cleanBody}\n${signature.replace(/\r\n/g, "\n")}`,
    };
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

  return { ok: false, error: "No Connected Gmail or RESEND_API_KEY configured" };
}