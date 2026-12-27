import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CATEGORY_SCENES: Record<string, { videoUrl: string; images: string[] }> = {
  restaurants: {
    videoUrl: "https://videos.pexels.com/video-files/3298572/3298572-hd_1080_1920_25fps.mp4",
    images: [
      "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1550966871-3ed3cdb5ed0c?auto=format&fit=crop&w=1080&q=85",
    ],
  },
  coffee: {
    videoUrl: "https://videos.pexels.com/video-files/2909914/2909914-hd_1080_1920_25fps.mp4",
    images: [
      "https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1453614512568-c4024d13c247?auto=format&fit=crop&w=1080&q=85",
    ],
  },
  waterfront: {
    videoUrl: "https://videos.pexels.com/video-files/1409899/1409899-hd_1080_1920_25fps.mp4",
    images: [
      "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1519046904884-53103b34b206?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1080&q=85",
    ],
  },
  weekend: {
    videoUrl: "https://videos.pexels.com/video-files/7578552/7578552-hd_1080_1920_30fps.mp4",
    images: [
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1080&q=85",
      "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1080&q=85",
    ],
  },
};

interface LocalSpot {
  name: string;
  areaLabel: string;
  detail: string;
}

function classifyMetroSector(
  city: string,
  centerLat: number,
  centerLon: number,
  elLat: number,
  elLon: number,
  suburbOrCity: string
): { bucket: string; label: string } {
  const isJax = /jacksonville/i.test(city);
  const dLat = elLat - centerLat;
  const dLon = elLon - centerLon;
  const distDeg = Math.hypot(dLat, dLon);

  if (suburbOrCity && !/^jacksonville$/i.test(suburbOrCity)) {
    // Keep explicit suburb/beach town names (e.g. Jacksonville Beach, Neptune Beach, Atlantic Beach, Mandarin, San Marco)
    if (dLon > 0.14) return { bucket: "EAST", label: suburbOrCity };
    if (dLat < -0.07) return { bucket: "SOUTH", label: suburbOrCity };
    if (dLat > 0.07) return { bucket: "NORTH", label: suburbOrCity };
    return { bucket: "WEST", label: suburbOrCity };
  }

  if (distDeg < 0.045) {
    return {
      bucket: "CENTRAL",
      label: isJax ? "Downtown / San Marco" : "Central District",
    };
  }
  if (dLon >= 0.16) {
    return {
      bucket: "EAST",
      label: isJax ? "Beaches / Intracoastal" : "Eastside",
    };
  }
  if (dLon >= 0.05 && dLat <= 0.04) {
    return {
      bucket: "SOUTHEAST",
      label: isJax ? "Southside / Town Center" : "Southeast",
    };
  }
  if (dLat <= -0.06) {
    return {
      bucket: "SOUTH",
      label: isJax ? "Mandarin / SouthJax" : "Southside",
    };
  }
  if (dLat >= 0.06) {
    return {
      bucket: "NORTH",
      label: isJax ? "Northside / River City" : "Northside",
    };
  }
  return {
    bucket: "WEST",
    label: isJax ? "Riverside / Avondale / Westside" : "Westside",
  };
}

