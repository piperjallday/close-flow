import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEYGEN_BASE = "https://api.heygen.com/v3";
// Documented HeyGen public English voice fallback ("Nadine")
const FALLBACK_PUBLIC_VOICE_ID = "83548de556df48ba8c09c42a57c51d85";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

function cleanScriptForSpeech(raw: string): string {
  const withoutUrlsAndTags = raw
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/#[A-Za-z0-9_]+/g, "")
    .replace(/Listing courtesy of[^.\n]+\.?/gi, "")
    .replace(/[•|]/g, ", ")
    .replace(/\s+/g, " ")
    .trim();

  if (withoutUrlsAndTags.length < 8) {
    return "Hi there! Reach out anytime if you are thinking about buying, selling, or checking your home's updated value in today's market.";
  }

  // Cap around ~35 seconds of natural speech (~480 chars) on a clean sentence break
  if (withoutUrlsAndTags.length <= 480) {
    return withoutUrlsAndTags;
  }

  const sliced = withoutUrlsAndTags.slice(0, 480);
  const lastSentenceEnd = Math.max(
    sliced.lastIndexOf(". "),
    sliced.lastIndexOf("! "),
    sliced.lastIndexOf("? ")
  );
  return lastSentenceEnd > 180
    ? sliced.slice(0, lastSentenceEnd + 1).trim()
    : `${sliced.trim()}.`;
}

