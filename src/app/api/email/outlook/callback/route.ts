import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const code = req.nextUrl.searchParams.get("code");
  const tenantId = req.nextUrl.searchParams.get("state") || "";
  const clientId = process.env.MICROSOFT_CLIENT_ID;
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET;

  if (!code || !tenantId || !clientId || !clientSecret) {
    return NextResponse.redirect(`${origin}/settings?email_setup=outlook`);
  }

  try {
    const tokenRes = await fetch(
      "https://login.microsoftonline.com/common/oauth2/v2.0/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: `${origin}/api/email/outlook/callback`,
          grant_type: "authorization_code",
        }),
      }
    );
    const tokens = await tokenRes.json();
    if (!tokenRes.ok || !tokens.access_token) {
      return NextResponse.redirect(`${origin}/settings?email_setup=outlook`);
    }

    const meRes = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const me = await meRes.json();
    const userEmail = String(me.mail || me.userPrincipalName || "").trim();

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: current } = await supabase
      .from("tenants")
      .select("mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    await supabase
      .from("tenants")
      .update({
        mainline_config: {
          ...(current?.mainline_config || {}),
          connected_email: {
            provider: "outlook",
            email: userEmail,
            from_name: me.displayName || userEmail,
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token || null,
            expires_at: Date.now() + Number(tokens.expires_in || 3600) * 1000,
            connected_at: new Date().toISOString(),
          },
        },
      })
      .eq("id", tenantId);

    return NextResponse.redirect(
      `${origin}/settings?email_connected=${encodeURIComponent(userEmail)}`
    );
  } catch {
    return NextResponse.redirect(`${origin}/settings?email_setup=outlook`);
  }
}