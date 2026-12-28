import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state") || "";
  const error = searchParams.get("error");
  const tenantId = state.split(":")[0] || "";

  if (error || !code) {
    return NextResponse.redirect(
      `${origin}/settings?tiktok_error=${encodeURIComponent(error || "missing_code")}`
    );
  }

  const clientKey = (process.env.TIKTOK_CLIENT_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const clientSecret = (process.env.TIKTOK_CLIENT_SECRET || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const redirectUri = (
    process.env.TIKTOK_REDIRECT_URI || `${origin}/api/social/tiktok/callback`
  )
    .trim()
    .replace(/^["']|["']$/g, "");

  try {
    const body = new URLSearchParams();
    body.set("client_key", clientKey);
    body.set("client_secret", clientSecret);
    body.set("code", code);
    body.set("grant_type", "authorization_code");
    body.set("redirect_uri", redirectUri);

    const tokenRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Cache-Control": "no-cache",
      },
      body: body.toString(),
    });

    const tokenData = await tokenRes.json();
    const payload = tokenData?.data?.access_token ? tokenData.data : tokenData;
    const accessToken = String(payload?.access_token || "").trim();
    const refreshToken = String(payload?.refresh_token || "").trim();

    if (!tokenRes.ok || !accessToken) {
      const msg =
        tokenData?.error_description ||
        tokenData?.message ||
        tokenData?.error ||
        "token_exchange_failed";
      const keyHint = clientKey ? ` [key:${clientKey.slice(0, 4)}..${clientKey.slice(-3)} len:${clientSecret.length}]` : " [missing_key]";
      return NextResponse.redirect(
        `${origin}/settings?tiktok_error=${encodeURIComponent(msg + keyHint)}`
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    let targetTenantId = tenantId;
    if (!targetTenantId) {
      const { data: firstTenant } = await supabase
        .from("tenants")
        .select("id")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      targetTenantId = firstTenant?.id || "";
    }

    if (targetTenantId) {
      const { data: existing } = await supabase
        .from("tenants")
        .select("mainline_config")
        .eq("id", targetTenantId)
        .maybeSingle();
      const cfg = (existing?.mainline_config || {}) as Record<string, any>;
      const expiresInSec = Number(payload?.expires_in || 86400);

      await supabase
        .from("tenants")
        .update({
          tiktok_access_token: accessToken,
          mainline_config: {
            ...cfg,
            tiktok_refresh_token: refreshToken || cfg.tiktok_refresh_token || null,
            tiktok_scope: payload?.scope || null,
            tiktok_token_expires_at: Date.now() + expiresInSec * 1000,
          },
        })
        .eq("id", targetTenantId);
    }

    return NextResponse.redirect(`${origin}/settings?tiktok=connected`);
  } catch {
    return NextResponse.redirect(`${origin}/settings?tiktok_error=network_failure`);
  }
}
