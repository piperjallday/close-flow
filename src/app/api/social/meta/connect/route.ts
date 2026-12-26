import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const GRAPH_VERSION = "v21.0";

function sanitizeReturnTo(raw: string | null): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return "/ads";
}

export async function GET(req: NextRequest) {
  const appId = process.env.META_APP_ID;
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    req.nextUrl.origin;
  const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get("returnTo"));

  if (!appId) {
    return NextResponse.redirect(
      `${origin}${returnTo}?meta_error=${encodeURIComponent(
        "Add META_APP_ID (your numeric Meta App ID) to Vercel Environment Variables and redeploy."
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

  let tenantId = "";
  const { data: byId } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  tenantId = byId?.tenant_id || "";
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
      `${origin}${returnTo}?meta_error=${encodeURIComponent(
        "Could not resolve workspace tenant."
      )}`
    );
  }

  const nonce = crypto.randomUUID();
  const statePayload = Buffer.from(
    JSON.stringify({ tenantId, nonce, returnTo })
  ).toString("base64url");

  const redirectUri = `${origin}/api/social/meta/callback`;
  const scopes = [
    "ads_management",
    "ads_read",
    "business_management",
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_posts",
    "pages_manage_metadata",
    "pages_manage_ads",
    "leads_retrieval",
    "instagram_basic",
    "instagram_content_publish",
  ].join(",");

  const authUrl = new URL(
    `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`
  );
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", statePayload);
  authUrl.searchParams.set("scope", scopes);
  authUrl.searchParams.set("response_type", "code");

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set("operreach_meta_oauth_nonce", nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}