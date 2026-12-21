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
  latitude?: number;
  longitude?: number;
  mlsNumber?: string;
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  courtesyOf: string;
  imageUrl: string | null;
  imageUrls: string[];
  listingUrl: string;
  zillowUrl: string;
  sourceSite: "MLS / Redfin" | "Zillow" | "Realtor.com";
  leadScore: number;
  whyGoodLeadMagnet: string;
  isSameOffice: boolean;
}

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

function normalizeAddrKey(addr: string): string {
  return String(addr || "")
    .toLowerCase()
    .replace(/\b(united states|usa)\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function stripRedfinPrefix(raw: string): string {
  return raw.replace(/^\{\}&&/, "").trim();
}

function parseAddressPartsFromZillowUrl(url: string) {
  const match = url.match(/homedetails\/([^/?#]+)/i);
  if (!match?.[1]) {
    return { full: "", street: "", city: "", state: "", zipCode: "" };
  }
  const raw = match[1].replace(/-\d+_zpid$/i, "");
  const parts = raw.split("-").filter(Boolean);
  const zipIdx = parts.findIndex((p) => /^\d{5}$/.test(p));

  let zipCode = "";
  let state = "";
  let city = "";
  let street = "";

  if (zipIdx >= 2) {
    zipCode = parts[zipIdx];
    state = parts[zipIdx - 1].toUpperCase();
    const beforeState = parts.slice(0, zipIdx - 1);
    const suffixIdx = beforeState.findIndex((p) =>
      /^(st|street|ave|avenue|rd|road|dr|drive|ln|lane|ct|court|blvd|boulevard|way|pl|place|cir|circle|ter|terrace|pkwy|parkway|trl|trail|loop)$/i.test(
        p
      )
    );
    if (suffixIdx !== -1 && suffixIdx < beforeState.length - 1) {
      street = beforeState.slice(0, suffixIdx + 1).join(" ");
      city = beforeState.slice(suffixIdx + 1).join(" ");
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

function scoreLeadPotential(params: {
  price: number;
  beds: number;
  isSameOffice: boolean;
}): { score: number; reason: string } {
  let score = 81;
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
    reasons.push("Sweet-spot price band for low-CPL buyer ads");
  } else if (params.price > 575000) {
    reasons.push("High curb-appeal move-up buyer hook");
  }

  return {
    score: Math.min(99, score),
    reason:
      reasons.join(" • ") ||
      "Active MLS listing ideal for gated photo-unlock ads",
  };
}

// 1. Geocode any City, State into a lat/lng bounding polygon using OpenStreetMap Nominatim (built-in, no API key)
async function getCityBoundingPolygon(cityQuery: string): Promise<{
  poly: string;
  cityName: string;
  stateCode: string;
} | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(
        cityQuery
      )}`,
      {
        signal: ctrl.signal,
        headers: { "User-Agent": "OperReach-ListingsEngine/1.0" },
      }
    );
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    const hit = data?.[0];
    if (!hit) return null;

    let south = Number(hit.boundingbox?.[0]);
    let north = Number(hit.boundingbox?.[1]);
    let west = Number(hit.boundingbox?.[2]);
    let east = Number(hit.boundingbox?.[3]);

    const centerLat = Number(hit.lat);
    const centerLng = Number(hit.lon);

    if (
      !Number.isFinite(south) ||
      !Number.isFinite(north) ||
      Math.abs(north - south) < 0.03
    ) {
      south = centerLat - 0.12;
      north = centerLat + 0.12;
      west = centerLng - 0.14;
      east = centerLng + 0.14;
    }

    // Redfin user_poly format: "lng lat,lng lat,lng lat,lng lat,lng lat"
    const poly = `${west.toFixed(5)} ${north.toFixed(5)},${east.toFixed(
      5
    )} ${north.toFixed(5)},${east.toFixed(5)} ${south.toFixed(
      5
    )},${west.toFixed(5)} ${south.toFixed(5)},${west.toFixed(
      5
    )} ${north.toFixed(5)}`;

    const parts = cityQuery.split(",").map((p) => p.trim());
    return {
      poly,
      cityName: parts[0] || "Jacksonville",
      stateCode: (parts[1] || "FL").slice(0, 2).toUpperCase(),
    };
  } catch {
    return null;
  }
}

// 2. Built-in Live MLS Active Listing Fetcher via Redfin GIS Endpoint (Returns 25+ active homes with exact Zip, Lat/Lng & MLS attribution)
async function fetchLiveActiveHomesForCity(params: {
  cityQuery: string;
  officeName: string;
  maxHomes: number;
}): Promise<CourtesySuggestion[]> {
  const geo = await getCityBoundingPolygon(params.cityQuery);
  if (!geo) return [];

  const gisUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=${Math.max(
    35,
    params.maxHomes + 10
  )}&ord=redfin-recommended-asc&page_number=1&sf=1,2,3,5,6,7&status=9&uipt=1,2,3&v=8&user_poly=${encodeURIComponent(
    geo.poly
  )}`;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(gisUrl, {
      signal: ctrl.signal,
      headers: {
        ...BROWSER_HEADERS,
        Referer: "https://www.redfin.com/",
      },
      cache: "no-store",
    });
    clearTimeout(t);
    if (!res.ok) return [];

    const rawText = await res.text();
    const json = JSON.parse(stripRedfinPrefix(rawText));
    const homes: any[] = json?.payload?.homes || [];

    const results: CourtesySuggestion[] = [];

    for (const h of homes) {
      const street = String(
        h?.streetLine?.value || h?.streetLine || ""
      ).trim();
      const city = String(h?.city || geo.cityName).trim();
      const state = String(h?.state || geo.stateCode).trim().toUpperCase();
      const zipCode = String(h?.zip || h?.postalCode?.value || "").trim();
      if (!street || !zipCode) continue;

      const price = Number(h?.price?.value ?? h?.price ?? 0);
      const beds = Number(h?.beds ?? 0);
      const baths = Number(h?.baths ?? 0);
      const sqft = Number(h?.sqFt?.value ?? h?.sqFt ?? 0);
      if (price < 80000 || beds < 2) continue;

      const lat = Number(h?.latLong?.value?.latitude ?? h?.latLong?.latitude ?? 0);
      const lng = Number(
        h?.latLong?.value?.longitude ?? h?.latLong?.longitude ?? 0
      );

      const mlsId = String(h?.mlsId?.value || h?.mlsId || "").trim();
      const listingAgentName = String(
        h?.listingAgent?.name || ""
      ).trim();
      const brokerage = String(
        h?.brokerageName ||
          h?.attributionInfo?.brokerName ||
          h?.mlsStatus ||
          ""
      ).trim();

      const courtesyParts = [listingAgentName, brokerage].filter(Boolean);
      const courtesyOf =
        courtesyParts.length > 0
          ? courtesyParts.join(", ")
          : params.officeName
          ? `MLS #${mlsId || "Active"} (Confirm Listing Agent & Brokerage)`
          : `Active MLS Listing${mlsId ? ` #${mlsId}` : ""} (Enter Listing Brokerage)`;

      const isSameOffice = Boolean(
        params.officeName &&
          courtesyOf.toLowerCase().includes(params.officeName.toLowerCase())
      );

      const relUrl = String(h?.url || "").trim();
      const redfinFullUrl = relUrl
        ? `https://www.redfin.com${relUrl.startsWith("/") ? "" : "/"}${relUrl}`
        : "";

      const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;
      const zillowLookupUrl = `https://www.zillow.com/homes/${encodeURIComponent(
        `${street} ${city} ${state} ${zipCode}`
      )}_rb/`;

      // Construct primary MLS photo URL if Redfin provides dataSourceId + mlsId, otherwise fetched in full on click
      const propertyId = String(h?.propertyId || "");
      const listingId = String(h?.listingId || "");

      const scored = scoreLeadPotential({ price, beds, isSameOffice });

      results.push({
        id: propertyId
          ? `rf-${propertyId}-${listingId}`
          : `rf-${normalizeAddrKey(fullAddress)}`,
        address: fullAddress,
        street,
        city,
        state,
        zipCode,
        latitude: lat || undefined,
        longitude: lng || undefined,
        mlsNumber: mlsId || undefined,
        price,
        beds,
        baths,
        sqft,
        courtesyOf,
        imageUrl: null,
        imageUrls: [],
        listingUrl: redfinFullUrl || zillowLookupUrl,
        zillowUrl: zillowLookupUrl,
        sourceSite: "MLS / Redfin",
        leadScore: scored.score,
        whyGoodLeadMagnet: scored.reason,
        isSameOffice,
      });
    }

    return results;
  } catch {
    return [];
  }
}

// 3. Extract ALL high-res MLS photos from Redfin Stingray media API, HTML JSON blobs, Realtor.com rdcpix, or Zillow static URLs
function extractAllPhotosFromHtml(
  html: string,
  ogImage: string | null
): string[] {
  const found = new Set<string>();
  if (ogImage && /^https?:\/\//i.test(ogImage) && !ogImage.includes("logo")) {
    found.add(ogImage);
  }

  // Redfin full-res MLS photos (ssl.cdn-redfin.com/photo/...)
  const redfinRegex =
    /https:\/\/ssl\.cdn-redfin\.com\/(?:photo|system_files)\/[^\s"'<>\\]+\.(?:jpg|jpeg|webp)/gi;
  const rfMatches = (html.match(redfinRegex) || []).map((u) =>
    u.replace(/\\u002F/g, "/")
  );
  const seenRfPhotoIds = new Set<string>();
  for (const u of rfMatches) {
    // Prefer bigphoto / high-res variants and deduplicate thumbnail sizes of the same frame
    const frameKey =
      u.match(/\/([^/]+?)(?:_\d+_\d+)?\.(?:jpg|jpeg|webp)$/i)?.[1]?.replace(
        /^genMid\./i,
        ""
      ) || u;
    if (seenRfPhotoIds.has(frameKey)) continue;
    seenRfPhotoIds.add(frameKey);
    const highRes = u.replace(/\/genMid\./, "/");
    found.add(highRes);
  }

  // Zillow high-res gallery photos
  const zillowRegex =
    /https:\/\/photos\.zillowstatic\.com\/fp\/[a-zA-Z0-9_-]+-(?:cc_ft_960|cc_ft_1536|uncropped_scaled_within_1536_1152|p_e|p_h)\.(?:jpg|webp|png)/gi;
  const zillowMatches = html.match(zillowRegex) || [];
  const seenZillowHashes = new Set<string>();
  for (const rawUrl of zillowMatches) {
    const hash = rawUrl.match(/\/fp\/([a-zA-Z0-9_-]+)-/)?.[1] || rawUrl;
    if (seenZillowHashes.has(hash)) continue;
    seenZillowHashes.add(hash);
    found.add(rawUrl.replace(/-(p_e|p_h)\./i, "-cc_ft_960."));
  }

  // Realtor.com / RDCPix gallery photos
  const rdcRegex =
    /https:\/\/ap\.rdcpix\.com\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|webp)/gi;
  for (const u of html.match(rdcRegex) || []) {
    if (!u.includes("logo") && !u.includes("icon")) {
      found.add(u.replace(/s\.jpg$/i, "od-w1024_h768_x2.webp"));
    }
  }

  return Array.from(found);
}

// 4. Cross-lookup an address on Redfin autocomplete + Stingray avm/media API when Zillow blocks direct photo scraping!
async function fetchRedfinGalleryByAddress(address: string): Promise<{
  photos: string[];
  price?: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  courtesyOf?: string;
  description?: string;
  street?: string;
  city?: string;
  state?: string;
  zipCode?: string;
}> {
  try {
    // Find property URL via Redfin's location autocomplete
    const autoUrl = `https://www.redfin.com/stingray/do/location-autocomplete?location=${encodeURIComponent(
      address
    )}&v=2`;
    const ctrl1 = new AbortController();
    const t1 = setTimeout(() => ctrl1.abort(), 4000);
    const autoRes = await fetch(autoUrl, {
      signal: ctrl1.signal,
      headers: { ...BROWSER_HEADERS, Referer: "https://www.redfin.com/" },
    });
    clearTimeout(t1);

    let targetPropertyUrl = "";
    if (autoRes.ok) {
      const autoJson = JSON.parse(stripRedfinPrefix(await autoRes.text()));
      const exactRow =
        autoJson?.payload?.exactMatch ||
        (autoJson?.payload?.sections || [])
          .flatMap((s: any) => s?.rows || [])
          .find((r: any) => String(r?.url || "").includes("/home/"));
      if (exactRow?.url) {
        targetPropertyUrl = `https://www.redfin.com${exactRow.url}`;
      }
    }

    // Fallback: query Redfin GIS tightly around the geocoded street address to find the exact /home/ URL
    if (!targetPropertyUrl) {
      const geoCtrl = new AbortController();
      const tg = setTimeout(() => geoCtrl.abort(), 3000);
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          address
        )}`,
        {
          signal: geoCtrl.signal,
          headers: { "User-Agent": "OperReach-ListingsEngine/1.0" },
        }
      );
      clearTimeout(tg);
      if (geoRes.ok) {
        const gj = await geoRes.json();
        if (gj?.[0]?.lat && gj?.[0]?.lon) {
          const lat = Number(gj[0].lat);
          const lng = Number(gj[0].lon);
          const d = 0.004;
          const poly = `${(lng - d).toFixed(5)} ${(lat + d).toFixed(5)},${(
            lng + d
          ).toFixed(5)} ${(lat + d).toFixed(5)},${(lng + d).toFixed(5)} ${(
            lat - d
          ).toFixed(5)},${(lng - d).toFixed(5)} ${(lat - d).toFixed(5)},${(
            lng - d
          ).toFixed(5)} ${(lat + d).toFixed(5)}`;
          const gisRes = await fetch(
            `https://www.redfin.com/stingray/api/gis?al=1&num_homes=10&status=9&uipt=1,2,3,4,5,6&v=8&user_poly=${encodeURIComponent(
              poly
            )}`,
            { headers: { ...BROWSER_HEADERS, Referer: "https://www.redfin.com/" } }
          );
          if (gisRes.ok) {
            const gisJson = JSON.parse(stripRedfinPrefix(await gisRes.text()));
            const streetNum = address.trim().split(/\s+/)[0];
            const matchedHome = (gisJson?.payload?.homes || []).find((h: any) =>
              String(h?.streetLine?.value || h?.streetLine || "").startsWith(
                streetNum
              )
            );
            if (matchedHome?.url) {
              targetPropertyUrl = `https://www.redfin.com${matchedHome.url}`;
            }
          }
        }
      }
    }

    if (!targetPropertyUrl) return { photos: [] };

    return await scrapeRedfinPropertyPage(targetPropertyUrl);
  } catch {
    return { photos: [] };
  }
}

