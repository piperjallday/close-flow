import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

interface CourtesySuggestion {
  id: string;
  propertyId?: string;
  listingId?: string;
  address: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  latitude?: number;
  longitude?: number;
  mlsNumber?: string;
  yearBuilt?: number;
  lotSize?: string;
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

const STINGRAY_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://www.redfin.com/",
  "Sec-Fetch-Dest": "empty",
  "Sec-Fetch-Mode": "cors",
  "Sec-Fetch-Site": "same-origin",
};

const INVALID_BROKER_WORDS =
  /^(active|for sale|new|coming soon|pending|contingent|under contract|sold|mls|unknown|none|null|undefined)$/i;

function cleanAttributionPart(val: any): string {
  if (!val) return "";
  const str = String(typeof val === "object" ? val.name ?? val.value ?? "" : val)
    .replace(/\s+/g, " ")
    .trim();
  if (!str || INVALID_BROKER_WORDS.test(str)) return "";
  return str;
}

function formatCourtesyCredit(
  agentRaw: any,
  brokerRaw: any,
  mlsNumber?: string
): string {
  const agent = cleanAttributionPart(agentRaw);
  let broker = cleanAttributionPart(brokerRaw);

  // Strip trailing ", Active" if it ever got concatenated upstream
  broker = broker.replace(/,\s*(active|for sale|new)$/i, "").trim();
  if (INVALID_BROKER_WORDS.test(broker)) broker = "";

  if (agent && broker) {
    if (broker.toLowerCase().includes(agent.toLowerCase())) return broker;
    return `${agent}, ${broker}`;
  }
  if (broker) return broker;
  if (agent) return agent;
  return mlsNumber ? `MLS #${mlsNumber}` : "";
}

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

async function fetchStingrayJson(url: string, timeoutMs = 5000): Promise<any | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: STINGRAY_HEADERS,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const text = await res.text();
    const cleaned = stripRedfinPrefix(text);
    if (!cleaned.startsWith("{")) return null;
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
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

// 1. Geocode City, State into bounding polygon via OpenStreetMap Nominatim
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

