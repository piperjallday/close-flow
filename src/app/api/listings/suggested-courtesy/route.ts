import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

interface CourtesySuggestion {
  id: string;
  address: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  courtesyOf: string;
  imageUrl: string | null;
  imageUrls: string[];
  listingUrl: string;
  sourceSite: "Zillow" | "Realtor.com" | "Redfin";
  leadScore: number;
  whyGoodLeadMagnet: string;
  isSameOffice: boolean;
}

function normalizeAddrKey(addr: string): string {
  return String(addr || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function parseAddressPartsFromZillowUrl(url: string): {
  full: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
} {
  const match = url.match(/homedetails\/([^/?#]+)/i);
  if (!match?.[1]) {
    return { full: "", street: "", city: "", state: "", zipCode: "" };
  }
  const raw = match[1].replace(/-\d+_zpid$/i, "");
  const parts = raw.split("-").filter(Boolean);

  // Typical Zillow slug: 1428-Canopy-Oaks-Dr-Orange-Park-FL-32065
  const zipIdx = parts.findIndex((p) => /^\d{5}$/.test(p));
  let zipCode = "";
  let state = "";
  let city = "";
  let street = "";

  if (zipIdx >= 2) {
    zipCode = parts[zipIdx];
    state = parts[zipIdx - 1].toUpperCase();
    const beforeState = parts.slice(0, zipIdx - 1);
    const streetSuffixIdx = beforeState.findIndex((p) =>
      /^(st|street|ave|avenue|rd|road|dr|drive|ln|lane|ct|court|blvd|boulevard|way|pl|place|cir|circle|ter|terrace|pkwy|parkway|trl|trail|loop)$/i.test(
        p
      )
    );
    if (streetSuffixIdx !== -1 && streetSuffixIdx < beforeState.length - 1) {
      street = beforeState.slice(0, streetSuffixIdx + 1).join(" ");
      city = beforeState.slice(streetSuffixIdx + 1).join(" ");
    } else {
      street = beforeState.slice(0, -1).join(" ");
      city = beforeState.slice(-1).join(" ");
    }
  } else {
    street = parts.join(" ");
  }

  const titleCase = (s: string) =>
    s.replace(/\b([a-z])/g, (c) => c.toUpperCase()).trim();

  const cleanStreet = titleCase(street);
  const cleanCity = titleCase(city);
  const cleanState = state.toUpperCase();
  const full = [
    cleanStreet,
    cleanCity,
    [cleanState, zipCode].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");

  return {
    full,
    street: cleanStreet,
    city: cleanCity,
    state: cleanState,
    zipCode,
  };
}

function parseAddressPartsFromText(
  text: string,
  fallbackCity = "",
  fallbackState = "FL"
) {
  const clean = String(text || "")
    .split("|")[0]
    .replace(/for sale/i, "")
    .replace(/&amp;/g, "&")
    .trim();

  const zipMatch = clean.match(/\b(\d{5})\b/);
  const stateMatch = clean.match(/,\s*([A-Z]{2})\b/);
  const parts = clean.split(",").map((p) => p.trim());

  const street = parts[0] || clean;
  const city =
    parts[1]?.replace(/\b[A-Z]{2}\b|\d{5}/g, "").trim() || fallbackCity;
  const state = stateMatch?.[1] || fallbackState;
  const zipCode = zipMatch?.[1] || "";

  const full = [street, city, [state, zipCode].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");

  return { full, street, city, state, zipCode };
}

function extractSpecsFromText(text: string) {
  const priceMatch = text.match(/\$\s?([0-9]{2,3}(?:,[0-9]{3})+)/);
  const bedsMatch = text.match(/(\d+)\s*(?:bd|bed|beds|bedroom)/i);
  const bathsMatch = text.match(
    /(\d+(?:\.\d+)?)\s*(?:ba|bath|baths|bathroom)/i
  );
  const sqftMatch = text.match(
    /([0-9]{1,2},[0-9]{3}|[0-9]{3,4})\s*(?:sq\.?\s*ft|sqft)/i
  );

  const courtesyMatch =
    text.match(
      /(?:listing courtesy of|listed by|courtesy of|brokered by)\s*[:\-]?\s*([A-Za-z0-9 &.,'/-]{4,65})/i
    ) || null;

  return {
    price: priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : 0,
    beds: bedsMatch ? Number(bedsMatch[1]) : 3,
    baths: bathsMatch ? Number(bathsMatch[1]) : 2,
    sqft: sqftMatch ? Number(sqftMatch[1].replace(/,/g, "")) : 0,
    courtesyOf: courtesyMatch?.[1]?.trim().replace(/[.|]+$/, "") || "",
  };
}

function extractAllPhotosFromHtml(
  html: string,
  ogImage: string | null
): string[] {
  const found = new Set<string>();
  if (ogImage && /^https?:\/\//i.test(ogImage)) {
    found.add(ogImage);
  }

  // 1. Zillow high-res gallery photos
  const zillowRegex =
    /https:\/\/photos\.zillowstatic\.com\/fp\/[a-zA-Z0-9_-]+-(?:cc_ft_960|cc_ft_1536|uncropped_scaled_within_1536_1152|p_e|p_h)\.(?:jpg|webp|png)/gi;
  const zillowMatches = html.match(zillowRegex) || [];
  const seenHashes = new Set<string>();
  for (const rawUrl of zillowMatches) {
    const hash = rawUrl.match(/\/fp\/([a-zA-Z0-9_-]+)-/)?.[1] || rawUrl;
    if (seenHashes.has(hash)) continue;
    seenHashes.add(hash);
    found.add(rawUrl.replace(/-(p_e|p_h)\./i, "-cc_ft_960."));
  }

  // 2. Realtor.com / RDCPix gallery photos
  const rdcRegex =
    /https:\/\/ap\.rdcpix\.com\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|webp)/gi;
  const rdcMatches = html.match(rdcRegex) || [];
  for (const u of rdcMatches) {
    if (!u.includes("logo") && !u.includes("icon")) {
      found.add(u);
    }
  }

  // 3. Redfin CDN gallery photos
  const redfinRegex =
    /https:\/\/ssl\.cdn-redfin\.com\/photo\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|webp)/gi;
  const redfinMatches = html.match(redfinRegex) || [];
  for (const u of redfinMatches) {
    found.add(u);
  }

  return Array.from(found);
}

function scoreLeadPotential(params: {
  price: number;
  beds: number;
  isSameOffice: boolean;
}): { score: number; reason: string } {
  let score = 80;
  const reasons: string[] = [];

  if (params.isSameOffice) {
    score += 11;
    reasons.push("Matches your brokerage office");
  }
  if (params.beds >= 3 && params.beds <= 4) {
    score += 5;
    reasons.push(`${params.beds}-bed layout hits peak buyer search demand`);
  }
  if (params.price >= 220000 && params.price <= 575000) {
    score += 4;
    reasons.push("High-click buyer price band for low-CPL ads");
  } else if (params.price > 575000) {
    reasons.push("Strong move-up visual hook for high-intent buyers");
  }

  return {
    score: Math.min(98, score),
    reason:
      reasons.join(" • ") ||
      "High buyer-curiosity layout ideal for photo-unlock lead ads",
  };
}

async function searchGoogleViaSerper(query: string, num = 20) {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: query, num }),
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.organic) ? json.organic : [];
  } catch {
    clearTimeout(timer);
    return [];
  }
}

async function searchBingRss(query: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
        },
        cache: "no-store",
      }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    return items.map((itemXml) => ({
      link: itemXml.match(/<link>([^<]+)<\/link>/i)?.[1]?.trim() || "",
      title: itemXml.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim() || "",
      snippet:
        itemXml.match(/<description>([^<]+)<\/description>/i)?.[1]?.trim() ||
        "",
    }));
  } catch {
    clearTimeout(timer);
    return [];
  }
}