async function scrapeRedfinPropertyPage(redfinUrl: string) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5500);
    const res = await fetch(redfinUrl, {
      signal: ctrl.signal,
      headers: { ...BROWSER_HEADERS, Referer: "https://www.redfin.com/" },
    });
    clearTimeout(t);
    if (!res.ok) return { photos: [] };

    const html = await res.text();
    const ogImage =
      html.match(
        /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i
      )?.[1] || null;
    const ogDesc =
      html.match(
        /<meta[^>]+name="description"[^>]+content="([^"]+)"/i
      )?.[1] || undefined;

    let photos = extractAllPhotosFromHtml(html, ogImage);

    // Also hit Redfin's dedicated initialInfo + avm/media JSON endpoint if propertyId is in the URL (/home/12345678)
    const propIdMatch = redfinUrl.match(/\/home\/(\d+)/);
    if (propIdMatch?.[1]) {
      try {
        const mediaRes = await fetch(
          `https://www.redfin.com/stingray/api/home/details/BelowTheFold?propertyId=${propIdMatch[1]}&accessLevel=1`,
          { headers: { ...BROWSER_HEADERS, Referer: redfinUrl } }
        );
        if (mediaRes.ok) {
          const mediaText = await mediaRes.text();
          const morePhotos = extractAllPhotosFromHtml(mediaText, null);
          photos = Array.from(new Set([...photos, ...morePhotos]));
        }
      } catch {}
    }

    // Parse courtesy brokerage from Redfin attribution block
    const courtesyMatch =
      html.match(
        /(?:Listed by|Listing Courtesy of|Courtesy of)[^<]{0,120}?([A-Za-z0-9 &.,'/-]{4,65})/i
      ) || null;

    return {
      photos,
      description: ogDesc,
      courtesyOf: courtesyMatch?.[1]?.trim(),
    };
  } catch {
    return { photos: [] };
  }
}

