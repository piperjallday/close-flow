import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { tenantId, platform } = await request.json();
    if (!tenantId || !platform) {
      return NextResponse.json({ error: "tenantId and platform required" }, { status: 400 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: existing } = await supabase
      .from("tenants")
      .select("mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    const cfg = { ...((existing?.mainline_config || {}) as Record<string, any>) };
    const updates: Record<string, any> = {};

    if (platform === "tiktok") {
      updates.tiktok_access_token = null;
      delete cfg.tiktok_refresh_token;
      delete cfg.tiktok_token_expires_at;
      updates.mainline_config = cfg;
    } else if (platform === "linkedin") {
      updates.linkedin_access_token = null;
    } else if (platform === "youtube") {
      delete cfg.youtube_oauth;
      updates.mainline_config = cfg;
    } else if (platform === "meta" || platform === "facebook" || platform === "instagram") {
      updates.meta_access_token = null;
      updates.meta_page_access_token = null;
      updates.meta_page_id = null;
      updates.meta_page_name = null;
      updates.meta_instagram_id = null;
      updates.meta_instagram_username = null;
      updates.meta_user_name = null;
    } else {
      return NextResponse.json({ error: "Unsupported platform" }, { status: 400 });
    }

    const { error } = await supabase.from("tenants").update(updates).eq("id", tenantId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, disconnected: platform });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Disconnect failed" }, { status: 500 });
  }
}