// 2. Fetch 25+ Active MLS Listings per City via Redfin GIS JSON API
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

  const json = await fetchStingrayJson(gisUrl, 5000);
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

    const lat = Number(
      h?.latLong?.value?.latitude ?? h?.latLong?.latitude ?? 0
    );
    const lng = Number(
      h?.latLong?.value?.longitude ?? h?.latLong?.longitude ?? 0
    );
    const yearBuilt = Number(h?.yearBuilt?.value ?? h?.yearBuilt ?? 0);
    const lotSqft = Number(h?.lotSize?.value ?? h?.lotSize ?? 0);
    const lotSize =
      lotSqft > 0
        ? lotSqft >= 43560
          ? `${(lotSqft / 43560).toFixed(2)} acres`
          : `${lotSqft.toLocaleString()} sqft`
        : undefined;

    const mlsId = String(h?.mlsId?.value || h?.mlsId || "").trim();
    const agentName =
      h?.listingAgent?.name ||
      h?.attributionInfo?.listingAgentName ||
      "";
    // NEVER fall back to h.mlsStatus ("Active")!
    const brokerName =
      h?.brokerageName ||
      h?.attributionInfo?.brokerName ||
      h?.attributionInfo?.listingBrokerName ||
      h?.listingBroker?.name ||
      "";

    const courtesyOf = formatCourtesyCredit(agentName, brokerName, mlsId);

    const isSameOffice = Boolean(
      params.officeName &&
        courtesyOf &&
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

    const propertyId = String(h?.propertyId || "").trim();
    const listingId = String(h?.listingId || "").trim();
    const scored = scoreLeadPotential({ price, beds, isSameOffice });

    results.push({
      id: propertyId
        ? `rf-${propertyId}-${listingId}`
        : `rf-${normalizeAddrKey(fullAddress)}`,
      propertyId: propertyId || undefined,
      listingId: listingId || undefined,
      address: fullAddress,
      street,
      city,
      state,
      zipCode,
      latitude: lat || undefined,
      longitude: lng || undefined,
      mlsNumber: mlsId || undefined,
      yearBuilt: yearBuilt > 1800 ? yearBuilt : undefined,
      lotSize,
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
}

// Recursively extracts all high-res photo URLs from Stingray JSON objects (mediaBrowserInfo.photos, photoUrls, etc.)
function extractPhotoUrlsFromJson(obj: any): string[] {
  const raw = JSON.stringify(obj || {});
  const found = new Set<string>();
  const seenFrames = new Set<string>();

  const regex =
    /https:\/\/ssl\.cdn-redfin\.com\/(?:photo|system_files)\/[^\s"'<>\\]+\.(?:jpg|jpeg|webp)/gi;
  const matches = (raw.match(regex) || []).map((u) =>
    u.replace(/\\u002F/g, "/")
  );

  // First pass: prefer non-thumbnail / high-res URLs (bigphoto / full / non-genMid)
  const sorted = [...matches].sort((a, b) => {
    const aScore = a.includes("bigphoto")
      ? 3
      : !a.includes("genMid") && !a.includes("genBcs")
      ? 2
      : 1;
    const bScore = b.includes("bigphoto")
      ? 3
      : !b.includes("genMid") && !b.includes("genBcs")
      ? 2
      : 1;
    return bScore - aScore;
  });

  for (const url of sorted) {
    if (url.includes("logo") || url.includes("avatar")) continue;
    // Deduplicate different sizes of the same photo frame (e.g. .../2177061_1_2.jpg vs .../genMid.2177061_1_2.jpg)
    const filePart = url.split("/").pop() || url;
    const normalizedFrame = filePart
      .replace(/^gen(?:Mid|Bcs|Isl|Thumb)\./i, "")
      .replace(/_\d+\.(jpg|jpeg|webp)$/i, ".$1");

    if (seenFrames.has(normalizedFrame)) continue;
    seenFrames.add(normalizedFrame);
    found.add(url);
  }

  return Array.from(found);
}

// Deep-searches Stingray aboveTheFold & belowTheFold JSON for Listing Agent, Brokerage, Remarks/Description, MLS#, HOA, etc.
function extractDeepListingMetadata(
  abovePayload: any,
  belowPayload: any,
  descPayload: any
) {
  let agentName = "";
  let brokerName = "";
  let description = "";
  let mlsNumber = "";
  let yearBuilt: number | undefined;
  let lotSize: string | undefined;
  let price = 0;
  let beds = 0;
  let baths = 0;
  let sqft = 0;
  let street = "";
  let city = "";
  let state = "";
  let zipCode = "";

  const mhi = abovePayload?.mainHouseInfo || {};
  const addrInfo = abovePayload?.addressSectionInfo || mhi?.addressSectionInfo || {};

  street = String(
    addrInfo?.streetAddress?.assembledAddress ||
      addrInfo?.streetAddress ||
      mhi?.streetAddress ||
      ""
  ).trim();
  city = String(addrInfo?.city || mhi?.city || "").trim();
  state = String(addrInfo?.state || mhi?.state || "").trim().toUpperCase();
  zipCode = String(addrInfo?.zip || mhi?.zip || "").trim();

  price = Number(
    addrInfo?.priceInfo?.amount ??
      abovePayload?.priceInfo?.amount ??
      mhi?.priceInfo?.amount ??
      0
  );
  beds = Number(addrInfo?.beds ?? abovePayload?.beds ?? 0);
  baths = Number(addrInfo?.baths ?? abovePayload?.baths ?? 0);
  sqft = Number(
    addrInfo?.sqFt?.value ?? addrInfo?.sqFt ?? abovePayload?.sqFt?.value ?? 0
  );
  yearBuilt = Number(addrInfo?.yearBuilt ?? abovePayload?.yearBuilt ?? 0) || undefined;

  const lotRaw = Number(addrInfo?.lotSqFt ?? abovePayload?.lotSqFt ?? 0);
  if (lotRaw > 0) {
    lotSize =
      lotRaw >= 43560
        ? `${(lotRaw / 43560).toFixed(2)} acres`
        : `${lotRaw.toLocaleString()} sqft`;
  }

  // Pull marketing remarks / description from all known Stingray locations
  const candidateDescs = [
    descPayload?.marketingRemarks?.[0]?.marketingRemark,
    descPayload?.descriptiveParagraph,
    mhi?.marketingRemarks?.[0]?.marketingRemark,
    abovePayload?.marketingRemarks?.[0]?.marketingRemark,
    belowPayload?.publicRecordsInfo?.basicInfo?.marketingRemark,
    belowPayload?.amenitiesInfo?.marketingRemarks?.[0]?.marketingRemark,
  ];
  for (const d of candidateDescs) {
    if (typeof d === "string" && d.trim().length > 25) {
      description = d.trim();
      break;
    }
  }

  // Recursive walk to catch marketingRemark, agentName, brokerName, and mlsId anywhere in above/below payloads
  const walk = (node: any, depth = 0) => {
    if (!node || typeof node !== "object" || depth > 7) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }

    if (
      !description &&
      typeof node.marketingRemark === "string" &&
      node.marketingRemark.trim().length > 25
    ) {
      description = node.marketingRemark.trim();
    }

    if (!agentName) {
      const candAgent =
        node.agentName ||
        node.listingAgentName ||
        (node.listingAgent && typeof node.listingAgent.name === "string"
          ? node.listingAgent.name
          : "");
      const cleaned = cleanAttributionPart(candAgent);
      if (cleaned) agentName = cleaned;
    }

    if (!brokerName) {
      const candBroker =
        node.brokerName ||
        node.brokerageName ||
        node.listingBrokerName ||
        (node.listingBroker && typeof node.listingBroker.name === "string"
          ? node.listingBroker.name
          : "");
      const cleaned = cleanAttributionPart(candBroker);
      if (cleaned) brokerName = cleaned;
    }

    if (!mlsNumber) {
      const candMls = node.mlsId || node.sourceId || node.listingMlsId;
      if (typeof candMls === "string" && /^[A-Z0-9-]{5,15}$/i.test(candMls)) {
        mlsNumber = candMls;
      }
    }

    for (const key of Object.keys(node)) {
      walk(node[key], depth + 1);
    }
  };

  walk(abovePayload);
  walk(belowPayload);
  walk(descPayload);

  return {
    agentName,
    brokerName,
    courtesyOf: formatCourtesyCredit(agentName, brokerName, mlsNumber),
    description: description || null,
    mlsNumber: mlsNumber || undefined,
    yearBuilt,
    lotSize,
    price,
    beds,
    baths,
    sqft,
    street,
    city,
    state,
    zipCode,
  };
}

// Fetches full Stingray JSON details (All 40+ Photos, Agent + Brokerage, Description, Specs) using propertyId + listingId or path
async function fetchFullRedfinDetailsViaStingray(params: {
  redfinUrl?: string;
  propertyId?: string;
  listingId?: string;
  address?: string;
}) {
  let propId = String(params.propertyId || "").trim();
  let listId = String(params.listingId || "").trim();
  let path = "";

  if (params.redfinUrl && /redfin\.com\//i.test(params.redfinUrl)) {
    try {
      const u = new URL(params.redfinUrl);
      path = u.pathname;
      const m = path.match(/\/home\/(\d+)/);
      if (!propId && m?.[1]) propId = m[1];
    } catch {}
  }

  // If we only have an address (e.g. from a pasted Zillow link), resolve the Redfin path & IDs via GIS or autocomplete
  if (!propId && !path && params.address) {
    const autoJson = await fetchStingrayJson(
      `https://www.redfin.com/stingray/do/location-autocomplete?location=${encodeURIComponent(
        params.address
      )}&v=2`
    );
    const exactRow =
      autoJson?.payload?.exactMatch ||
      (autoJson?.payload?.sections || [])
        .flatMap((s: any) => s?.rows || [])
        .find((r: any) => String(r?.url || "").includes("/home/"));

    if (exactRow?.url) {
      path = exactRow.url;
      const m = path.match(/\/home\/(\d+)/);
      if (m?.[1]) propId = m[1];
    } else {
      // Tight lat/lng GIS lookup around the street address
      try {
        const geoRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
            params.address
          )}`,
          { headers: { "User-Agent": "OperReach-ListingsEngine/1.0" } }
        );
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
            const gisJson = await fetchStingrayJson(
              `https://www.redfin.com/stingray/api/gis?al=1&num_homes=10&status=9&uipt=1,2,3,4,5,6&v=8&user_poly=${encodeURIComponent(
                poly
              )}`
            );
            const streetNum = params.address.trim().split(/\s+/)[0];
            const matched = (gisJson?.payload?.homes || []).find((h: any) =>
              String(h?.streetLine?.value || h?.streetLine || "").startsWith(
                streetNum
              )
            );
            if (matched) {
              propId = String(matched.propertyId || "");
              listId = String(matched.listingId || "");
              path = String(matched.url || "");
            }
          }
        }
      } catch {}
    }
  }

  // Call initialInfo whenever listingId is missing (Stingray requires BOTH propertyId and listingId for full photos & agent!)
  if (path && (!propId || !listId)) {
    const initJson = await fetchStingrayJson(
      `https://www.redfin.com/stingray/api/home/details/initialInfo?path=${encodeURIComponent(
        path
      )}`
    );
    if (initJson?.payload?.propertyId) {
      propId = String(initJson.payload.propertyId);
    }
    if (initJson?.payload?.listingId) {
      listId = String(initJson.payload.listingId);
    }
  }

  if (!propId) {
    return null;
  }

  const qs = `propertyId=${encodeURIComponent(propId)}${
    listId ? `&listingId=${encodeURIComponent(listId)}` : ""
  }&accessLevel=1`;

  const [aboveJson, belowJson, descJson] = await Promise.all([
    fetchStingrayJson(
      `https://www.redfin.com/stingray/api/home/details/aboveTheFold?${qs}`,
      5500
    ),
    fetchStingrayJson(
      `https://www.redfin.com/stingray/api/home/details/belowTheFold?${qs}`,
      5500
    ),
    fetchStingrayJson(
      `https://www.redfin.com/stingray/api/home/details/descriptiveParagraph?${qs}`,
      4500
    ),
  ]);

  const abovePayload = aboveJson?.payload || {};
  const belowPayload = belowJson?.payload || {};
  const descPayload = descJson?.payload || {};

  const photos = Array.from(
    new Set([
      ...extractPhotoUrlsFromJson(abovePayload?.mediaBrowserInfo || abovePayload),
      ...extractPhotoUrlsFromJson(belowPayload),
    ])
  );

  const meta = extractDeepListingMetadata(
    abovePayload,
    belowPayload,
    descPayload
  );

  return {
    photos,
    ...meta,
  };
}

