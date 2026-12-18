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

  const clientKey = process.env.TIKTOK_CLIENT_KEY || "";
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET || "";
  const redirectUri =
    process.env.TIKTOK_REDIRECT_URI || `${origin}/api/social/tiktok/callback`;

  try {
    const tokenRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = await tokenRes.json();
    const accessToken = tokenData?.access_token;

    if (!tokenRes.ok || !accessToken) {
      const msg =
        tokenData?.error_description || tokenData?.error || "token_exchange_failed";
      return NextResponse.redirect(
        `${origin}/settings?tiktok_error=${encodeURIComponent(msg)}`
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    if (tenantId) {
      await supabase
        .from("tenants")
        .update({ tiktok_access_token: accessToken })
        .eq("id", tenantId);
    } else {
      const { data: firstTenant } = await supabase
        .from("tenants")
        .select("id")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (firstTenant?.id) {
        await supabase
          .from("tenants")
          .update({ tiktok_access_token: accessToken })
          .eq("id", firstTenant.id);
      }
    }

    return NextResponse.redirect(`${origin}/settings?tiktok=connected`);
  } catch {
    return NextResponse.redirect(`${origin}/settings?tiktok_error=network_failure`);
  }
}
