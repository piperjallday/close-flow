import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    req.nextUrl.origin;

  const code = req.nextUrl.searchParams.get("code");
  const rawState = req.nextUrl.searchParams.get("state") || "";
  const errParam =
    req.nextUrl.searchParams.get("error_description") ||
    req.nextUrl.searchParams.get("error");

  let tenantId = "";
  let returnTo = "/settings";
  let stateNonce = "";

  try {
    const decoded = JSON.parse(
      Buffer.from(rawState, "base64url").toString("utf8")
    );
    if (decoded?.tenantId) tenantId = String(decoded.tenantId);
    if (decoded?.returnTo) returnTo = String(decoded.returnTo);
    if (decoded?.nonce) stateNonce = String(decoded.nonce);
  } catch {}

  const cookieNonce =
    req.cookies.get("operreach_linkedin_oauth_nonce")?.value || "";
  if (cookieNonce && stateNonce && cookieNonce !== stateNonce) {
    return NextResponse.redirect(
      `${origin}${returnTo}?linkedin_error=${encodeURIComponent(
        "Invalid OAuth state nonce. Please try connecting LinkedIn again."
      )}`
    );
  }

  if (errParam || !code || !tenantId) {
    return NextResponse.redirect(
      `${origin}${returnTo}?linkedin_error=${encodeURIComponent(
        errParam || "LinkedIn authorization cancelled."
      )}`
    );
  }

  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      `${origin}${returnTo}?linkedin_error=${encodeURIComponent(
        "Missing LINKEDIN_CLIENT_ID or LINKEDIN_CLIENT_SECRET."
      )}`
    );
  }

  try {
    const redirectUri = `${origin}/api/social/linkedin/callback`;
    const tokenRes = await fetch(
      "https://www.linkedin.com/oauth/v2/accessToken",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri,
          client_id: clientId,
          client_secret: clientSecret,
        }),
      }
    );

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(
        tokenJson.error_description ||
          "Failed to exchange LinkedIn authorization code."
      );
    }

    let memberSub = "";
    let memberName = "LinkedIn Profile";
    let memberEmail = "";

    const meRes = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    }).catch(() => null);

    if (meRes?.ok) {
      const me = await meRes.json().catch(() => ({}));
      memberSub = String(me.sub || "");
      memberName = String(me.name || memberName);
      memberEmail = String(me.email || "");
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: tenantRow } = await admin
      .from("tenants")
      .select("mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    const existingConfig = tenantRow?.mainline_config || {};
    const nextMainlineConfig = {
      ...existingConfig,
      linkedin_oauth: {
        connected: true,
        sub: memberSub,
        name: memberName,
        email: memberEmail,
        access_token: tokenJson.access_token,
        expires_at:
          Date.now() + Number(tokenJson.expires_in || 5184000) * 1000,
        connected_at: new Date().toISOString(),
      },
      social_connections: {
        ...(existingConfig.social_connections || {}),
        linkedin: true,
      },
      social_auto_post: {
        ...(existingConfig.social_auto_post || {}),
        linkedin: true,
      },
    };

    const { error: upErr } = await admin
      .from("tenants")
      .update({
        linkedin_access_token: tokenJson.access_token,
        mainline_config: nextMainlineConfig,
      })
      .eq("id", tenantId);

    if (upErr) {
      // Fallback if linkedin_access_token column does not exist yet
      await admin
        .from("tenants")
        .update({ mainline_config: nextMainlineConfig })
        .eq("id", tenantId);
    }

    const res = NextResponse.redirect(`${origin}${returnTo}?linkedin=connected`);
    res.cookies.delete("operreach_linkedin_oauth_nonce");
    return res;
  } catch (err: any) {
    return NextResponse.redirect(
      `${origin}${returnTo}?linkedin_error=${encodeURIComponent(
        err?.message || "LinkedIn connection failed."
      )}`
    );
  }
}