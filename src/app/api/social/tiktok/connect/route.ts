import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tenantId = searchParams.get("tenantId") || "";

  const rawKey = process.env.TIKTOK_CLIENT_KEY || "";
  const rawSecret = process.env.TIKTOK_CLIENT_SECRET || "";
  const clientKey = rawKey.trim().replace(/^["']|["']$/g, "");
  const clientSecret = rawSecret.trim().replace(/^["']|["']$/g, "");
  const redirectUri = (
    process.env.TIKTOK_REDIRECT_URI || `${origin}/api/social/tiktok/callback`
  )
    .trim()
    .replace(/^["']|["']$/g, "");

  // Safe diagnostic check: visit https://operreach.com/api/social/tiktok/connect?debug=1
  if (searchParams.get("debug") === "1") {
    return NextResponse.json({
      hasClientKey: Boolean(clientKey),
      clientKeyPreview: clientKey
        ? `${clientKey.slice(0, 4)}...${clientKey.slice(-4)}`
        : null,
      clientKeyLength: clientKey.length,
      hadKeyWhitespaceOrQuotes: rawKey !== clientKey,
      hasClientSecret: Boolean(clientSecret),
      clientSecretPreview: clientSecret
        ? `${clientSecret.slice(0, 3)}...${clientSecret.slice(-3)}`
        : null,
      clientSecretLength: clientSecret.length,
      hadSecretWhitespaceOrQuotes: rawSecret !== clientSecret,
      redirectUri,
      isProductionKeyStillLoaded: clientKey === "aw5afdpgxo454zqx",
    });
  }

  if (!clientKey) {
    return NextResponse.json(
      { error: "TIKTOK_CLIENT_KEY is missing in Vercel Environment Variables." },
      { status: 500 }
    );
  }

  // Only request scopes enabled by default (user.info.basic + video.upload);
  // pass ?direct=1 once Direct Post (video.publish) is toggled ON in Sandbox
  const scopes =
    searchParams.get("direct") === "1"
      ? "user.info.basic,video.upload,video.publish"
      : "user.info.basic,video.upload";

  const csrfState = `${tenantId}:${Math.random().toString(36).slice(2)}`;

  const authUrl = new URL("https://www.tiktok.com/v2/auth/authorize/");
  authUrl.searchParams.set("client_key", clientKey);
  authUrl.searchParams.set("scope", scopes);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", csrfState);

  return NextResponse.redirect(authUrl.toString());
}
