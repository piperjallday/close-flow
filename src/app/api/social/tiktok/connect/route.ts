import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tenantId = searchParams.get("tenantId") || "";

  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  if (!clientKey) {
    return NextResponse.json(
      { error: "TIKTOK_CLIENT_KEY is missing in Vercel Environment Variables." },
      { status: 500 }
    );
  }

  const redirectUri =
    process.env.TIKTOK_REDIRECT_URI || `${origin}/api/social/tiktok/callback`;
  const csrfState = `${tenantId}:${Math.random().toString(36).slice(2)}`;

  const authUrl = new URL("https://www.tiktok.com/v2/auth/authorize/");
  authUrl.searchParams.set("client_key", clientKey);
  authUrl.searchParams.set("scope", "user.info.basic,video.upload,video.publish");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", csrfState);

  return NextResponse.redirect(authUrl.toString());
}