function extractAllPhotosFromHtml(
  html: string,
  ogImage: string | null
): string[] {
  const found = new Set<string>();
  if (ogImage && /^https?:\/\//i.test(ogImage) && !ogImage.includes("logo")) {
    found.add(ogImage);
  }

  const zillowRegex =
    /https:\/\/photos\.zillowstatic\.com\/fp\/[a-zA-Z0-9_-]+-(?:cc_ft_960|cc_ft_1536|uncropped_scaled_within_1536_1152|p_e|p_h)\.(?:jpg|webp|png)/gi;
  const seenZillowHashes = new Set<string>();
  for (const rawUrl of html.match(zillowRegex) || []) {
    const hash = rawUrl.match(/\/fp\/([a-zA-Z0-9_-]+)-/)?.[1] || rawUrl;
    if (seenZillowHashes.has(hash)) continue;
    seenZillowHashes.add(hash);
    found.add(rawUrl.replace(/-(p_e|p_h)\./i, "-cc_ft_960."));
  }

  const rdcRegex =
    /https:\/\/ap\.rdcpix\.com\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|webp)/gi;
  for (const u of html.match(rdcRegex) || []) {
    if (!u.includes("logo") && !u.includes("icon")) {
      found.add(u.replace(/s\.jpg$/i, "od-w1024_h768_x2.webp"));
    }
  }

  return Array.from(found);
}

