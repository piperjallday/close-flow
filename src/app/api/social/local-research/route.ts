import { NextRequest, NextResponse } from "next/server";

const LOCAL_VIDEO_POOL: Record<string, { videoUrl: string; bgImage: string }> = {
  restaurants: {
    videoUrl:
      "https://videos.pexels.com/video-files/3298572/3298572-hd_1080_1920_25fps.mp4",
    bgImage:
      "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1080&h=1080&q=85",
  },
  waterfront: {
    videoUrl:
      "https://videos.pexels.com/video-files/1409899/1409899-hd_1080_1920_25fps.mp4",
    bgImage:
      "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1080&h=1080&q=85",
  },
  coffee: {
    videoUrl:
      "https://videos.pexels.com/video-files/2909914/2909914-hd_1080_1920_25fps.mp4",
    bgImage:
      "https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=1080&h=1080&q=85",
  },
  weekend: {
    videoUrl:
      "https://videos.pexels.com/video-files/7578552/7578552-hd_1080_1920_30fps.mp4",
    bgImage:
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1080&h=1080&q=85",
  },
};

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured in Vercel." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const city = String(body.city || "Jacksonville, FL").trim();
    const topic = String(
      body.topic || "Top 25 Restaurants of the Year"
    ).trim();
    const category = String(body.category || "restaurants").toLowerCase();
    const agentName = String(body.agentName || "Your Local Realtor").trim();
    const brokerage = String(body.brokerage || "").trim();

    const prompt = `You are a real estate social media strategist for ${agentName}${
      brokerage ? ` at ${brokerage}` : ""
    }.
Research real, currently open, highly-rated local spots in and around ${city} for the topic: "${topic}".
Return a valid JSON object (no markdown fences) with these exact keys:
{
  "headline": "Short punchy graphic title (max 55 chars) mentioning ${city}",
  "subtitle": "Short subtitle (max 45 chars)",
  "caption": "Engaging social media post mentioning ${city} and its neighborhoods, highlighting 5-8 standout real local places from the Top 25 / Best list with 1-line why locals love them, ending with a friendly real estate CTA and local hashtags.",
  "videoScript": "A 25-30 second spoken script (60-75 words) for a talking-head or vertical Reel/TikTok/Short about ${topic} in ${city}, natural and conversational."
}`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
        }),
      }
    );

    const data = await geminiRes.json();
    if (!geminiRes.ok) {
      return NextResponse.json(
        { error: data?.error?.message || "Gemini research request failed." },
        { status: 502 }
      );
    }

    const rawText: string =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: any) => p?.text || "")
        .join("\n") || "";

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed: {
      headline: string;
      subtitle: string;
      caption: string;
      videoScript: string;
    };

    try {
      const match = cleaned.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(match ? match[0] : cleaned);
    } catch {
      parsed = {
        headline: `${topic} in ${city}`,
        subtitle: `LOCAL FAVORITES • ${city.toUpperCase()}`,
        caption: rawText.trim() || `Exploring ${topic} in ${city}!`,
        videoScript: `Thinking about moving to ${city}? Here are some of the best local spots locals are raving about right now. Reach out anytime for my full ${city} neighborhood guide!`,
      };
    }

    const media = LOCAL_VIDEO_POOL[category] || LOCAL_VIDEO_POOL.restaurants;

    return NextResponse.json({
      success: true,
      city,
      topic,
      headline: parsed.headline || `${topic} in ${city}`,
      subtitle: parsed.subtitle || `LOCAL GUIDE • ${city.toUpperCase()}`,
      caption: parsed.caption,
      videoScript: parsed.videoScript,
      videoUrl: media.videoUrl,
      bgImage: media.bgImage,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Local area research failed." },
      { status: 500 }
    );
  }
}
