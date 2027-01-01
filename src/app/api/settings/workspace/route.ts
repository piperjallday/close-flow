import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { tenantId, updates } = body;

    if (!tenantId || !updates) {
      return NextResponse.json(
        { error: "tenantId and updates are required." },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();

    // Build payload dynamically so partial saves (like headshot upload) never wipe other fields
    const payload: Record<string, any> = {};

    if ("name" in updates && updates.name) {
      payload.name = updates.name;
      payload.brokerage = updates.name;
    }
    if ("agent_name" in updates) {
      payload.agent_name = updates.agent_name?.trim() || null;
    }
    if ("agent_slogan" in updates || "licensed_states" in updates) {
      const { data: curRow } = await supabase
        .from("tenants")
        .select("mainline_config")
        .eq("id", tenantId)
        .maybeSingle();
      const curCfg = ((curRow?.mainline_config || {}) as Record<string, any>);
      payload.mainline_config = { ...curCfg };
      if ("agent_slogan" in updates) {
        payload.mainline_config.agent_slogan = String(
          updates.agent_slogan || ""
        ).trim();
      }
      if ("licensed_states" in updates) {
        // Licensed-state guardrail config: array of 2-letter state codes.
        // Empty array = guardrail off (no blocking), the pre-existing behavior.
        const { normalizeLicensedStates } = await import(
          "@/lib/licensedStateGuard"
        );
        payload.mainline_config.licensed_states = normalizeLicensedStates(
          updates.licensed_states
        );
      }
    }
    if ("agent_headshot_url" in updates) {
      payload.agent_headshot_url = updates.agent_headshot_url?.trim() || null;
    }
    if ("brokerage_logo_url" in updates) {
      payload.brokerage_logo_url = updates.brokerage_logo_url?.trim() || null;
    }
    if ("theme_mode" in updates) {
      payload.theme_mode = updates.theme_mode || "dark";
    }
    if ("brand_color" in updates) {
      payload.brand_color = updates.brand_color || "#22c55e";
    }
    if ("ai_opening_script" in updates) {
      payload.ai_opening_script = updates.ai_opening_script ?? null;
    }
    if ("social_facebook_url" in updates) {
      payload.social_facebook_url = updates.social_facebook_url || null;
    }
    if ("social_x_url" in updates) {
      payload.social_x_url = updates.social_x_url || null;
    }
    if ("social_instagram_url" in updates) {
      payload.social_instagram_url = updates.social_instagram_url || null;
    }
    if ("social_youtube_url" in updates) {
      payload.social_youtube_url = updates.social_youtube_url || null;
    }
    if ("social_linkedin_url" in updates) {
      payload.social_linkedin_url = updates.social_linkedin_url || null;
    }
    if ("social_tiktok_url" in updates) {
      payload.social_tiktok_url = updates.social_tiktok_url || null;
    }
    if ("meta_page_id" in updates && updates.meta_page_id) {
      payload.meta_page_id = updates.meta_page_id;
    }
    if ("meta_access_token" in updates && updates.meta_access_token) {
      payload.meta_access_token = updates.meta_access_token;
    }
    if ("linkedin_access_token" in updates) {
      payload.linkedin_access_token = updates.linkedin_access_token || null;
    }
    if ("tiktok_access_token" in updates) {
      payload.tiktok_access_token = updates.tiktok_access_token || null;
    }
    if ("social_webhook_url" in updates) {
      payload.social_webhook_url = updates.social_webhook_url || null;
    }

    const { data, error } = await supabase
      .from("tenants")
      .update(payload)
      .eq("id", tenantId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, tenant: data });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Failed to save workspace settings";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// Brokerage Logo & High-Res Agent Headshot Upload Handler
export async function PUT(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const tenantId = String(formData.get("tenantId") || "").trim();
    const assetType = String(formData.get("assetType") || "logo").trim();

    if (!file || !tenantId) {
      return NextResponse.json(
        { error: "File and tenantId are required." },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();
    const ext = file.name.split(".").pop()?.toLowerCase() || "png";
    const prefix = assetType === "headshot" ? "agent-headshot" : "brokerage-logo";
    const filePath = `${tenantId}/${prefix}-${Date.now()}.${ext}`;
    const arrayBuffer = await file.arrayBuffer();

    const { error: uploadErr } = await supabase.storage
      .from("branding")
      .upload(filePath, Buffer.from(arrayBuffer), {
        contentType: file.type || "image/png",
        cacheControl: "31536000",
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 400 });
    }

    const { data: pub } = supabase.storage
      .from("branding")
      .getPublicUrl(filePath);

    const publicUrl = pub.publicUrl;

    if (assetType === "headshot") {
      await supabase
        .from("tenants")
        .update({ agent_headshot_url: publicUrl })
        .eq("id", tenantId);

      return NextResponse.json({
        success: true,
        headshotUrl: publicUrl,
        logoUrl: publicUrl,
      });
    }

    await supabase
      .from("tenants")
      .update({ brokerage_logo_url: publicUrl })
      .eq("id", tenantId);

    return NextResponse.json({ success: true, logoUrl: publicUrl });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Asset upload failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}