// Samples across ALL 5-6 compass regions of the metro (32km radius) so results never cluster in one neighborhood!
async function fetchCitywideOsmSpots(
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

    const centerLat = Number(first.lat);
    const centerLon = Number(first.lon);
    if (Number.isNaN(centerLat) || Number.isNaN(centerLon)) return [];

    // 32km covers the entire metro (e.g. Downtown Jax out to Jax/Neptune/Atlantic Beach, Mandarin, Northside & Ortega)
    const radius = 32000;
    const filterExpr =
      category === "coffee"
        ? `nwr["amenity"="cafe"]["name"](around:${radius},${centerLat},${centerLon});`
        : category === "waterfront"
        ? `(nwr["leisure"="park"]["name"](around:${radius},${centerLat},${centerLon});nwr["natural"="beach"]["name"](around:${radius},${centerLat},${centerLon});nwr["leisure"="nature_reserve"]["name"](around:${radius},${centerLat},${centerLon}););`
        : category === "weekend"
        ? `(nwr["tourism"="attraction"]["name"](around:${radius},${centerLat},${centerLon});nwr["leisure"="park"]["name"](around:${radius},${centerLat},${centerLon});nwr["tourism"="museum"]["name"](around:${radius},${centerLat},${centerLon}););`
        : `nwr["amenity"="restaurant"]["name"](around:${radius},${centerLat},${centerLon});`;

    const ql = `[out:json][timeout:14];${filterExpr}out tags center 240;`;

    const endpoints = [
      "https://overpass.private.coffee/api/interpreter",
      "https://overpass-api.de/api/interpreter",
    ];

    const chainSkip =
      /mcdonald|burger king|wendy|taco bell|subway|starbucks|dunkin|domino|pizza hut|kfc|chick-fil-a|chipotle|panera|applebee|chili's|olive garden|ihop|waffle house|denny's|outback|longhorn|red lobster|carrabba|bonefish|five guys|panda express|zaxby|popeyes|sonic|arby|little caesars|papa john|jersey mike|jimmy john|firehouse subs|tropical smoothie|first watch|cracker barrel|golden corral|buffalo wild wings|hooters|wingstop/i;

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

      const byBucket = new Map<string, LocalSpot[]>();
      const seenNames = new Set<string>();

      for (const el of elements) {
        const rawName = String(el?.tags?.name || "").trim();
        if (!rawName || rawName.length < 3 || chainSkip.test(rawName)) continue;
        const nameKey = rawName.toLowerCase();
        if (seenNames.has(nameKey)) continue;

        const elLat = Number(el?.lat ?? el?.center?.lat);
        const elLon = Number(el?.lon ?? el?.center?.lon);
        if (Number.isNaN(elLat) || Number.isNaN(elLon)) continue;

        seenNames.add(nameKey);

        const suburb = String(
          el?.tags?.["addr:suburb"] ||
            el?.tags?.["addr:neighbourhood"] ||
            el?.tags?.["addr:city"] ||
            ""
        ).trim();
        const sector = classifyMetroSector(
          city,
          centerLat,
          centerLon,
          elLat,
          elLon,
          suburb
        );

        const cuisine = String(el?.tags?.cuisine || "")
          .split(";")[0]
          .replace(/_/g, " ")
          .trim();
        const street = String(el?.tags?.["addr:street"] || "").trim();
        const detail = [
          cuisine
            ? `${cuisine.charAt(0).toUpperCase()}${cuisine.slice(1)} favorite`
            : category === "coffee"
            ? "Local craft coffee & café"
            : category === "waterfront"
            ? "Scenic outdoor & park escape"
            : "Local neighborhood favorite",
          street ? `on ${street}` : "",
        ]
          .filter(Boolean)
          .join(" ");

        const list = byBucket.get(sector.bucket) || [];
        // Prefer entries that actually have street/cuisine metadata
        if (street || cuisine) {
          list.unshift({ name: rawName, areaLabel: sector.label, detail });
        } else {
          list.push({ name: rawName, areaLabel: sector.label, detail });
        }
        byBucket.set(sector.bucket, list);
      }

      // Round-robin pick 1 spot from each geographic region across the entire city!
      const bucketOrder = ["EAST", "SOUTHEAST", "CENTRAL", "WEST", "SOUTH", "NORTH"];
      const balanced: LocalSpot[] = [];
      let round = 0;
      while (balanced.length < 6 && round < 3) {
        for (const b of bucketOrder) {
          const arr = byBucket.get(b);
          if (arr && arr[round]) {
            balanced.push(arr[round]);
            if (balanced.length >= 6) break;
          }
        }
        round++;
      }

      if (balanced.length > 0) return balanced;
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
    const topic = String(body.topic || "Citywide Local Favorites").trim();
    const category = String(body.category || "restaurants").toLowerCase();
    const agentName = String(body.agentName || "Your Local Realtor").trim();

    const media = CATEGORY_SCENES[category] || CATEGORY_SCENES.restaurants;
    const cleanTag = city.replace(/[^A-Za-z0-9]/g, "") || "LocalArea";

    const liveSpots = await fetchCitywideOsmSpots(city, category);

    const fallbackSpots: LocalSpot[] = [
      { name: "Beaches & Intracoastal Favorites", areaLabel: "Coastal / Eastside", detail: "Breezy waterfront dining & weekend spots" },
      { name: "Town Center & Southside Gems", areaLabel: "Southside", detail: "Popular dining, shopping & meetup corridors" },
      { name: "San Marco & Historic Square", areaLabel: "Central", detail: "Walkable chef-owned bistros & local cafés" },
      { name: "Riverside & Avondale Classics", areaLabel: "West / Riverfront", detail: "Tree-lined historic streets & patio favorites" },
      { name: "Mandarin & Oak-Canopy Escapes", areaLabel: "South", detail: "Scenic riverfront parks & neighborhood staples" },
    ];

    const finalSpots = liveSpots.length >= 3 ? liveSpots : fallbackSpots;

    const spotBullets = finalSpots
      .map((s) => `• ${s.name} (${s.areaLabel}) — ${s.detail}`)
      .join("\n");

    const caption = `📍 ${topic} Across ${city}!\n\nFrom the coast to historic riverfront neighborhoods, here are standout local spots across every side of ${city}:\n\n${spotBullets}\n\nPicking the right home is about loving the part of town you come home to every day. Drop your favorite ${city} spot below—or message ${agentName} for a custom neighborhood & home guide!\n\n#${cleanTag} #${cleanTag}RealEstate #LocalSpotlight #MovingTo${cleanTag} #NeighborhoodGuide #Shorts`;

    const videoScript = `Exploring ${topic} across ${city}! From ${finalSpots[0].areaLabel} to ${finalSpots[1].areaLabel} and ${finalSpots[2].areaLabel}, every pocket of ${city} has its own vibe. Message ${agentName} anytime for a custom neighborhood breakdown and matching homes!`;

    return NextResponse.json({
      success: true,
      city,
      topic,
      headline: `${topic}`,
      subtitle: `CITYWIDE GUIDE • ${city.toUpperCase()}`,
      caption,
      videoScript,
      spots: finalSpots,
      sceneImages: media.images,
      videoUrl: media.videoUrl,
      bgImage: media.images[0],
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Local area research failed." },
      { status: 500 }
    );
  }
}