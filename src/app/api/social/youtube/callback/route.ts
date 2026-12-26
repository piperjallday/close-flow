import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    req.nextUrl.origin;

  const code = req.nextUrl.searchParams.get("code");
  const rawState = req.nextUrl.searchParams.get("state") || "";
  const errParam = req.nextUrl.searchParams.get("error");

  let returnTo = "/settings";
  let stateUserId = "";
  let stateTenantId = "";
  try {
    const decoded = JSON.parse(
      Buffer.from(rawState, "base64url").toString("utf8")
    );
    if (decoded?.returnTo) returnTo = decoded.returnTo;
    if (decoded?.userId) stateUserId = decoded.userId;
    if (decoded?.tenantId) stateTenantId = decoded.tenantId;
  } catch {}

  if (errParam || !code) {
    return NextResponse.redirect(
      `${origin}${returnTo}?youtube_error=${encodeURIComponent(
        errParam || "YouTube authorization cancelled."
      )}`
    );
  }

  const clientId =
    process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  const clientSecret =
    process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      `${origin}${returnTo}?youtube_error=${encodeURIComponent(
        "Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET."
      )}`
    );
  }

  try {
    const redirectUri = `${origin}/api/social/youtube/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(
        tokenJson.error_description || "Failed to exchange YouTube OAuth code."
      );
    }

    let channelId = "";
    let channelTitle = "YouTube Channel";
    let customUrl = "";

    const chRes = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      }
    );
    if (chRes.ok) {
      const chJson = await chRes.json();
      const ch = chJson?.items?.[0];
      if (ch) {
        channelId = ch.id || "";
        channelTitle = ch.snippet?.title || channelTitle;
        customUrl = ch.snippet?.customUrl || "";
      }
    }

    const publicChannelUrl = customUrl
      ? `https://www.youtube.com/${
          customUrl.startsWith("@") ? customUrl : `@${customUrl}`
        }`
      : channelId
      ? `https://www.youtube.com/channel/${channelId}`
      : "";

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const activeUserId = user?.id || stateUserId;

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    let resolvedTenantId = stateTenantId;
    if (!resolvedTenantId && activeUserId) {
      const { data: byId } = await admin
        .from("users")
        .select("tenant_id")
        .eq("id", activeUserId)
        .maybeSingle();
      resolvedTenantId = byId?.tenant_id || "";
    }
    if (!resolvedTenantId && user?.email) {
      const { data: byEmail } = await admin
        .from("users")
        .select("tenant_id")
        .eq("email", user.email)
        .maybeSingle();
      resolvedTenantId = byEmail?.tenant_id || "";
    }

    if (resolvedTenantId) {
      const { data: tenantRow } = await admin
        .from("tenants")
        .select("mainline_config, social_youtube_url")
        .eq("id", resolvedTenantId)
        .maybeSingle();

      const existingConfig = tenantRow?.mainline_config || {};
      const existingYt = existingConfig.youtube_oauth || {};

      const nextMainlineConfig = {
        ...existingConfig,
        youtube_oauth: {
          connected: true,
          channel_id: channelId,
          channel_title: channelTitle,
          custom_url: customUrl,
          channel_url: publicChannelUrl,
          access_token: tokenJson.access_token,
          refresh_token:
            tokenJson.refresh_token || existingYt.refresh_token || "",
          expires_at:
            Date.now() + Number(tokenJson.expires_in || 3500) * 1000,
          connected_at: new Date().toISOString(),
        },
        social_auto_post: {
          ...(existingConfig.social_auto_post || {}),
          youtube_shorts: true,
        },
      };

      await admin
        .from("tenants")
        .update({
          mainline_config: nextMainlineConfig,
          ...(publicChannelUrl && !tenantRow?.social_youtube_url
            ? { social_youtube_url: publicChannelUrl }
            : {}),
        })
        .eq("id", resolvedTenantId);
    }

    return NextResponse.redirect(`${origin}${returnTo}?youtube=connected`);
  } catch (err: any) {
    return NextResponse.redirect(
      `${origin}${returnTo}?youtube_error=${encodeURIComponent(
        err?.message || "YouTube connection failed."
      )}`
    );
  }
}