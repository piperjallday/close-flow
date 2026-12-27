import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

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

function buildFallbackLocalPost(
  city: string,
  topic: string,
  category: string,
  agentName: string
) {
  const cleanTag = city.replace(/[^A-Za-z0-9]/g, "");
  const catHooks: Record<string, string> = {
    restaurants: `One of the best parts about living in ${city} is the local food scene—from waterfront dining and neighborhood bistros to family-owned hidden gems that locals pack out every weekend.`,
    coffee: `Morning routines hit different in ${city}! Whether you're working remotely, meeting clients, or exploring a new neighborhood, local roasters and neighborhood cafés anchor some of our most walkable pockets.`,
    waterfront: `Outdoor living is why so many buyers relocate to ${city}—from breezy waterfront parks and scenic trails to weekend boat ramps and sunset views right minutes from home.`,
    weekend: `Thinking about making a move to ${city}? Weekend life here blends vibrant local markets, neighborhood parks, great dining, and distinct communities for every lifestyle.`,
  };

  return {
    headline: `${topic} • ${city}`,
    subtitle: `LOCAL LIFESTYLE GUIDE • ${city.toUpperCase()}`,
    caption: `📍 ${topic} in ${city}!\n\n${
      catHooks[category] || catHooks.restaurants
    }\n\nMoving to a new area is about way more than bedrooms and square footage—it's about loving the neighborhood you come home to every day.\n\nDrop your favorite ${city} spot in the comments, or message ${agentName} for my custom neighborhood & relocation guide!\n\n#${cleanTag} #${cleanTag}RealEstate #LocalSpotlight #MovingTo${cleanTag} #NeighborhoodGuide #Shorts`,
    videoScript: `Thinking about moving to ${city}? Everyone asks about house prices, but the real secret is picking the neighborhood that matches your daily lifestyle—especially when it comes to ${topic.toLowerCase()}. Reach out anytime and I will send over my favorite local spots and matching homes in ${city}!`,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const city = String(body.city || "Jacksonville, FL").trim();
    const topic = String(body.topic || "Top Local Restaurants & Hidden Gems").trim();
    const category = String(body.category || "restaurants").toLowerCase();
    const agentName = String(body.agentName || "Your Local Realtor").trim();
    const brokerage = String(body.brokerage || "").trim();

    const media = LOCAL_VIDEO_POOL[category] || LOCAL_VIDEO_POOL.restaurants;
    const fallback = buildFallbackLocalPost(city, topic, category, agentName);

    const prompt = `You are a local real estate social media strategist for ${agentName}${
      brokerage ? ` at ${brokerage}` : ""
    }.
Write an engaging local neighborhood spotlight post for ${city} on the topic: "${topic}" (category: ${category}).
Name 5-7 real, well-known, loved local spots or neighborhood areas in ${city} with a 1-line note on why locals love each one, followed by a friendly real estate relocation/neighborhood CTA and hashtags.
Return ONLY valid JSON with these exact keys:
{
  "headline": "Short punchy title (max 55 chars) mentioning ${city}",
  "subtitle": "Short subtitle (max 45 chars)",
  "caption": "Full ready-to-publish social media caption with emojis, bullets, CTA, and 5 local hashtags",
  "videoScript": "A 25-30 second conversational spoken script (60-75 words) about ${topic} in ${city}"
}`;

    // 1. Prefer OPENAI_API_KEY (already configured in Vercel)
    const openAiKey = (process.env.OPENAI_API_KEY || "").trim();
    if (openAiKey) {
      const aiRes = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.7,
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: prompt }],
        }),
      }).catch(() => null);

      if (aiRes?.ok) {
        const aiJson = await aiRes.json().catch(() => ({}));
        const parsed = JSON.parse(
          aiJson?.choices?.[0]?.message?.content || "{}"
        );
        if (parsed?.caption) {
          return NextResponse.json({
            success: true,
            city,
            topic,
            headline: parsed.headline || fallback.headline,
            subtitle: parsed.subtitle || fallback.subtitle,
            caption: parsed.caption,
            videoScript: parsed.videoScript || fallback.videoScript,
            videoUrl: media.videoUrl,
            bgImage: media.bgImage,
          });
        }
      }
    }

    // 2. Optional GEMINI_API_KEY support if configured
    const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (geminiKey) {
      const gemRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
          }),
        }
      ).catch(() => null);

      if (gemRes?.ok) {
        const gemData = await gemRes.json().catch(() => ({}));
        const rawText: string =
          gemData?.candidates?.[0]?.content?.parts
            ?.map((p: any) => p?.text || "")
            .join("\n") || "";
        const match = rawText.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (parsed?.caption) {
            return NextResponse.json({
              success: true,
              city,
              topic,
              headline: parsed.headline || fallback.headline,
              subtitle: parsed.subtitle || fallback.subtitle,
              caption: parsed.caption,
              videoScript: parsed.videoScript || fallback.videoScript,
              videoUrl: media.videoUrl,
              bgImage: media.bgImage,
            });
          }
        }
      }
    }

    // 3. Always succeed with built-in local spotlight + 9:16 HD MP4 even if no AI key is set
    return NextResponse.json({
      success: true,
      city,
      topic,
      ...fallback,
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