// Re-hosts external listing photos into Supabase Storage (property-photos) so they never break
async function uploadPhotosToSupabase(
  urls: string[],
  tenantId: string
): Promise<string[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || urls.length === 0) return urls;

  const admin = createAdminClient(supabaseUrl, serviceKey);
  const uploaded: string[] = [];

  for (let i = 0; i < Math.min(urls.length, 25); i++) {
    const url = urls[i];
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3500);
      const imgRes = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
        },
      });
      clearTimeout(t);
      if (!imgRes.ok) {
        uploaded.push(url);
        continue;
      }

      const contentType = imgRes.headers.get("content-type") || "image/jpeg";
      const ext = contentType.includes("png")
        ? "png"
        : contentType.includes("webp")
        ? "webp"
        : "jpg";
      const buffer = Buffer.from(await imgRes.arrayBuffer());
      const path = `uploads/courtesy_${tenantId}_${Date.now()}_${i}.${ext}`;

      const { error } = await admin.storage
        .from("property-photos")
        .upload(path, buffer, { contentType, upsert: true });

      if (!error) {
        const { data: pub } = admin.storage
          .from("property-photos")
          .getPublicUrl(path);
        uploaded.push(pub?.publicUrl || url);
      } else {
        uploaded.push(url);
      }
    } catch {
      uploaded.push(url);
    }
  }

  return uploaded;
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawAreas = String(
    req.nextUrl.searchParams.get("area") || "Jacksonville, FL"
  ).trim();
  const officeName = String(
    req.nextUrl.searchParams.get("office") || ""
  ).trim();

  // Support multiple cities separated by semicolon or pipe (e.g. "Jacksonville, FL; Orange Park, FL")
  const cityList = rawAreas
    .split(/[;|]+/)
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 5);

  // Exclude listings already in this user's workspace
  const existingKeys = new Set<string>();
  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.tenant_id) {
    const { data: existingRows } = await supabase
      .from("listings")
      .select("address")
      .eq("tenant_id", profile.tenant_id);
    (existingRows || []).forEach((r) => {
      if (r.address) existingKeys.add(normalizeAddrKey(r.address));
    });
  }

  const suggestions: CourtesySuggestion[] = [];
  const seenAddrKeys = new Set<string>(existingKeys);
  const perCityTarget = Math.max(8, Math.ceil(25 / Math.max(1, cityList.length)));

  for (const area of cityList) {
    const cityFallback = area.split(",")[0]?.trim() || area;
    const stateFallback =
      area.split(",")[1]?.trim().slice(0, 2).toUpperCase() || "FL";

    const qPrimary = officeName
      ? `(site:zillow.com/homedetails OR site:realtor.com/realestateandhomes-detail) "${area}" "${officeName}" "for sale"`
      : `(site:zillow.com/homedetails OR site:realtor.com/realestateandhomes-detail) "${area}" "for sale"`;

    let results = await searchGoogleViaSerper(qPrimary, perCityTarget + 5);

    // If office-filtered search returned few results, broaden to all active listings in that city
    if (results.length < 5 && officeName) {
      const qBroad = `(site:zillow.com/homedetails OR site:realtor.com/realestateandhomes-detail) "${area}" "for sale"`;
      const extra = await searchGoogleViaSerper(qBroad, perCityTarget + 5);
      results = [...results, ...extra];
    }

    // Fallback to Bing RSS if SERPER_API_KEY is not configured
    if (results.length === 0) {
      results = await searchBingRss(
        `site:zillow.com/homedetails "${area}" "for sale"`
      );
    }

    for (const item of results) {
      const link = String(item.link || "").trim();
      const isZillow = /zillow\.com\/homedetails\//i.test(link);
      const isRealtor = /realtor\.com\/realestateandhomes-detail\//i.test(link);
      const isRedfin = /redfin\.com\/[A-Z]{2}\//i.test(link);
      if (!isZillow && !isRealtor && !isRedfin) continue;

      const title = String(item.title || "");
      const snippet = String(item.snippet || "");
      const combined = `${title} ${snippet}`;

      if (/\b(pending|under contract|sold|off market)\b/i.test(combined)) {
        continue;
      }

      const addrParts = isZillow
        ? parseAddressPartsFromZillowUrl(link)
        : parseAddressPartsFromText(title, cityFallback, stateFallback);

      const finalFullAddr =
        addrParts.full ||
        parseAddressPartsFromText(title, cityFallback, stateFallback).full;

      if (!finalFullAddr || finalFullAddr.length < 8) continue;

      const addrKey = normalizeAddrKey(finalFullAddr);
      if (seenAddrKeys.has(addrKey)) continue;
      seenAddrKeys.add(addrKey);

      const specs = extractSpecsFromText(combined);
      const isSameOffice = Boolean(
        officeName && combined.toLowerCase().includes(officeName.toLowerCase())
      );
      const scored = scoreLeadPotential({
        price: specs.price,
        beds: specs.beds,
        isSameOffice,
      });

      suggestions.push({
        id: link,
        address: finalFullAddr,
        street: addrParts.street,
        city: addrParts.city || cityFallback,
        state: addrParts.state || stateFallback,
        zipCode: addrParts.zipCode,
        price: specs.price,
        beds: specs.beds,
        baths: specs.baths,
        sqft: specs.sqft,
        courtesyOf:
          specs.courtesyOf ||
          (officeName
            ? `${officeName} (Verify Listing Agent Name)`
            : "Verify Listing Agent Name"),
        imageUrl: null,
        imageUrls: [],
        listingUrl: link,
        sourceSite: isZillow ? "Zillow" : isRealtor ? "Realtor.com" : "Redfin",
        leadScore: scored.score,
        whyGoodLeadMagnet: scored.reason,
        isSameOffice,
      });

      if (suggestions.length >= 25) break;
    }

    if (suggestions.length >= 25) break;
  }

  suggestions.sort((a, b) => b.leadScore - a.leadScore);

  return NextResponse.json({
    hasGoogleSearchKey: Boolean(process.env.SERPER_API_KEY),
    recommendation:
      "Recommended: Use active listings from your own brokerage/office whenever possible, and obtain quick written/text permission from the listing agent before advertising.",
    zillowSearchUrl: `https://www.zillow.com/homes/${encodeURIComponent(
      cityList[0] || "Jacksonville, FL"
    )}_rb/`,
    suggestions: suggestions.slice(0, 25),
  });
}

