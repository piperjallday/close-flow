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

interface LocalSpot {
  name: string;
  detail: string;
}

// 100% Free, Zero-API-Key Live Local Lookup via OpenStreetMap Nominatim + Overpass
async function fetchFreeLocalOsmSpots(
  city: string,
  category: string
): Promise<LocalSpot[]> {
  try {
    const geoRes = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
        city
      )}`,
      {
        headers: {
          "User-Agent": "OperReachRealEstateSocialStudio/1.0 (https://operreach.com)",
        },
        cache: "force-cache",
      }
    );
    if (!geoRes.ok) return [];
    const geoJson = await geoRes.json().catch(() => []);
    const first = geoJson?.[0];
    if (!first?.lat || !first?.lon) return [];

    const lat = Number(first.lat);
    const lon = Number(first.lon);
    if (Number.isNaN(lat) || Number.isNaN(lon)) return [];

    const radius = 12000; // 12km around city center
    const filterExpr =
      category === "coffee"
        ? `nwr["amenity"="cafe"]["name"](around:${radius},${lat},${lon});`
        : category === "waterfront"
        ? `(nwr["leisure"="park"]["name"](around:${radius},${lat},${lon});nwr["natural"="beach"]["name"](around:${radius},${lat},${lon});nwr["leisure"="marina"]["name"](around:${radius},${lat},${lon}););`
        : category === "weekend"
        ? `(nwr["tourism"="attraction"]["name"](around:${radius},${lat},${lon});nwr["leisure"="park"]["name"](around:${radius},${lat},${lon});nwr["amenity"="marketplace"]["name"](around:${radius},${lat},${lon}););`
        : `nwr["amenity"="restaurant"]["name"](around:${radius},${lat},${lon});`;

    const ql = `[out:json][timeout:12];${filterExpr}out tags center 45;`;

    const endpoints = [
      "https://overpass.private.coffee/api/interpreter",
      "https://overpass-api.de/api/interpreter",
    ];

    const fastChainSkip =
      /mcdonald|burger king|wendy|taco bell|subway|starbucks|dunkin|domino|pizza hut|kfc|chick-fil-a|chipotle|panera|applebee|chili's|olive garden|ihop|waffle house|denny's/i;

    for (const ep of endpoints) {
      const ovRes = await fetch(ep, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "OperReachRealEstateSocialStudio/1.0 (https://operreach.com)",
        },
        body: `data=${encodeURIComponent(ql)}`,
      }).catch(() => null);

      if (!ovRes?.ok) continue;
      const ovJson = await ovRes.json().catch(() => null);
      const elements: any[] = Array.isArray(ovJson?.elements) ? ovJson.elements : [];

      const seen = new Set<string>();
      const spots: LocalSpot[] = [];

      for (const el of elements) {
        const rawName = String(el?.tags?.name || "").trim();
        if (!rawName || rawName.length < 3 || fastChainSkip.test(rawName)) continue;
        const key = rawName.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);

        const cuisine = String(el?.tags?.cuisine || "")
          .split(";")[0]
          .replace(/_/g, " ")
          .trim();
        const street = String(el?.tags?.["addr:street"] || "").trim();
        const hood = String(
          el?.tags?.["addr:suburb"] || el?.tags?.["addr:city"] || ""
        ).trim();

        const detailParts = [
          cuisine ? `${cuisine.charAt(0).toUpperCase()}${cuisine.slice(1)} favorite` : "",
          street ? `on ${street}` : hood ? `in ${hood}` : "",
        ].filter(Boolean);

        spots.push({
          name: rawName,
          detail:
            detailParts.join(" ") ||
            (category === "coffee"
              ? "popular local coffee & meetup spot"
              : category === "waterfront"
              ? "scenic local outdoor & waterfront escape"
              : "standout local neighborhood spot"),
        });

        if (spots.length >= 6) break;
      }

      if (spots.length > 0) return spots;
    }
    return [];
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const city = String(body.city || "Jacksonville, FL").trim();
    const topic = String(body.topic || "Local Neighborhood Favorites").trim();
    const category = String(body.category || "restaurants").toLowerCase();
    const agentName = String(body.agentName || "Your Local Realtor").trim();

    const media = LOCAL_VIDEO_POOL[category] || LOCAL_VIDEO_POOL.restaurants;
    const cleanTag = city.replace(/[^A-Za-z0-9]/g, "") || "LocalArea";

    const liveSpots = await fetchFreeLocalOsmSpots(city, category);

    const spotBullets =
      liveSpots.length > 0
        ? liveSpots.map((s) => `• ${s.name} — ${s.detail}`).join("\n")
        : category === "coffee"
        ? `• Independent neighborhood roasters & walkable morning cafés\n• Remote-work friendly lounges near our top historic & coastal districts\n• Weekend espresso & bakery stops locals line up for`
        : category === "waterfront"
        ? `• Scenic riverfront & coastal parks with sunset walking trails\n• Local kayak launches, marinas, and breezy weekend picnic spots\n• Family-friendly green spaces minutes from top residential pockets`
        : `• Chef-owned neighborhood bistros & lively patio dining\n• Fresh coastal seafood, craft kitchens & weekend brunch staples\n• Hidden-gem local favorites right around our most sought-after communities`;

    const spokenSpotNames =
      liveSpots.length >= 3
        ? `spots like ${liveSpots[0].name}, ${liveSpots[1].name}, and ${liveSpots[2].name}`
        : `our favorite local restaurants, coffee shops, and waterfront parks`;

    const caption = `📍 ${topic} in ${city}!\n\nOne of the best parts about living in ${city} is the everyday lifestyle right outside your front door:\n\n${spotBullets}\n\nPicking the right home is about loving the neighborhood you come home to every day. Drop your favorite ${city} spot below—or message ${agentName} for a custom neighborhood & home list!\n\n#${cleanTag} #${cleanTag}RealEstate #LocalSpotlight #MovingTo${cleanTag} #NeighborhoodGuide #Shorts`;

    const videoScript = `Thinking about making a move to ${city}? House hunting is about way more than bedrooms and square footage—it is about loving your daily routine, including ${spokenSpotNames}. Reach out anytime and I will send you my custom ${city} neighborhood guide and current homes!`;

    return NextResponse.json({
      success: true,
      city,
      topic,
      headline: `${topic} • ${city}`,
      subtitle: `LOCAL GUIDE • ${city.toUpperCase()}`,
      caption,
      videoScript,
      spotsFound: liveSpots.length,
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