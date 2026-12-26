import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEYGEN_BASE = "https://api.heygen.com/v3";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

// GET /api/social/heygen/digital-twin?tenantId=... -> Check saved Digital Twin & poll HeyGen status
export async function GET(req: NextRequest) {
  try {
    const tenantId = (req.nextUrl.searchParams.get("tenantId") || "").trim();
    if (!tenantId) {
      return NextResponse.json({ error: "tenantId is required." }, { status: 400 });
    }

    const supabase = getAdminSupabase();
    const { data: tenant } = await supabase
      .from("tenants")
      .select("id, agent_name, mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    const cfg = (tenant?.mainline_config || {}) as Record<string, any>;
    const savedAvatarId = String(cfg.heygen_avatar_id || "").trim();
    const savedVoiceId = String(cfg.heygen_voice_id || "").trim();
    let status = String(cfg.heygen_avatar_status || (savedAvatarId ? "completed" : "not_created"));
    let errorMessage = cfg.heygen_avatar_error || null;

    const apiKey = (process.env.HEYGEN_API_KEY || "").trim();

    // If we have a pending/processing avatar ID, poll HeyGen v3 for latest status
    if (apiKey && savedAvatarId && status !== "completed" && status !== "failed") {
      try {
        const res = await fetch(
          `${HEYGEN_BASE}/avatars/${encodeURIComponent(savedAvatarId)}`,
          { headers: { "x-api-key": apiKey }, cache: "no-store" }
        );
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          const detail = json?.data || json || {};
          const rawStatus = String(detail.status || "").toLowerCase();
          if (rawStatus === "completed" || rawStatus === "active" || rawStatus === "ready") {
            status = "completed";
            const detectedVoice = String(detail.default_voice_id || detail.voice_id || savedVoiceId || "").trim();
            await supabase
              .from("tenants")
              .update({
                mainline_config: {
                  ...cfg,
                  heygen_avatar_id: savedAvatarId,
                  heygen_avatar_status: "completed",
                  heygen_avatar_error: null,
                  ...(detectedVoice ? { heygen_voice_id: detectedVoice } : {}),
                },
              })
              .eq("id", tenantId);
          } else if (rawStatus === "failed" || rawStatus === "rejected") {
            status = "failed";
            errorMessage = detail.error?.message || detail.failure_reason || "Digital Twin training failed.";
            await supabase
              .from("tenants")
              .update({
                mainline_config: {
                  ...cfg,
                  heygen_avatar_status: "failed",
                  heygen_avatar_error: errorMessage,
                },
              })
              .eq("id", tenantId);
          }
        }
      } catch {}
    }

    return NextResponse.json({
      avatarId: savedAvatarId || null,
      voiceId: savedVoiceId || null,
      status,
      error: errorMessage,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to check Digital Twin status." },
      { status: 500 }
    );
  }
}

// POST /api/social/heygen/digital-twin -> Submit training footage + consent clip to HeyGen POST /v3/avatars
export async function POST(req: NextRequest) {
  try {
    const apiKey = (process.env.HEYGEN_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "HEYGEN_API_KEY is not configured in Vercel." },
        { status: 400 }
      );
    }

    const body = await req.json();
    const {
      tenantId,
      avatarName = "",
      trainingVideoUrl = "",
      consentVideoUrl = "",
    } = body as {
      tenantId?: string;
      avatarName?: string;
      trainingVideoUrl?: string;
      consentVideoUrl?: string;
    };

    if (!tenantId) {
      return NextResponse.json({ error: "tenantId is required." }, { status: 400 });
    }
    if (!/^https?:\/\//i.test(trainingVideoUrl) || !/^https?:\/\//i.test(consentVideoUrl)) {
      return NextResponse.json(
        { error: "Both a training video URL and a verbal consent video URL are required." },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();
    const { data: tenant } = await supabase
      .from("tenants")
      .select("id, agent_name, name, mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    const resolvedName =
      avatarName.trim() ||
      `${tenant?.agent_name || tenant?.name || "OperReach Agent"} Digital Twin`;

    // Submit to HeyGen v3 Create Avatar (Digital Twin from video footage)
    const payload = {
      type: "digital_twin",
      name: resolvedName.slice(0, 80),
      training_footage: {
        type: "url",
        url: trainingVideoUrl.trim(),
      },
      consent_statement: {
        type: "url",
        url: consentVideoUrl.trim(),
      },
    };

    let res = await fetch(`${HEYGEN_BASE}/avatars`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    let json = await res.json().catch(() => ({}));

    // Fallback to flat URL field names if HeyGen v3 expects training_footage_url / video_consent_url
    if (!res.ok && (res.status === 400 || res.status === 422)) {
      res = await fetch(`${HEYGEN_BASE}/avatars`, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type: "digital_twin",
          avatar_name: resolvedName.slice(0, 80),
          training_footage_url: trainingVideoUrl.trim(),
          video_consent_url: consentVideoUrl.trim(),
        }),
      });
      json = await res.json().catch(() => ({}));
    }

    const avatarId =
      json?.data?.avatar_id || json?.data?.id || json?.avatar_id || json?.id || "";

    if (!res.ok || !avatarId) {
      const detailStr = Array.isArray(json?.detail)
        ? json.detail.map((d: any) => `${(d?.loc || []).join(".")}: ${d?.msg || ""}`).join("; ")
        : typeof json?.detail === "string"
        ? json.detail
        : "";
      const errMsg =
        json?.error?.message ||
        (typeof json?.error === "string" ? json.error : "") ||
        detailStr ||
        json?.message ||
        `HeyGen Digital Twin creation failed (HTTP ${res.status}).`;
      return NextResponse.json(
        { error: errMsg },
        { status: res.status >= 400 ? res.status : 500 }
      );
    }

    const cfg = (tenant?.mainline_config || {}) as Record<string, any>;
    await supabase
      .from("tenants")
      .update({
        mainline_config: {
          ...cfg,
          heygen_avatar_id: avatarId,
          heygen_avatar_status: "processing",
          heygen_avatar_error: null,
          heygen_training_url: trainingVideoUrl.trim(),
        },
      })
      .eq("id", tenantId);

    return NextResponse.json({
      success: true,
      avatarId,
      status: "processing",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to submit Digital Twin." },
      { status: 500 }
    );
  }
}

// PATCH /api/social/heygen/digital-twin -> Save a workspace-specific HeyGen Avatar ID (no hardcoded env var)
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const tenantId = String(body?.tenantId || "").trim();
    const avatarId = String(body?.avatarId || "").trim();

    if (!tenantId || !avatarId) {
      return NextResponse.json(
        { error: "tenantId and avatarId are required." },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();
    const { data: tenant } = await supabase
      .from("tenants")
      .select("id, mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    if (!tenant) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    const cfg = (tenant.mainline_config || {}) as Record<string, any>;
    const { error: updateErr } = await supabase
      .from("tenants")
      .update({
        mainline_config: {
          ...cfg,
          heygen_avatar_id: avatarId,
          heygen_avatar_status: "completed",
          heygen_avatar_error: null,
        },
      })
      .eq("id", tenantId);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      avatarId,
      status: "completed",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save Avatar ID." },
      { status: 500 }
    );
  }
}