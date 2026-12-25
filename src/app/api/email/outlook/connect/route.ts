import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const tenantId = req.nextUrl.searchParams.get("tenantId") || "";
  const clientId = process.env.MICROSOFT_CLIENT_ID;

  if (!clientId) {
    return NextResponse.redirect(`${origin}/settings?email_setup=outlook`);
  }

  const redirectUri = `${origin}/api/email/outlook/callback`;
  const authUrl = new URL(
    "https://login.microsoftonline.com/common/oauth2/v2.0/authorize"
  );
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_mode", "query");
  authUrl.searchParams.set(
    "scope",
    "openid profile email offline_access User.Read Mail.Send"
  );
  authUrl.searchParams.set("state", tenantId);

  return NextResponse.redirect(authUrl.toString());
}