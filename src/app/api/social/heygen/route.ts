import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function getDefaultVoiceId(apiKey: string): Promise<string> {
  if (process.env.HEYGEN_DEFAULT_VOICE_ID) {
    return process.env.HEYGEN_DEFAULT_VOICE_ID;
  }
  const res = await fetch("[https://api.heygen.com/v3/models/audio/voices](https://api.heygen.com/v3/models/audio/voices)", {
    headers: { "x-api-key": apiKey },
  });
  const data = await res.json().catch(() => ({}));
  const list = data?.data?.voices || data?.voices || data?.data || [];
  const english = list.find((v: any) =>
    String(v?.language || "").toLowerCase().includes("english")
  );
  return (
    english?.voice_id || english?.id || list[0]?.voice_id || list[0]?.id || ""
  );
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.HEYGEN_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "HEYGEN_API_KEY is not configured in Vercel." },
        { status: 500 }
      );
    }

    const { tenantId, script, headshotUrl, title } = await req.json();
    if (!tenantId || !script?.trim()) {
      return NextResponse.json(
        { error: "tenantId and script are required." },
        { status: 400 }
      );
    }

    const { data: tenant, error: tErr } = await supabaseAdmin
      .from("tenants")
      .select("id, is_unlimited, ai_video_credits, agent_headshot_url")
      .eq("id", tenantId)
      .maybeSingle();

    if (tErr || !tenant) {
      return NextResponse.json({ error: "Tenant not found." }, { status: 404 });
    }

    const isUnlimited = Boolean(tenant.is_unlimited);
    const credits = Number(tenant.ai_video_credits || 0);

    if (!isUnlimited && credits <= 0) {
      return NextResponse.json(
        {
          error:
            "AI Talking-Headshot Video is a paid add-on. Purchase AI Video Credits to unlock.",
          requiresUpgrade: true,
        },
        { status: 402 }
      );
    }

    const finalHeadshot = String(
      headshotUrl || tenant.agent_headshot_url || ""
    ).trim();
    if (!/^https?:\/\//i.test(finalHeadshot)) {
      return NextResponse.json(
        {
          error:
            "Upload your Agent Headshot in Settings first before generating a talking-head video.",
        },
        { status: 400 }
      );
    }

    const voiceId = await getDefaultVoiceId(apiKey);
    if (!voiceId) {
      return NextResponse.json(
        {
          error:
            "Could not resolve a HeyGen voice_id. Set HEYGEN_DEFAULT_VOICE_ID in Vercel.",
        },
        { status: 500 }
      );
    }

    const trimmedScript = String(script).trim().slice(0, 650);

    const hgRes = await fetch("[https://api.heygen.com/v3/videos](https://api.heygen.com/v3/videos)", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "image",
        image: { type: "url", url: finalHeadshot },
        script: trimmedScript,
        voice_id: voiceId,
        title: title || "OperReach AI Talking Headshot",
        resolution: "1080p",
        aspect_ratio: "9:16",
      }),
    });

    const hgData = await hgRes.json().catch(() => ({}));
    if (!hgRes.ok) {
      return NextResponse.json(
        {
          error:
            hgData?.error?.message ||
            hgData?.message ||
            "HeyGen video creation failed.",
        },
        { status: 502 }
      );
    }

    const videoId = hgData?.data?.video_id || hgData?.video_id || hgData?.id;
    if (!videoId) {
      return NextResponse.json(
        { error: "HeyGen did not return a video_id." },
        { status: 502 }
      );
    }

    if (!isUnlimited) {
      await supabaseAdmin
        .from("tenants")
        .update({ ai_video_credits: Math.max(0, credits - 1) })
        .eq("id", tenantId);
    }

    return NextResponse.json({
      success: true,
      videoId,
      remainingCredits: isUnlimited ? null : Math.max(0, credits - 1),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "HeyGen request failed." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const apiKey = process.env.HEYGEN_API_KEY;
    const videoId = req.nextUrl.searchParams.get("videoId");
    if (!apiKey || !videoId) {
      return NextResponse.json(
        { error: "Missing HEYGEN_API_KEY or videoId." },
        { status: 400 }
      );
    }

    const res = await fetch(
      `[https://api.heygen.com/v3/videos/$](https://api.heygen.com/v3/videos/$){encodeURIComponent(videoId)}`,
      {
        headers: { "x-api-key": apiKey },
        cache: "no-store",
      }
    );
    const data = await res.json().catch(() => ({}));
    const payload = data?.data || data;

    return NextResponse.json({
      status: payload?.status || "processing",
      videoUrl: payload?.video_url || null,
      error: payload?.error || null,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "HeyGen status check failed." },
      { status: 500 }
    );
  }
}
