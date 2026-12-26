import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function sanitizeReturnTo(raw: string | null): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return "/settings";
}

export async function GET(req: NextRequest) {
  const origin =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    req.nextUrl.origin;

  const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get("returnTo"));
  const clientId = process.env.LINKEDIN_CLIENT_ID;

  if (!clientId) {
    return NextResponse.redirect(
      `${origin}${returnTo}?linkedin_error=${encodeURIComponent(
        "Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET to Vercel Environment Variables and redeploy."
      )}`
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${origin}/login`);
  }

  let tenantId = req.nextUrl.searchParams.get("tenantId") || "";
  if (!tenantId) {
    const { data: byId } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("id", user.id)
      .maybeSingle();
    tenantId = byId?.tenant_id || "";
  }
  if (!tenantId && user.email) {
    const { data: byEmail } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || "";
  }

  if (!tenantId) {
    return NextResponse.redirect(
      `${origin}${returnTo}?linkedin_error=${encodeURIComponent(
        "Could not resolve workspace tenant."
      )}`
    );
  }

  const nonce = crypto.randomUUID();
  const statePayload = Buffer.from(
    JSON.stringify({ tenantId, nonce, returnTo })
  ).toString("base64url");

  const redirectUri = `${origin}/api/social/linkedin/callback`;
  const scopes = ["openid", "profile", "email", "w_member_social"].join(" ");

  const authUrl = new URL("https://www.linkedin.com/oauth/v2/authorization");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", statePayload);
  authUrl.searchParams.set("scope", scopes);

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set("operreach_linkedin_oauth_nonce", nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}