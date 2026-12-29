import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function GET(request: NextRequest) {
  try {
    const tenantId = (request.nextUrl.searchParams.get("tenantId") || "").trim();
    if (!tenantId) {
      return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: tenant } = await supabase
      .from("tenants")
      .select("tiktok_access_token, mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    let token = String(tenant?.tiktok_access_token || "").trim().replace(/^["']|["']$/g, "");
    if (!token) {
      return NextResponse.json({ connected: false, error: "TikTok not connected" }, { status: 200 });
    }

    const cfg = (tenant?.mainline_config || {}) as Record<string, any>;
    const ttRefresh = String(cfg.tiktok_refresh_token || "").trim().replace(/^["']|["']$/g, "");

    const queryCreator = async (activeToken: string) => {
      const r = await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${activeToken}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
        cache: "no-store",
      }).catch(() => null);
      return r ? await r.json().catch(() => ({})) : {};
    };

    let data = await queryCreator(token);

    if (String(data?.error?.code || "") === "access_token_invalid" && ttRefresh) {
      const clientKey = (process.env.TIKTOK_CLIENT_KEY || "").trim();
      const clientSecret = (process.env.TIKTOK_CLIENT_SECRET || "").trim();
      if (clientKey && clientSecret) {
        const rb = new URLSearchParams({
          client_key: clientKey,
          client_secret: clientSecret,
          grant_type: "refresh_token",
          refresh_token: ttRefresh,
        });
        const rr = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: rb.toString(),
        }).catch(() => null);
        const rj = rr ? await rr.json().catch(() => ({})) : {};
        const rp = rj?.data?.access_token ? rj.data : rj;
        if (rp?.access_token) {
          token = String(rp.access_token).trim();
          await supabase
            .from("tenants")
            .update({
              tiktok_access_token: token,
              mainline_config: {
                ...cfg,
                tiktok_refresh_token: rp.refresh_token || ttRefresh,
                tiktok_token_expires_at: Date.now() + Number(rp.expires_in || 86400) * 1000,
              },
            })
            .eq("id", tenantId);
          data = await queryCreator(token);
        }
      }
    }

    const info = data?.data || {};
    return NextResponse.json({
      connected: true,
      creator_nickname: info.creator_nickname || info.creator_username || "Connected TikTok Creator",
      creator_username: info.creator_username || "",
      creator_avatar_url: info.creator_avatar_url || "",
      privacy_level_options: Array.isArray(info.privacy_level_options) && info.privacy_level_options.length > 0
        ? info.privacy_level_options
        : ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"],
      comment_disabled: Boolean(info.comment_disabled),
      duet_disabled: Boolean(info.duet_disabled),
      stitch_disabled: Boolean(info.stitch_disabled),
      max_video_post_duration_sec: Number(info.max_video_post_duration_sec || 600),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Creator info error" }, { status: 500 });
  }
}