async function resolveHeyGenVoice(
  apiKey: string,
  preferredVoiceId?: string
): Promise<{ voiceId: string; mode: string }> {
  if (preferredVoiceId) {
    return { voiceId: preferredVoiceId, mode: "custom" };
  }

  const headers = { "x-api-key": apiKey };

  // 1. Prefer the agent's own active cloned/designed voice if they created one in HeyGen
  try {
    const privRes = await fetch(
      `${HEYGEN_BASE}/models/audio/voices?type=private&limit=10`,
      { headers, cache: "no-store" }
    );
    if (privRes.ok) {
      const privJson = await privRes.json().catch(() => ({}));
      const privList = Array.isArray(privJson?.data)
        ? privJson.data
        : Array.isArray(privJson?.data?.voices)
        ? privJson.data.voices
        : [];
      const activeClone = privList.find(
        (v: any) =>
          v?.voice_id &&
          (!v.status || String(v.status).toUpperCase() === "ACTIVE")
      );
      if (activeClone?.voice_id) {
        return {
          voiceId: String(activeClone.voice_id),
          mode: String(activeClone.mode || "instant"),
        };
      }
    }
  } catch {}

  // 2. Otherwise pick the top active English public voice
  try {
    const pubRes = await fetch(
      `${HEYGEN_BASE}/models/audio/voices?type=public&language=en&limit=20`,
      { headers, cache: "no-store" }
    );
    if (pubRes.ok) {
      const pubJson = await pubRes.json().catch(() => ({}));
      const pubList = Array.isArray(pubJson?.data)
        ? pubJson.data
        : Array.isArray(pubJson?.data?.voices)
        ? pubJson.data.voices
        : [];
      const activePublic = pubList.find(
        (v: any) =>
          v?.voice_id &&
          (!v.status || String(v.status).toUpperCase() === "ACTIVE")
      );
      if (activePublic?.voice_id) {
        return { voiceId: String(activePublic.voice_id), mode: "public" };
      }
    }
  } catch {}

  return { voiceId: FALLBACK_PUBLIC_VOICE_ID, mode: "public" };
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = (process.env.HEYGEN_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "HEYGEN_API_KEY is not configured in Vercel. Add it in Vercel -> Settings -> Environment Variables and redeploy.",
        },
        { status: 400 }
      );
    }

    const body = await req.json();
    const {
      tenantId,
      script = "",
      headshotUrl = "",
      title = "OperReach AI Talking Headshot",
      voiceId: overrideVoiceId = "",
    } = body;

    const supabase = getAdminSupabase();
    let tenant: any = null;

    if (tenantId) {
      const { data } = await supabase
        .from("tenants")
        .select("*")
        .eq("id", tenantId)
        .maybeSingle();
      tenant = data;
    }

    if (tenant) {
      const isUnlimited = Boolean(tenant.is_unlimited);
      const credits = Number(tenant.ai_video_credits || 0);
      if (!isUnlimited && credits <= 0) {
        return NextResponse.json(
          {
            error:
              "AI Talking-Headshot Video requires an unlimited founder workspace or AI Video Credits.",
          },
          { status: 402 }
        );
      }
    }

    const resolvedHeadshot = String(
      headshotUrl || tenant?.agent_headshot_url || ""
    ).trim();

    if (!/^https?:\/\//i.test(resolvedHeadshot)) {
      return NextResponse.json(
        {
          error:
            "Upload a clear, front-facing Agent Headshot (JPG or PNG) in Settings first so HeyGen has a portrait photo to animate.",
        },
        { status: 400 }
      );
    }

    const spokenScript = cleanScriptForSpeech(String(script || ""));
    const preferredVoice = String(
      overrideVoiceId ||
        tenant?.heygen_voice_id ||
        tenant?.mainline_config?.heygen_voice_id ||
        process.env.HEYGEN_VOICE_ID ||
        ""
    ).trim();

    const chosenVoice = await resolveHeyGenVoice(apiKey, preferredVoice);

    const primaryPayload: Record<string, any> = {
      type: "image",
      image: {
        type: "url",
        url: resolvedHeadshot,
      },
      script: spokenScript,
      voice_id: chosenVoice.voiceId,
      voice_settings: {
        speed: 1.0,
        engine_settings:
          chosenVoice.mode === "professional"
            ? { engine_type: "heygen_voice" }
            : {
                engine_type: "heygen_voice",
                model: "heygen-voice-1",
                expressiveness: 0.5,
              },
      },
      title: String(title || "OperReach Social Video").slice(0, 120),
      resolution: "1080p",
      aspect_ratio: "9:16",
      expressiveness: "medium",
    };

    let genRes = await fetch(`${HEYGEN_BASE}/videos`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(primaryPayload),
    });

    let genJson = await genRes.json().catch(() => ({}));
    let errMsg =
      genJson?.error?.message ||
      (typeof genJson?.error === "string" ? genJson.error : "") ||
      genJson?.message ||
      "";

    // Fallback to default voice/resolution settings if v3 rejects optional engine/tier params (not face/image errors)
    if (
      !genRes.ok &&
      (genRes.status === 400 || genRes.status === 422) &&
      !/face|image|credit|balance|quota|unauthorized/i.test(String(errMsg))
    ) {
      const minimalPayload = {
        type: "image",
        image: {
          type: "url",
          url: resolvedHeadshot,
        },
        script: spokenScript,
        voice_id: chosenVoice.voiceId,
        title: String(title || "OperReach Social Video").slice(0, 120),
        resolution: "720p",
        aspect_ratio: "9:16",
      };

      genRes = await fetch(`${HEYGEN_BASE}/videos`, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(minimalPayload),
      });
      genJson = await genRes.json().catch(() => ({}));
      errMsg =
        genJson?.error?.message ||
        (typeof genJson?.error === "string" ? genJson.error : "") ||
        genJson?.message ||
        "";
    }

    const videoId =
      genJson?.data?.video_id ||
      genJson?.data?.id ||
      genJson?.video_id ||
      "";

    if (!genRes.ok || !videoId) {
      return NextResponse.json(
        {
          error:
            errMsg ||
            `HeyGen v3 video creation failed (HTTP ${genRes.status}). Check your headshot portrait and API wallet balance.`,
        },
        { status: genRes.status >= 400 ? genRes.status : 500 }
      );
    }

    if (
      tenant &&
      !tenant.is_unlimited &&
      Number(tenant.ai_video_credits || 0) > 0
    ) {
      await supabase
        .from("tenants")
        .update({
          ai_video_credits: Math.max(0, Number(tenant.ai_video_credits) - 1),
        })
        .eq("id", tenant.id);
    }

    return NextResponse.json({
      success: true,
      videoId,
      voiceId: chosenVoice.voiceId,
      spokenScript,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "HeyGen video request failed." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const apiKey = (process.env.HEYGEN_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "HEYGEN_API_KEY is missing." },
        { status: 400 }
      );
    }

    const videoId = (req.nextUrl.searchParams.get("videoId") || "").trim();
    if (!videoId) {
      return NextResponse.json(
        { error: "videoId query parameter is required." },
        { status: 400 }
      );
    }

    const pollRes = await fetch(
      `${HEYGEN_BASE}/videos/${encodeURIComponent(videoId)}`,
      {
        headers: { "x-api-key": apiKey },
        cache: "no-store",
      }
    );

    const pollJson = await pollRes.json().catch(() => ({}));
    if (!pollRes.ok) {
      const msg =
        pollJson?.error?.message ||
        pollJson?.message ||
        `HeyGen status check returned HTTP ${pollRes.status}`;
      return NextResponse.json({ status: "failed", error: msg }, { status: 200 });
    }

    const detail = pollJson?.data || pollJson || {};
    const rawStatus = String(detail.status || "processing").toLowerCase();
    const rawVideoUrl = String(detail.video_url || "").trim();

    if (rawStatus === "completed" && rawVideoUrl) {
      let finalUrl = rawVideoUrl;

      // Mirror completed MP4 into Supabase Storage so the link stays permanent for multi-day social reposts
      try {
        const mp4Res = await fetch(rawVideoUrl);
        if (mp4Res.ok) {
          const buf = Buffer.from(await mp4Res.arrayBuffer());
          if (buf.byteLength > 0 && buf.byteLength < 45 * 1024 * 1024) {
            const supabase = getAdminSupabase();
            const safeId = videoId.replace(/[^A-Za-z0-9_-]/g, "");
            const storagePath = `heygen/${safeId}.mp4`;
            const { error: upErr } = await supabase.storage
              .from("branding")
              .upload(storagePath, buf, {
                contentType: "video/mp4",
                cacheControl: "31536000",
                upsert: true,
              });
            if (!upErr) {
              const { data: pub } = supabase.storage
                .from("branding")
                .getPublicUrl(storagePath);
              if (pub?.publicUrl) finalUrl = pub.publicUrl;
            }
          }
        }
      } catch {}

      return NextResponse.json({
        status: "completed",
        videoUrl: finalUrl,
        thumbnailUrl: detail.thumbnail_url || null,
        duration: detail.duration || null,
      });
    }

    if (rawStatus === "failed" || rawStatus === "cancelled") {
      const failReason =
        detail?.error?.message ||
        (typeof detail?.error === "string" ? detail.error : "") ||
        detail?.failure_reason ||
        "HeyGen video rendering failed.";
      return NextResponse.json({
        status: "failed",
        error: String(failReason),
      });
    }

    return NextResponse.json({
      status: "processing",
      heygenStatus: rawStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { status: "failed", error: err?.message || "Failed to poll HeyGen status." },
      { status: 500 }
    );
  }
}