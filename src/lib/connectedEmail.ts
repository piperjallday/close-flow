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
  if (!conn?.provider || !conn?.access_token) {
    return { ok: false, error: "No connected email configured" };
  }

  if (conn.provider === "google") {
    let accessToken = String(conn.access_token).trim();
    const refreshToken = String(conn.refresh_token || "").trim();
    const expiresAt = Number(conn.expires_at || 0);

    // Auto-refresh Google access token if expired or within 3 minutes of expiry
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
    const displayFromName = String(
      tenant.agent_name || conn.from_name || tenant.brokerage || "Real Estate Team"
    )
      .replace(/["<>]/g, "")
      .trim();

    const fromHeader = fromEmail
      ? `"${displayFromName}" <${fromEmail}>`
      : displayFromName;

    const cleanBody = textBody.replace(/\s*\(Reply STOP to opt out\)\s*/gi, "").trim();
    const phone =
      tenant.mainline_phone_number ||
      tenant.business_phone ||
      tenant.twilio_phone_number ||
      "";
    const signature = [
      "",
      "--",
      displayFromName,
      tenant.brokerage || tenant.name || "",
      phone ? `Direct: ${phone}` : "",
    ]
      .filter((line, idx) => idx < 2 || Boolean(line))
      .join("\r\n");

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
    const errJson = sendRes ? await sendRes.json().catch(() => ({})) : {};
    return {
      ok: false,
      provider: "google",
      error: errJson?.error?.message || `Gmail send HTTP ${sendRes?.status || 0}`,
    };
  }

  return { ok: false, error: `Unsupported provider: ${conn.provider}` };
}