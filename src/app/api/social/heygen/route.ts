import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  buildTemplateScript,
  canGenerateVerifiedClientVideo,
  type VideoAspectRatio,
  type VideoLanguage,
  type VideoTemplateId,
  type VideoTemplateVariables,
} from "@/lib/heygenTemplates";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEYGEN_BASE = "https://api.heygen.com/v3";
const FALLBACK_PUBLIC_VOICE_EN = "83548de556df48ba8c09c42a57c51d85";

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
  if (withoutUrlsAndTags.length <= 520) return withoutUrlsAndTags;

  const sliced = withoutUrlsAndTags.slice(0, 520);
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
  language: VideoLanguage,
  preferredVoiceId?: string
): Promise<{ voiceId: string; mode: string }> {
  if (preferredVoiceId) {
    return { voiceId: preferredVoiceId, mode: "custom" };
  }

  const headers = { "x-api-key": apiKey };

  // 1. Prefer the agent's own active cloned voice (HeyGen multilingual voices handle EN & ES automatically)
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

  // 2. Fallback to active public voice matching requested language (es or en)
  try {
    const pubRes = await fetch(
      `${HEYGEN_BASE}/models/audio/voices?type=public&language=${language}&limit=20`,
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

  return { voiceId: FALLBACK_PUBLIC_VOICE_EN, mode: "public" };
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = (process.env.HEYGEN_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "HeyGen is not connected yet. Add HEYGEN_API_KEY in Vercel -> Settings -> Environment Variables and redeploy.",
        },
        { status: 400 }
      );
    }

    const body = await req.json();
    const {
      tenantId,
      leadId = null,
      templateId = null,
      language = "en",
      aspectRatio = "9:16",
      variables = {},
      script = "",
      headshotUrl = "",
      title = "OperReach Social Video",
      voiceId: overrideVoiceId = "",
      captions = true,
      batchId = null,
    } = body as {
      tenantId?: string;
      leadId?: string | null;
      templateId?: VideoTemplateId | null;
      language?: VideoLanguage;
      aspectRatio?: VideoAspectRatio;
      variables?: VideoTemplateVariables;
      script?: string;
      headshotUrl?: string;
      title?: string;
      voiceId?: string;
      captions?: boolean;
      batchId?: string | null;
    };

    const lang: VideoLanguage = language === "es" ? "es" : "en";
    const ratio: VideoAspectRatio = aspectRatio === "16:9" ? "16:9" : "9:16";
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

    // Cost guardrail 1: Verified-client gate for any personalized 1:1 video
    const isClientVideo = templateId === "signed_client_welcome" || Boolean(leadId);
    if (isClientVideo) {
      if (!leadId) {
        return NextResponse.json(
          {
            error:
              "Personalized welcome videos require a verified, signed client record.",
          },
          { status: 400 }
        );
      }
      const { data: lead } = await supabase
        .from("leads")
        .select("*")
        .eq("id", leadId)
        .maybeSingle();

      const gate = canGenerateVerifiedClientVideo(lead);
      if (!gate.allowed) {
        return NextResponse.json({ error: gate.reason }, { status: 403 });
      }
    }

    // Cost guardrail 2: Monthly video cap per workspace (bypassed on unlimited founder account)
    let monthlyUsed = 0;
    const monthlyLimit = Number(tenant?.monthly_video_limit ?? 12);
    if (tenant && !tenant.is_unlimited) {
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      monthStart.setUTCHours(0, 0, 0, 0);

      const { count } = await supabase
        .from("social_video_jobs")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenant.id)
        .gte("created_at", monthStart.toISOString())
        .neq("status", "failed");

      monthlyUsed = count || 0;
      if (monthlyUsed >= monthlyLimit) {
        return NextResponse.json(
          {
            error: `Monthly video limit reached (${monthlyUsed}/${monthlyLimit}). Upgrade your plan or wait for next month's reset to keep costs controlled.`,
            code: "MONTHLY_VIDEO_LIMIT_REACHED",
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
            "No Agent Headshot connected. Upload a clear, front-facing portrait photo in Settings before generating videos.",
        },
        { status: 400 }
      );
    }

    // Build script from template if templateId provided and no custom override script
    let resolvedTitle = title;
    let resolvedCta = "";
    let rawScript = String(script || "").trim();

    if (templateId) {
      const built = buildTemplateScript(templateId, lang, {
        agentName: tenant?.agent_name || "",
        brokerageName: tenant?.brokerage || tenant?.name || "",
        ...variables,
      });
      if (!rawScript) rawScript = built.script;
      if (!title || title === "OperReach Social Video") resolvedTitle = built.title;
      resolvedCta = built.ctaText;
    }

    const spokenScript = cleanScriptForSpeech(rawScript);
    const preferredVoice = String(
      overrideVoiceId ||
        tenant?.heygen_voice_id ||
        tenant?.mainline_config?.heygen_voice_id ||
        process.env.HEYGEN_VOICE_ID ||
        ""
    ).trim();

    const chosenVoice = await resolveHeyGenVoice(apiKey, lang, preferredVoice);

    const primaryPayload: Record<string, any> = {
      type: "image",
      image: { type: "url", url: resolvedHeadshot },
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
      title: String(resolvedTitle || "OperReach Social Video").slice(0, 120),
      resolution: "1080p",
      aspect_ratio: ratio,
      caption: Boolean(captions),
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

    if (
      !genRes.ok &&
      (genRes.status === 400 || genRes.status === 422) &&
      !/face|image|credit|balance|quota|unauthorized/i.test(String(errMsg))
    ) {
      const minimalPayload = {
        type: "image",
        image: { type: "url", url: resolvedHeadshot },
        script: spokenScript,
        voice_id: chosenVoice.voiceId,
        title: String(resolvedTitle || "OperReach Social Video").slice(0, 120),
        resolution: "720p",
        aspect_ratio: ratio,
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

    // Record job in social_video_jobs (non-blocking if table not migrated yet)
    if (tenant?.id) {
      await supabase
        .from("social_video_jobs")
        .insert([
          {
            tenant_id: tenant.id,
            lead_id: leadId || null,
            template_id: templateId || "custom_talking_headshot",
            category: isClientVideo ? "verified_client" : "social",
            language: lang,
            aspect_ratio: ratio,
            title: resolvedTitle,
            script: spokenScript,
            cta_text: resolvedCta || null,
            heygen_video_id: videoId,
            status: "processing",
            batch_id: batchId || null,
          },
        ])
        .then(() => {}, () => {});
    }

    return NextResponse.json({
      success: true,
      videoId,
      voiceId: chosenVoice.voiceId,
      language: lang,
      aspectRatio: ratio,
      title: resolvedTitle,
      ctaText: resolvedCta,
      spokenScript,
      monthlyUsed: monthlyUsed + 1,
      monthlyLimit,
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
    const supabase = getAdminSupabase();

    if (rawStatus === "completed" && rawVideoUrl) {
      let finalUrl = rawVideoUrl;

      try {
        const mp4Res = await fetch(rawVideoUrl);
        if (mp4Res.ok) {
          const buf = Buffer.from(await mp4Res.arrayBuffer());
          if (buf.byteLength > 0 && buf.byteLength < 45 * 1024 * 1024) {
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

      await supabase
        .from("social_video_jobs")
        .update({
          status: "completed",
          video_url: finalUrl,
          thumbnail_url: detail.thumbnail_url || null,
          updated_at: new Date().toISOString(),
        })
        .eq("heygen_video_id", videoId)
        .then(() => {}, () => {});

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

      await supabase
        .from("social_video_jobs")
        .update({
          status: "failed",
          error_message: String(failReason),
          updated_at: new Date().toISOString(),
        })
        .eq("heygen_video_id", videoId)
        .then(() => {}, () => {});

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