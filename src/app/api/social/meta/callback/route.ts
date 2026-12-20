import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const GRAPH_VERSION = "v21.0";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createAdminClient(url, serviceKey);
  }
  return null;
}

function sanitizeReturnTo(raw: any): string {
  if (typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return "/ads";
}

async function subscribePageToLeadgen(
  pageId: string,
  pageAccessToken: string
): Promise<boolean> {
  try {
    const subBody = new URLSearchParams();
    subBody.set("subscribed_fields", "leadgen");
    subBody.set("access_token", pageAccessToken);

    const subRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
        pageId
      )}/subscribed_apps`,
      { method: "POST", body: subBody }
    );
    const subJson = await subRes.json();
    return Boolean(subRes.ok && subJson?.success);
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    req.nextUrl.origin;

  const rawState = req.nextUrl.searchParams.get("state");
  let tenantId = "";
  let stateNonce = "";
  let returnTo = "/ads";

  if (rawState) {
    try {
      const parsed = JSON.parse(
        Buffer.from(rawState, "base64url").toString("utf8")
      );
      tenantId = parsed.tenantId || "";
      stateNonce = parsed.nonce || "";
      returnTo = sanitizeReturnTo(parsed.returnTo);
    } catch {
      return NextResponse.redirect(
        `${origin}/ads?meta_error=${encodeURIComponent("Invalid OAuth state.")}`
      );
    }
  }

  const errorReason =
    req.nextUrl.searchParams.get("error_message") ||
    req.nextUrl.searchParams.get("error_description") ||
    req.nextUrl.searchParams.get("error");

  if (errorReason) {
    return NextResponse.redirect(
      `${origin}${returnTo}?meta_error=${encodeURIComponent(errorReason)}`
    );
  }

  const code = req.nextUrl.searchParams.get("code");
  const cookieNonce = req.cookies.get("operreach_meta_oauth_nonce")?.value;

  if (!code || !rawState) {
    return NextResponse.redirect(
      `${origin}${returnTo}?meta_error=${encodeURIComponent(
        "Missing authorization code from Facebook."
      )}`
    );
  }

  if (!cookieNonce || cookieNonce !== stateNonce || !tenantId) {
    return NextResponse.redirect(
      `${origin}${returnTo}?meta_error=${encodeURIComponent(
        "OAuth session expired or invalid. Please try connecting again."
      )}`
    );
  }

  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) {
    return NextResponse.redirect(
      `${origin}${returnTo}?meta_error=${encodeURIComponent(
        "META_APP_SECRET is still missing in Vercel Environment Variables."
      )}`
    );
  }

  const redirectUri = `${origin}/api/social/meta/callback`;

  try {
    const tokenUrl = new URL(
      `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`
    );
    tokenUrl.searchParams.set("client_id", appId);
    tokenUrl.searchParams.set("redirect_uri", redirectUri);
    tokenUrl.searchParams.set("client_secret", appSecret);
    tokenUrl.searchParams.set("code", code);

    const shortRes = await fetch(tokenUrl.toString());
    const shortData = await shortRes.json();
    if (!shortRes.ok || !shortData.access_token) {
      throw new Error(
        shortData?.error?.message || "Failed to exchange Meta OAuth code."
      );
    }

    let accessToken: string = shortData.access_token;
    let expiresInSec: number = Number(shortData.expires_in || 5184000);

    const longUrl = new URL(
      `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`
    );
    longUrl.searchParams.set("grant_type", "fb_exchange_token");
    longUrl.searchParams.set("client_id", appId);
    longUrl.searchParams.set("client_secret", appSecret);
    longUrl.searchParams.set("fb_exchange_token", accessToken);

    const longRes = await fetch(longUrl.toString());
    const longData = await longRes.json();
    if (longRes.ok && longData.access_token) {
      accessToken = longData.access_token;
      expiresInSec = Number(longData.expires_in || 5184000);
    }

    const meRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/me?fields=id,name&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const meData = await meRes.json();

    const [adAccountsRes, pagesRes] = await Promise.all([
      fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/adaccounts?fields=id,account_id,name,account_status&limit=25&access_token=${encodeURIComponent(
          accessToken
        )}`
      ),
      fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=25&access_token=${encodeURIComponent(
          accessToken
        )}`
      ),
    ]);

    const adAccountsJson = await adAccountsRes.json();
    const pagesJson = await pagesRes.json();

    const firstAdAccount = adAccountsJson?.data?.[0] || null;
    const firstPage = pagesJson?.data?.[0] || null;
    const firstIg = firstPage?.instagram_business_account || null;

    const expiresIso = new Date(
      Date.now() + expiresInSec * 1000
    ).toISOString();

    let leadgenSubscribed = false;
    if (firstPage?.id && firstPage?.access_token) {
      leadgenSubscribed = await subscribePageToLeadgen(
        firstPage.id,
        firstPage.access_token
      );
    }

    const updatePayload: Record<string, any> = {
      meta_access_token: accessToken,
      meta_token_expires_at: expiresIso,
      meta_user_id: meData?.id || null,
      meta_user_name: meData?.name || "Connected Facebook User",
      meta_leadgen_subscribed: leadgenSubscribed,
    };

    if (firstAdAccount?.account_id || firstAdAccount?.id) {
      updatePayload.meta_ad_account_id = String(
        firstAdAccount.account_id || firstAdAccount.id
      ).replace(/^act_/, "");
    }
    if (firstPage?.id) {
      updatePayload.meta_page_id = firstPage.id;
      updatePayload.meta_page_name = firstPage.name || null;
      updatePayload.meta_page_access_token = firstPage.access_token || null;
    }
    if (firstIg?.id) {
      updatePayload.meta_instagram_id = firstIg.id;
      updatePayload.meta_instagram_username = firstIg.username || null;
    }

    const adminDb = getSupabaseAdmin();
    const db = adminDb || (await createClient());

    const { error: dbErr } = await db
      .from("tenants")
      .update(updatePayload)
      .eq("id", tenantId);

    if (dbErr) {
      throw new Error(dbErr.message);
    }

    const res = NextResponse.redirect(`${origin}${returnTo}?meta=connected`);
    res.cookies.delete("operreach_meta_oauth_nonce");
    return res;
  } catch (err: any) {
    return NextResponse.redirect(
      `${origin}${returnTo}?meta_error=${encodeURIComponent(
        err?.message || "Facebook connection failed."
      )}`
    );
  }
}