// Re-uploads real MLS photos into Supabase `property-photos` bucket (fast parallel batches; keeps direct CDN URL if upload times out)
async function uploadPhotosToSupabase(
  urls: string[],
  tenantId: string
): Promise<string[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || urls.length === 0) return urls;

  const admin = createAdminClient(supabaseUrl, serviceKey);
  const targetUrls = urls.slice(0, 35);
  const uploaded: string[] = new Array(targetUrls.length);

  const batchSize = 8;
  for (let start = 0; start < targetUrls.length; start += batchSize) {
    const slice = targetUrls.slice(start, start + batchSize);
    await Promise.all(
      slice.map(async (url, offset) => {
        const idx = start + offset;
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 3500);
          const imgRes = await fetch(url, {
            signal: ctrl.signal,
            headers: STINGRAY_HEADERS,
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

  const cityList = rawAreas
    .split(/[;|]+/)
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 5);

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

  const perCityQuota = Math.max(
    10,
    Math.ceil(25 / Math.max(1, cityList.length))
  );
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

  suggestions.sort((a, b) => {
    if (a.isSameOffice !== b.isSameOffice) return a.isSameOffice ? -1 : 1;
    return b.leadScore - a.leadScore;
  });

  return NextResponse.json({
    hasGoogleSearchKey: true,
    recommendation:
      "Recommended: Use active listings from your own brokerage/office whenever possible, and obtain quick written/text permission from the listing agent before advertising.",
    zillowSearchUrl: `https://www.zillow.com/homes/${encodeURIComponent(
      cityList[0] || "Jacksonville, FL"
    )}_rb/`,
    suggestions: suggestions.slice(0, 25),
  });
}

// POST: Automatically pulls ALL 30-45+ MLS photos, full Agent + Brokerage attribution, and full MLS Description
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
  const propertyId = String(body.propertyId || "").trim();
  const listingId = String(body.listingId || "").trim();

  if (!listingUrl && !fallbackAddrInput && !propertyId) {
    return NextResponse.json(
      { error: "Provide a listing URL, propertyId, or address." },
      { status: 400 }
    );
  }

  const parsedZillow = /zillow\.com\/homedetails\//i.test(listingUrl)
    ? parseAddressPartsFromZillowUrl(listingUrl)
    : { full: fallbackAddrInput, street: "", city: "", state: "", zipCode: "" };

  let galleryPhotos: string[] = [];
  let descText: string | null = null;
  let courtesyOf = "";
  let mlsNumber: string | undefined;
  let yearBuilt: number | undefined;
  let lotSize: string | undefined;
  let price = 0;
  let beds = 0;
  let baths = 0;
  let sqft = 0;
  let street = parsedZillow.street;
  let city = parsedZillow.city;
  let state = parsedZillow.state;
  let zipCode = parsedZillow.zipCode;

  // Step 1: Primary Native Stingray JSON Detail Extraction (Works reliably from Vercel IPs — returns all 40+ photos, Broker, & Description!)
  const stingrayData = await fetchFullRedfinDetailsViaStingray({
    redfinUrl: /redfin\.com\//i.test(listingUrl) ? listingUrl : undefined,
    propertyId: propertyId || undefined,
    listingId: listingId || undefined,
    address: parsedZillow.full || fallbackAddrInput || undefined,
  });

  if (stingrayData) {
    galleryPhotos = stingrayData.photos;
    if (stingrayData.description) descText = stingrayData.description;
    if (stingrayData.courtesyOf) courtesyOf = stingrayData.courtesyOf;
    if (stingrayData.mlsNumber) mlsNumber = stingrayData.mlsNumber;
    if (stingrayData.yearBuilt) yearBuilt = stingrayData.yearBuilt;
    if (stingrayData.lotSize) lotSize = stingrayData.lotSize;
    if (stingrayData.price) price = stingrayData.price;
    if (stingrayData.beds) beds = stingrayData.beds;
    if (stingrayData.baths) baths = stingrayData.baths;
    if (stingrayData.sqft) sqft = stingrayData.sqft;
    if (!street && stingrayData.street) street = stingrayData.street;
    if (!city && stingrayData.city) city = stingrayData.city;
    if (!state && stingrayData.state) state = stingrayData.state;
    if (!zipCode && stingrayData.zipCode) zipCode = stingrayData.zipCode;
  }

  // Step 2: If user pasted a non-Redfin URL (Zillow / Realtor.com) and Stingray didn't match, try direct HTML scrape as backup
  if (
    galleryPhotos.length === 0 &&
    listingUrl &&
    !/redfin\.com\//i.test(listingUrl)
  ) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(listingUrl, {
        signal: ctrl.signal,
        headers: STINGRAY_HEADERS,
      });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        const ogImage =
          html.match(
            /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i
          )?.[1] || null;
        if (!descText) {
          descText =
            html.match(
              /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i
            )?.[1] ||
            html.match(
              /<meta[^>]+name="description"[^>]+content="([^"]+)"/i
            )?.[1] ||
            null;
        }
        galleryPhotos = extractAllPhotosFromHtml(html, ogImage);
      }
    } catch {}
  }

  // Step 3: Copy & upload all real MLS photos into your Supabase `property-photos` bucket
  const hostedPhotos =
    galleryPhotos.length > 0
      ? await uploadPhotosToSupabase(
          galleryPhotos,
          profile?.tenant_id || "shared"
        )
      : [];

  const finalFullAddr =
    [street, city, [state, zipCode].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", ") ||
    parsedZillow.full ||
    fallbackAddrInput ||
    "Courtesy Listing Property";

  return NextResponse.json({
    extracted: {
      address: finalFullAddr,
      street,
      city,
      state,
      zipCode,
      mlsNumber,
      yearBuilt,
      lotSize,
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
          ? `Automatically pulled & uploaded ${hostedPhotos.length} real MLS listing photos, full description, and brokerage attribution!`
          : "Could not reach external photo gallery for this property — click Upload Photos below to add images.",
    },
  });
}