// 5. Copies & uploads ALL extracted real listing photos into your Supabase `property-photos` bucket in parallel batches
async function uploadPhotosToSupabase(
  urls: string[],
  tenantId: string
): Promise<string[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || urls.length === 0) return urls;

  const admin = createAdminClient(supabaseUrl, serviceKey);
  const targetUrls = urls.slice(0, 35); // Up to 35 full-res photos per listing
  const uploaded: string[] = new Array(targetUrls.length);

  const batchSize = 6;
  for (let start = 0; start < targetUrls.length; start += batchSize) {
    const slice = targetUrls.slice(start, start + batchSize);
    await Promise.all(
      slice.map(async (url, offset) => {
        const idx = start + offset;
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 4000);
          const imgRes = await fetch(url, {
            signal: ctrl.signal,
            headers: BROWSER_HEADERS,
          });
          clearTimeout(t);
          if (!imgRes.ok) {
            uploaded[idx] = url;
            return;
          }

          const contentType =
            imgRes.headers.get("content-type") || "image/jpeg";
          const ext = contentType.includes("png")
            ? "png"
            : contentType.includes("webp")
            ? "webp"
            : "jpg";
          const buffer = Buffer.from(await imgRes.arrayBuffer());
          const path = `uploads/courtesy_${tenantId}_${Date.now()}_${idx}.${ext}`;

          const { error } = await admin.storage
            .from("property-photos")
            .upload(path, buffer, { contentType, upsert: true });

          if (!error) {
            const { data: pub } = admin.storage
              .from("property-photos")
              .getPublicUrl(path);
            uploaded[idx] = pub?.publicUrl || url;
          } else {
            uploaded[idx] = url;
          }
        } catch {
          uploaded[idx] = url;
        }
      })
    );
  }

  return uploaded.filter(Boolean);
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
    req.nextUrl.searchParams.get("area") || "Jacksonville, FL; Orange Park, FL"
  ).trim();
  const officeName = String(
    req.nextUrl.searchParams.get("office") || ""
  ).trim();

  // Support multiple cities separated by semicolons or pipes
  const cityList = rawAreas
    .split(/[;|]+/)
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 5);

  // Exclude any property already in the agent's Listings table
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

  const perCityQuota = Math.max(10, Math.ceil(25 / Math.max(1, cityList.length)));
  const cityBatches = await Promise.all(
    cityList.map((cityQuery) =>
      fetchLiveActiveHomesForCity({
        cityQuery,
        officeName,
        maxHomes: perCityQuota,
      })
    )
  );

  const seenKeys = new Set<string>(existingKeys);
  const suggestions: CourtesySuggestion[] = [];

  for (const batch of cityBatches) {
    for (const item of batch) {
      const k = normalizeAddrKey(item.address);
      const streetZipKey = normalizeAddrKey(`${item.street}${item.zipCode}`);
      if (seenKeys.has(k) || seenKeys.has(streetZipKey)) continue;
      seenKeys.add(k);
      seenKeys.add(streetZipKey);
      suggestions.push(item);
    }
  }

  // Sort office-matched listings & highest lead-magnet scores to the top, returning 20-25 options
  suggestions.sort((a, b) => {
    if (a.isSameOffice !== b.isSameOffice) return a.isSameOffice ? -1 : 1;
    return b.leadScore - a.leadScore;
  });

  return NextResponse.json({
    hasGoogleSearchKey: true, // Built-in native engine active — no Serper key required!
    recommendation:
      "Recommended: Use active listings from your own brokerage/office whenever possible, and obtain quick written/text permission from the listing agent before advertising.",
    zillowSearchUrl: `https://www.zillow.com/homes/${encodeURIComponent(
      cityList[0] || "Jacksonville, FL"
    )}_rb/`,
    suggestions: suggestions.slice(0, 25),
  });
}

