import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const GRAPH_VERSION = "v21.0";

async function resolveAuthenticatedTenant() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Unauthorized", status: 401 };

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

  if (!tenantId) return { error: "Workspace not found", status: 404 };

  const adminDb =
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY
        )
      : supabase;

  const { data: tenant } = await adminDb
    .from("tenants")
    .select("*")
    .eq("id", tenantId)
    .maybeSingle();

  return { tenantId, tenant, db: adminDb };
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

export async function GET() {
  const ctx = await resolveAuthenticatedTenant();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const { tenant } = ctx;
  const token = tenant?.meta_access_token;

  if (!token) {
    return NextResponse.json({
      connected: false,
      leadgenSubscribed: false,
      adAccounts: [],
      pages: [],
      instagramAccounts: [],
      selected: null,
    });
  }

  try {
    const [adRes, pageRes] = await Promise.all([
      fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/adaccounts?fields=id,account_id,name,account_status,currency&limit=50&access_token=${encodeURIComponent(
          token
        )}`
      ),
      fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50&access_token=${encodeURIComponent(
          token
        )}`
      ),
    ]);

    const adJson = await adRes.json();
    const pageJson = await pageRes.json();

    if (adJson?.error?.code === 190 || pageJson?.error?.code === 190) {
      return NextResponse.json({
        connected: false,
        tokenExpired: true,
        leadgenSubscribed: false,
        error: "Facebook session expired. Please reconnect your account.",
        adAccounts: [],
        pages: [],
        instagramAccounts: [],
      });
    }

    const adAccounts = (adJson?.data || []).map((a: any) => ({
      id: String(a.account_id || a.id).replace(/^act_/, ""),
      actId: a.id,
      name: a.name || a.account_id,
      status: a.account_status,
      currency: a.currency || "USD",
    }));

    const pages = (pageJson?.data || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      instagram: p.instagram_business_account
        ? {
            id: p.instagram_business_account.id,
            username: p.instagram_business_account.username,
          }
        : null,
    }));

    const instagramAccounts = pages
      .filter((p: any) => Boolean(p.instagram))
      .map((p: any) => ({
        id: p.instagram.id,
        username: p.instagram.username,
        pageId: p.id,
      }));

    return NextResponse.json({
      connected: true,
      leadgenSubscribed: Boolean(tenant.meta_leadgen_subscribed),
      userName: tenant.meta_user_name || "Connected Facebook Account",
      adAccounts,
      pages,
      instagramAccounts,
      selected: {
        adAccountId: tenant.meta_ad_account_id || "",
        pageId: tenant.meta_page_id || "",
        pageName: tenant.meta_page_name || "",
        instagramId: tenant.meta_instagram_id || "",
        instagramUsername: tenant.meta_instagram_username || "",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load Meta accounts." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const ctx = await resolveAuthenticatedTenant();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const { tenantId, tenant, db } = ctx;
  const body = await req.json();
  const cleanAdAccountId = String(body.adAccountId || "").replace(/^act_/, "");
  const pageId = String(body.pageId || "");
  const instagramId = String(body.instagramId || "");

  let pageName: string | null = body.pageName || null;
  let pageAccessToken: string | null = null;
  let instagramUsername: string | null = body.instagramUsername || null;

  // Refresh the matching Page access token so ad creatives & lead retrieval stay authorized
  if (tenant?.meta_access_token && pageId) {
    try {
      const pageRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50&access_token=${encodeURIComponent(
          tenant.meta_access_token
        )}`
      );
      const pageJson = await pageRes.json();
      const matched = (pageJson?.data || []).find(
        (p: any) => p.id === pageId
      );
      if (matched) {
        pageName = matched.name || pageName;
        pageAccessToken = matched.access_token || null;
        if (
          instagramId &&
          matched.instagram_business_account?.id === instagramId
        ) {
          instagramUsername =
            matched.instagram_business_account.username || instagramUsername;
        }
      }
    } catch {
      // Fall back to user-submitted labels if Graph lookup fails
    }
  }

  // Auto-subscribe the selected Facebook Page to real-time leadgen webhooks
  const effectivePageToken =
    pageAccessToken ||
    (pageId === tenant?.meta_page_id ? tenant?.meta_page_access_token : null);

  let leadgenSubscribed = false;
  if (pageId && effectivePageToken) {
    leadgenSubscribed = await subscribePageToLeadgen(
      pageId,
      effectivePageToken
    );
  }

  const updates: Record<string, any> = {
    meta_ad_account_id: cleanAdAccountId || null,
    meta_page_id: pageId || null,
    meta_page_name: pageName,
    meta_instagram_id: instagramId || null,
    meta_instagram_username: instagramUsername,
    meta_leadgen_subscribed: leadgenSubscribed,
  };
  if (pageAccessToken) {
    updates.meta_page_access_token = pageAccessToken;
  }

  const { error } = await db
    .from("tenants")
    .update(updates)
    .eq("id", tenantId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    leadgenSubscribed,
  });
}

export async function DELETE() {
  const ctx = await resolveAuthenticatedTenant();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const { tenantId, db } = ctx;
  const { error } = await db
    .from("tenants")
    .update({
      meta_access_token: null,
      meta_token_expires_at: null,
      meta_user_id: null,
      meta_user_name: null,
      meta_ad_account_id: null,
      meta_page_id: null,
      meta_page_name: null,
      meta_page_access_token: null,
      meta_instagram_id: null,
      meta_instagram_username: null,
      meta_leadgen_subscribed: false,
    })
    .eq("id", tenantId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}