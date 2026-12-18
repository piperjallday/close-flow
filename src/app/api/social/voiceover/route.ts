import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

// Generate natural AI voiceover MP3 for 9:16 TikTok / Reels video
export async function POST(request: Request) {
  try {
    const { text, voice = "nova" } = await request.json();
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey || !text?.trim()) {
      return NextResponse.json({ audioDataUrl: null });
    }

    const ttsRes = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "tts-1",
        voice,
        input: String(text).slice(0, 900),
        response_format: "mp3",
      }),
    });

    if (!ttsRes.ok) {
      return NextResponse.json({ audioDataUrl: null });
    }

    const arrayBuf = await ttsRes.arrayBuffer();
    const base64 = Buffer.from(arrayBuf).toString("base64");

    return NextResponse.json({
      audioDataUrl: `data:audio/mpeg;base64,${base64}`,
    });
  } catch {
    return NextResponse.json({ audioDataUrl: null });
  }
}

// Upload rendered AI video to Supabase Storage (supports Signed Direct Upload to bypass Vercel 4.5MB limit)
export async function PUT(request: Request) {
  try {
    const supabase = getAdminSupabase();
    const contentType = request.headers.get("content-type") || "";

    // Ensure social-media bucket exists and is public
    await supabase.storage
      .createBucket("social-media", { public: true })
      .catch(() => null);

    // 1. Preferred: Return a Signed Upload URL so browser uploads directly to Supabase Storage
    if (contentType.includes("application/json")) {
      const { tenantId = "public", ext = "mp4" } = await request.json();
      const cleanTenant = String(tenantId || "public").trim();
      const cleanExt = String(ext || "mp4").replace(/[^a-z0-9]/gi, "").toLowerCase() || "mp4";
      const filePath = `${cleanTenant}/ai-video-${Date.now()}.${cleanExt}`;

      const { data: signed, error: signErr } = await supabase.storage
        .from("social-media")
        .createSignedUploadUrl(filePath);

      if (signErr || !signed?.signedUrl) {
        return NextResponse.json(
          { error: signErr?.message || "Could not create signed upload URL." },
          { status: 400 }
        );
      }

      const { data: pub } = supabase.storage
        .from("social-media")
        .getPublicUrl(filePath);

      return NextResponse.json({
        success: true,
        signedUrl: signed.signedUrl,
        path: filePath,
        videoUrl: pub.publicUrl,
      });
    }

    // 2. Fallback: Direct FormData upload (for small files < 4MB)
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const tenantId = String(formData.get("tenantId") || "public").trim();

    if (!file) {
      return NextResponse.json(
        { error: "Video file is required." },
        { status: 400 }
      );
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
    const filePath = `${tenantId}/ai-video-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from("social-media")
      .upload(filePath, buffer, {
        contentType: file.type || "video/mp4",
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 400 });
    }

    const { data: pub } = supabase.storage
      .from("social-media")
      .getPublicUrl(filePath);

    return NextResponse.json({
      success: true,
      videoUrl: pub.publicUrl,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Video upload failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}