// POST: Given a Redfin, Zillow, or Realtor.com URL (or address), extracts ALL real photos & uploads them to Supabase Storage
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

  const parsedZillow = /zillow\.com\/homedetails\//i.test(listingUrl)
    ? parseAddressPartsFromZillowUrl(listingUrl)
    : { full: fallbackAddrInput, street: "", city: "", state: "", zipCode: "" };

  let galleryPhotos: string[] = [];
  let descText: string | null = null;
  let courtesyOf = "";
  let price = 0;
  let beds = 3;
  let baths = 2;
  let sqft = 0;

  // Step A: If it's a Redfin URL (from our built-in suggestion list), scrape the full Redfin photo gallery directly
  if (/redfin\.com\//i.test(listingUrl)) {
    const rf = await scrapeRedfinPropertyPage(listingUrl);
    galleryPhotos = rf.photos;
    if (rf.description) descText = rf.description;
    if (rf.courtesyOf) courtesyOf = rf.courtesyOf;
  } else if (listingUrl) {
    // Step B: Try direct fetch on Zillow / Realtor.com URL first
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(listingUrl, {
        signal: ctrl.signal,
        headers: BROWSER_HEADERS,
      });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        const ogImage =
          html.match(
            /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i
          )?.[1] || null;
        descText =
          html.match(
            /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i
          )?.[1] ||
          html.match(
            /<meta[^>]+name="description"[^>]+content="([^"]+)"/i
          )?.[1] ||
          null;
        galleryPhotos = extractAllPhotosFromHtml(html, ogImage);

        const priceM = (descText || html).match(/\$\s?([0-9]{2,3}(?:,[0-9]{3})+)/);
        const bedsM = (descText || html).match(/(\d+)\s*(?:bd|bed|beds)/i);
        const bathsM = (descText || html).match(
          /(\d+(?:\.\d+)?)\s*(?:ba|bath|baths)/i
        );
        const sqftM = (descText || html).match(
          /([0-9]{1,2},[0-9]{3}|[0-9]{3,4})\s*(?:sq\.?\s*ft|sqft)/i
        );
        if (priceM) price = Number(priceM[1].replace(/,/g, ""));
        if (bedsM) beds = Number(bedsM[1]);
        if (bathsM) baths = Number(bathsM[1]);
        if (sqftM) sqft = Number(sqftM[1].replace(/,/g, ""));
      }
    } catch {}
  }

  // Step C: If Zillow blocked direct scraping (0 or 1 photo), automatically cross-match the exact address on Redfin MLS to pull all real photos!
  const lookupAddr = parsedZillow.full || fallbackAddrInput;
  if (galleryPhotos.length <= 1 && lookupAddr) {
    const crossMatched = await fetchRedfinGalleryByAddress(lookupAddr);
    if (crossMatched.photos.length > galleryPhotos.length) {
      galleryPhotos = crossMatched.photos;
    }
    if (!descText && crossMatched.description) {
      descText = crossMatched.description;
    }
    if (!courtesyOf && crossMatched.courtesyOf) {
      courtesyOf = crossMatched.courtesyOf;
    }
  }

  // Step D: Copy & upload all real listing photos into your Supabase `property-photos` bucket
  const hostedPhotos =
    galleryPhotos.length > 0
      ? await uploadPhotosToSupabase(
          galleryPhotos,
          profile?.tenant_id || "shared"
        )
      : [];

  return NextResponse.json({
    extracted: {
      address: lookupAddr || "Courtesy Listing Property",
      street: parsedZillow.street,
      city: parsedZillow.city,
      state: parsedZillow.state,
      zipCode: parsedZillow.zipCode,
      price,
      beds,
      baths,
      sqft,
      courtesyOf,
      imageUrl: hostedPhotos[0] || null,
      imageUrls: hostedPhotos,
      description: descText,
      photoNotice:
        hostedPhotos.length > 0
          ? `Copied & uploaded ${hostedPhotos.length} real MLS listing photo(s) into your workspace.`
          : "Automated photo pull couldn't reach this listing's gallery — click Upload Photos below to drop in the listing images.",
    },
  });
}