// POST: Pulls ALL real photos from Zillow / Realtor.com / Redfin (or Google fallback) and uploads them to Supabase Storage
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  const body = await req.json().catch(() => ({}));
  const listingUrl = String(body.zillowUrl || body.listingUrl || "").trim();
  const fallbackAddrInput = String(body.address || "").trim();

  if (!listingUrl && !fallbackAddrInput) {
    return NextResponse.json(
      { error: "Provide a listing URL or address." },
      { status: 400 }
    );
  }

  const parsedZillow = listingUrl
    ? parseAddressPartsFromZillowUrl(listingUrl)
    : { full: fallbackAddrInput, street: "", city: "", state: "", zipCode: "" };

  let titleText = "";
  let descText = "";
  let ogImage: string | null = null;
  let galleryPhotos: string[] = [];

  const urlsToTry: string[] = [];
  if (listingUrl) urlsToTry.push(listingUrl);

  // If Serper is configured and we have an address, also find Realtor.com / Redfin backup URLs for photos
  if (process.env.SERPER_API_KEY && (parsedZillow.full || fallbackAddrInput)) {
    const altResults = await searchGoogleViaSerper(
      `"${parsedZillow.full || fallbackAddrInput}" (site:realtor.com OR site:redfin.com OR site:zillow.com)`,
      4
    );
    for (const r of altResults) {
      if (r.link && !urlsToTry.includes(r.link)) {
        urlsToTry.push(r.link);
      }
    }
  }

  for (const targetUrl of urlsToTry) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        if (!titleText) {
          titleText =
            html.match(
              /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i
            )?.[1] ||
            html.match(/<title>([^<]+)<\/title>/i)?.[1] ||
            "";
        }
        if (!descText) {
          descText =
            html.match(
              /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i
            )?.[1] ||
            html.match(
              /<meta[^>]+name="description"[^>]+content="([^"]+)"/i
            )?.[1] ||
            "";
        }
        const pageOg =
          html.match(
            /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i
          )?.[1] || null;
        if (!ogImage && pageOg) ogImage = pageOg;

        const extracted = extractAllPhotosFromHtml(html, pageOg);
        if (extracted.length > galleryPhotos.length) {
          galleryPhotos = extracted;
        }
        if (galleryPhotos.length >= 6) break;
      }
    } catch {}
  }

  const combined = `${titleText} ${descText}`;
  const specs = extractSpecsFromText(combined);
  const finalAddress =
    parsedZillow.full ||
    parseAddressPartsFromText(titleText).full ||
    fallbackAddrInput ||
    "Courtesy Listing Property";

  // Copy & upload all extracted photos into Supabase Storage so they are permanently hosted
  const hostedPhotos =
    galleryPhotos.length > 0
      ? await uploadPhotosToSupabase(
          galleryPhotos,
          profile?.tenant_id || "shared"
        )
      : [];

  return NextResponse.json({
    extracted: {
      address: finalAddress,
      street: parsedZillow.street,
      city: parsedZillow.city,
      state: parsedZillow.state,
      zipCode: parsedZillow.zipCode,
      price: specs.price,
      beds: specs.beds,
      baths: specs.baths,
      sqft: specs.sqft,
      courtesyOf: specs.courtesyOf,
      imageUrl: hostedPhotos[0] || null,
      imageUrls: hostedPhotos,
      description: descText || null,
      photoNotice:
        hostedPhotos.length === 0
          ? "Zillow/Realtor blocked automated photo download for this link — upload the real photos below so your landing page uses the actual property images."
          : `Copied & uploaded ${hostedPhotos.length} real listing photo(s) to your workspace.`,
    },
  });
}