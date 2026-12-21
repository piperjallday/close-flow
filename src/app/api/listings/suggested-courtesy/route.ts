import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export interface CourtesySuggestion {
  id: string;
  propertyId?: string;
  listingId?: string;
  dataSourceId?: number;
  photoKeys?: string[];
  isRedfinListing?: boolean;
  address: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  latitude?: number;
  longitude?: number;
  mlsNumber?: string;
  propertyType?: string;
  daysOnMarket?: number;
  listedDate?: string;
  yearBuilt?: number;
  lotSize?: string;
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  courtesyOf: string;
  description?: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  listingUrl: string;
  zillowUrl: string;
  sourceSite: "MLS" | "Zillow" | "Realtor.com";
  leadScore: number;
  whyGoodLeadMagnet: string;
  isSameOffice: boolean;
}

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const BASE_HEADERS: Record<string, string> = {
  "User-Agent": USER_AGENT,
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://www.redfin.com/",
};

const INVALID_BROKER_WORDS =
  /^(active|for sale|new|coming soon|pending|contingent|under contract|sold|mls|unknown|none|null|undefined|hide|report|source|zillow|trulia|homes\.com|realtor\.com|realty\.com|contact agent)$/i;

const JUNK_DESCRIPTION_PATTERNS =
  /\b(wikipedia|encyclopedia|plumber|burst pipe|emergency plumbing|history's summaries|famous births|major events|anniversaries|cookie policy|terms of use|all rights reserved|javascript is disabled|verify you are human|captcha)\b/i;

// Smartly tokenizes "32221, 32256, Orange Park, FL, Palatka, FL" into ["32221", "32256", "Orange Park, FL", "Palatka, FL"]
function parseLocationTokens(raw: string): string[] {
  const preSplit = String(raw || "")
    .split(/[;|\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const tokens: string[] = [];
  for (const chunk of preSplit) {
    const parts = chunk
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      const curr = parts[i];
      const next = parts[i + 1];
      if (/^\d{5}$/.test(curr)) {
        tokens.push(curr);
      } else if (next && /^[A-Za-z]{2}$/.test(next)) {
        tokens.push(`${curr}, ${next.toUpperCase()}`);
        i++;
      } else if (
        next &&
        /^[A-Za-z]{2}\s+\d{5}$/.test(next)
      ) {
        const zip = next.match(/\d{5}/)?.[0] || "";
        if (zip) tokens.push(zip);
        i++;
      } else if (curr.length >= 3) {
        tokens.push(curr);
      }
    }
  }

  return Array.from(new Set(tokens)).slice(0, 8);
}

function toTitleCaseName(str: string): string {
  if (str === str.toUpperCase() && str.length > 3) {
    return str
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\b(Llc|Inc|Pa|Plc|Re\/max|Exp|Jpar|Kw|Mtg|Pv)\b/gi, (m) => {
        const up = m.toUpperCase();
        if (up === "EXP") return "eXp";
        if (up === "MTG") return "Mtg";
        return up;
      });
  }
  return str;
}

function cleanAttributionPart(val: any): string {
  if (!val) return "";
  const str = String(
    typeof val === "object" ? val.name ?? val.value ?? "" : val
  )
    .replace(/\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, "")
    .replace(/\b(?:MLS|License|Lic|DRE|DBPR)\s*#?\s*:?\s*[A-Z0-9-]+\b/gi, "")
    .replace(/\b(?:Source|Data\s+Source|Information\s+is\s+deemed)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[,.\-:|•·\s]+|[,.\-:|•·\s]+$/g, "")
    .trim();

  if (
    !str ||
    str.length < 2 ||
    str.length > 75 ||
    INVALID_BROKER_WORDS.test(str)
  ) {
    return "";
  }
  return toTitleCaseName(str);
}

function formatCourtesyCredit(agentRaw: any, brokerRaw: any): string {
  const agent = cleanAttributionPart(agentRaw);
  let broker = cleanAttributionPart(brokerRaw);
  broker = broker.replace(/,\s*(active|for sale|new)$/i, "").trim();
  if (INVALID_BROKER_WORDS.test(broker)) broker = "";

  if (agent && broker) {
    if (broker.toLowerCase().includes(agent.toLowerCase())) return broker;
    if (agent.toLowerCase().includes(broker.toLowerCase())) return agent;
    return `${agent}, ${broker}`;
  }
  if (broker) return broker;
  if (agent) return agent;
  return "";
}

function isValidPropertyDescription(
  desc: string | null | undefined,
  city?: string
): desc is string {
  if (!desc) return false;
  const clean = desc.replace(/\s+/g, " ").trim();
  if (clean.length < 45) return false;
  if (JUNK_DESCRIPTION_PATTERNS.test(clean)) return false;

  const lower = clean.toLowerCase();
  const targetCity = (city || "").toLowerCase();
  const wrongCities = [
    "portland",
    "seattle",
    "chicago",
    "los angeles",
    "manhattan",
    "brooklyn",
    "boston",
    "denver",
    "phoenix",
  ];
  for (const wc of wrongCities) {
    if (wc !== targetCity && lower.includes(`in ${wc}`)) {
      return false;
    }
  }
  return true;
}

function normalizeAddrKey(addr: string): string {
  return String(addr || "")
    .toLowerCase()
    .replace(/\b(street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|circle|cir|boulevard|blvd|place|pl|terrace|ter|way|trail|trl|parkway|pkwy)\b/g, "")
    .replace(/\b(united states|usa)\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function stripRedfinPrefix(raw: string): string {
  return raw.replace(/^\{\}&&/, "").trim();
}

function htmlToCleanText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchHtmlWithTimeout(
  url: string,
  timeoutMs = 4200
): Promise<string> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
    });
    clearTimeout(t);
    return res.ok ? await res.text() : "";
  } catch {
    return "";
  }
}

async function fetchStingrayJson(
  url: string,
  cookie = "",
  timeoutMs = 5000
): Promise<any | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        ...BASE_HEADERS,
        ...(cookie ? { Cookie: cookie } : {}),
      },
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

// Maps UI Property Type selections to Redfin `uipt` codes (1=House, 2=Condo, 3=Townhouse, 4=Multi-Family, 7/8=Mobile/Manufactured)
function buildRedfinUiptParam(propertyTypesRaw: string): string {
  const low = propertyTypesRaw.toLowerCase();
  if (!low || low.includes("all")) return "1,2,3,4,7";
  const codes = new Set<string>();
  if (low.includes("single") || low.includes("sfr") || low.includes("house"))
    codes.add("1");
  if (low.includes("condo")) codes.add("2");
  if (low.includes("town")) codes.add("3");
  if (low.includes("multi") || low.includes("apart")) codes.add("4");
  if (low.includes("mobile") || low.includes("manuf")) {
    codes.add("7");
    codes.add("8");
  }
  return codes.size > 0 ? Array.from(codes).join(",") : "1,2,3";
}

// Geocode Zip Code OR City, State into bounding polygon via OpenStreetMap Nominatim
async function getLocationBoundingPolygon(locQuery: string): Promise<{
  poly: string;
  cityName: string;
  stateCode: string;
  zipCode: string;
} | null> {
  const isZip = /^\d{5}$/.test(locQuery.trim());
  const q = isZip ? `${locQuery.trim()}, USA` : locQuery;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&countrycodes=us&q=${encodeURIComponent(
        q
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

    const minSpan = isZip ? 0.04 : 0.08;
    if (
      !Number.isFinite(south) ||
      !Number.isFinite(north) ||
      Math.abs(north - south) < minSpan
    ) {
      south = centerLat - minSpan;
      north = centerLat + minSpan;
      west = centerLng - minSpan * 1.15;
      east = centerLng + minSpan * 1.15;
    }

    const poly = `${west.toFixed(5)} ${north.toFixed(5)},${east.toFixed(
      5
    )} ${north.toFixed(5)},${east.toFixed(5)} ${south.toFixed(
      5
    )},${west.toFixed(5)} ${south.toFixed(5)},${west.toFixed(
      5
    )} ${north.toFixed(5)}`;

    const addr = hit.address || {};
    const resolvedCity =
      addr.city ||
      addr.town ||
      addr.village ||
      addr.suburb ||
      (!isZip ? locQuery.split(",")[0]?.trim() : "") ||
      "Jacksonville";

    const isoState = String(addr["ISO3166-2-lvl4"] || "")
      .replace(/^US-/, "")
      .toUpperCase();
    const fallbackState = !isZip
      ? (locQuery.split(",")[1] || "FL").trim().slice(0, 2).toUpperCase()
      : "FL";

    return {
      poly,
      cityName: resolvedCity,
      stateCode: isoState || fallbackState || "FL",
      zipCode: isZip ? locQuery.trim() : String(addr.postcode || ""),
    };
  } catch {
    return null;
  }
}

// Live Multi-Brokerage Search Card Scraper on Realty.com (`https://www.realty.com/32221-fl` or `https://www.realty.com/orange-park-fl`)
// Returns real MLS listings across ALL brokerages (RE/MAX Specialists, KW, Florida Homes Realty, Coldwell Banker, Watson, Compass, eXp) with Agent + Brokerage ALREADY on the card!
async function fetchRealtyComAreaCards(params: {
  locQuery: string;
  cityName: string;
  stateCode: string;
  zipCode: string;
}): Promise<
  Array<{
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
    detailUrl: string;
    isJustListed: boolean;
  }>
> {
  const isZip = /^\d{5}$/.test(params.locQuery.trim());
  const stLower = (params.stateCode || "FL").toLowerCase();
  const citySlug = params.cityName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  const url = isZip
    ? `https://www.realty.com/${params.locQuery.trim()}-${stLower}`
    : `https://www.realty.com/${citySlug}-${stLower}`;

  const html = await fetchHtmlWithTimeout(url, 4200);
  if (!html) return [];

  const cards: Array<{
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
    detailUrl: string;
    isJustListed: boolean;
  }> = [];

  // Split around `/homedetails/` links to extract each listing card's price, specs, address, photo, and "AGENT · BROKERAGE" credit!
  const linkRegex =
    /href="((?:https:\/\/www\.realty\.com)?\/homedetails\/([^"?#]+))"/gi;
  const seenSlugs = new Set<string>();

  for (const match of html.matchAll(linkRegex)) {
    const rawHref = match[1];
    const slug = match[2];
    if (!slug || seenSlugs.has(slug.toLowerCase())) continue;
    seenSlugs.add(slug.toLowerCase());

    const pos = match.index || 0;
    const windowHtml = html.slice(Math.max(0, pos - 1400), pos + 1800);
    const windowText = htmlToCleanText(windowHtml);

    // Parse slug e.g. `47-wading-ibis-rd-st-augustine-fl-32092`
    const slugParts = slug.split("-");
    const slugZip = /^\d{5}$/.test(slugParts[slugParts.length - 1] || "")
      ? slugParts[slugParts.length - 1]
      : params.zipCode;

    // Extract image inside this card window
    const imgMatch = windowHtml.match(
      /<img[^>]+src="(https?:\/\/[^"]+\.(?:jpg|jpeg|webp)[^"]*)"/i
    );
    const imageUrl =
      imgMatch?.[1] && !imgMatch[1].includes("logo") ? imgMatch[1] : null;

    const priceM = windowText.match(/\$\s*([0-9]{2,3}(?:,[0-9]{3})+)/);
    const bedsM = windowText.match(/(\d+)\s*bd/i);
    const bathsM = windowText.match(/(\d+(?:\.\d+)?)\s*ba/i);
    const sqftM = windowText.match(/([0-9,]{3,6})\s*sqft/i);

    // Extract address + "AGENT NAME · BROKERAGE NAME" right after address on Realty.com cards:
    // Example: "6030 Bridge Water Circle, Ponte Vedra Beach, FL. KATHERINE AUCHTER · RE/MAX SPECIALISTS."
    const addrAndAgentM = windowText.match(
      /(\d+\s+[A-Za-z0-9 .#'-]+?),\s*([A-Za-z .'-]+?),\s*([A-Z]{2})(?:\s+\d{5})?\s*[.·•]?\s*([A-Z][A-Za-z .,'-]{2,42}?)\s*[·•]\s*([A-Z][A-Za-z0-9 &.,'/-]{3,65}?)(?=\s*(?:\*|New|Price Reduced|Open house|\$\d|Call\s|Your local|$))/i
    );

    let street = "";
    let city = params.cityName;
    let state = params.stateCode;
    let courtesyOf = "";

    if (addrAndAgentM) {
      street = addrAndAgentM[1].trim();
      city = addrAndAgentM[2].trim();
      state = addrAndAgentM[3].toUpperCase();
      courtesyOf = formatCourtesyCredit(addrAndAgentM[4], addrAndAgentM[5]);
    } else {
      // Fallback address from slug
      const stIdx = slugParts.findIndex(
        (p, idx) => idx > 1 && p.toLowerCase() === stLower
      );
      const cityWords = params.cityName.toLowerCase().split(/\s+/).length;
      const streetEnd = stIdx > cityWords ? stIdx - cityWords : slugParts.length - 3;
      street = slugParts
        .slice(0, Math.max(2, streetEnd))
        .join(" ")
        .replace(/\b([a-z])/g, (c) => c.toUpperCase());
    }

    const price = priceM ? Number(priceM[1].replace(/,/g, "")) : 0;
    if (!street || price < 50000) continue;

    cards.push({
      street,
      city,
      state,
      zipCode: slugZip || params.zipCode,
      price,
      beds: bedsM ? Number(bedsM[1]) : 3,
      baths: bathsM ? Number(bathsM[1]) : 2,
      sqft: sqftM ? Number(sqftM[1].replace(/,/g, "")) : 0,
      courtesyOf,
      imageUrl,
      detailUrl: rawHref.startsWith("http")
        ? rawHref
        : `https://www.realty.com${rawHref}`,
      isJustListed: /\bNew\b/i.test(windowText.slice(0, 220)),
    });
  }

  return cards;
}

function scoreLeadPotential(params: {
  price: number;
  beds: number;
  isSameOffice: boolean;
  hasCourtesy: boolean;
}): { score: number; reason: string } {
  let score = 81;
  const reasons: string[] = [];

  if (params.isSameOffice) {
    score += 12;
    reasons.push("Matches your brokerage office");
  }
  if (params.hasCourtesy) {
    score += 3;
  }
  if (params.beds >= 3 && params.beds <= 4) {
    score += 4;
    reasons.push(`${params.beds}-bed layout hits peak buyer search demand`);
  }
  if (params.price >= 200000 && params.price <= 600000) {
    score += 4;
    reasons.push("High-click price band for low-CPL buyer ads");
  } else if (params.price > 600000) {
    reasons.push("Strong curb-appeal move-up buyer hook");
  }

  return {
    score: Math.min(99, score),
    reason:
      reasons.join(" • ") ||
      "Active MLS listing ideal for gated photo-unlock ads",
  };
}

// Fetches & merges Realty.com multi-brokerage cards + Redfin GIS (newest-first, NOT Redfin-recommended!) for a single Zip Code or City
async function fetchCombinedListingsForLocation(params: {
  locQuery: string;
  officeName: string;
  ownAgentName: string;
  propertyTypes: string;
  statuses: string;
  minBeds: number;
  minBaths: number;
  minPrice: number;
  maxPrice: number;
}): Promise<CourtesySuggestion[]> {
  const geo = await getLocationBoundingPolygon(params.locQuery);
  if (!geo) return [];

  const isStrictZip = /^\d{5}$/.test(params.locQuery.trim());
  const uipt = buildRedfinUiptParam(params.propertyTypes);
  const onlyJustListed =
    params.statuses.toLowerCase().includes("just_listed") &&
    !params.statuses.toLowerCase().includes("active") &&
    !params.statuses.toLowerCase().includes("all");

  // CRITICAL FIX: ord=days-on-redfin-asc returns newest MLS listings across ALL brokerages instead of stacking Redfin Corporation listings!
  const gisUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=45&ord=days-on-redfin-asc&page_number=1&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${
    params.minBeds > 0 ? `&min_num_beds=${params.minBeds}` : ""
  }${params.minBaths > 0 ? `&min_num_baths=${params.minBaths}` : ""}${
    params.minPrice > 0 ? `&min_price=${params.minPrice}` : ""
  }${params.maxPrice > 0 ? `&max_price=${params.maxPrice}` : ""}&user_poly=${encodeURIComponent(
    geo.poly
  )}`;

  const [gisJson, realtyCards] = await Promise.all([
    fetchStingrayJson(gisUrl, "", 5000),
    fetchRealtyComAreaCards({
      locQuery: params.locQuery,
      cityName: geo.cityName,
      stateCode: geo.stateCode,
      zipCode: geo.zipCode,
    }),
  ]);

  // Index Realty.com cards by normalized street address so we merge their Agent + Brokerage onto matching GIS homes AND include unique Realty.com homes!
  const realtyByStreet = new Map<
    string,
    (typeof realtyCards)[number]
  >();
  for (const rc of realtyCards) {
    realtyByStreet.set(normalizeAddrKey(rc.street), rc);
  }

  const combinedMap = new Map<string, CourtesySuggestion>();
  const homes: any[] = gisJson?.payload?.homes || [];

  for (const h of homes) {
    const street = String(
      h?.streetLine?.value || h?.streetLine || ""
    ).trim();
    const city = String(h?.city || geo.cityName).trim();
    const state = String(h?.state || geo.stateCode).trim().toUpperCase();
    const zipCode = String(h?.zip || h?.postalCode?.value || "").trim();
    if (!street || !zipCode) continue;

    // If user searched a specific 5-digit Zip Code, strictly keep homes in that Zip Code!
    if (isStrictZip && zipCode !== params.locQuery.trim()) continue;

    const price = Number(h?.price?.value ?? h?.price ?? 0);
    const beds = Number(h?.beds ?? 0);
    const baths = Number(h?.baths ?? 0);
    const sqft = Number(h?.sqFt?.value ?? h?.sqFt ?? 0);

    if (params.minPrice > 0 && price < params.minPrice) continue;
    if (params.maxPrice > 0 && price > params.maxPrice) continue;
    if (params.minBeds > 0 && beds < params.minBeds) continue;
    if (params.minBaths > 0 && baths < params.minBaths) continue;
    if (price < 50000) continue;

    const domMs = Number(h?.timeOnRedfin?.value ?? h?.dom?.value ?? 0);
    const daysOnMarket =
      domMs > 86400000
        ? Math.round(domMs / 86400000)
        : Number(h?.dom?.value ?? h?.dom ?? 0);
    if (onlyJustListed && daysOnMarket > 14) continue;

    const listedDate = (() => {
      const d = new Date(Date.now() - Math.max(0, daysOnMarket) * 86400000);
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      });
    })();

    const mlsId = String(h?.mlsId?.value || h?.mlsId || "").trim();
    const dataSourceId = Number(
      h?.dataSourceId?.value ?? h?.dataSourceId ?? 0
    );

    const rawPhotoValue = String(h?.photos?.value || h?.photos || "").trim();
    const photoKeys: string[] = [];
    if (rawPhotoValue && mlsId && /\d+:\d+/.test(rawPhotoValue)) {
      for (const tok of rawPhotoValue.split(/[,;|]+/).slice(0, 60)) {
        const m = tok.trim().match(/^(\d+):(\d+)$/);
        if (m) {
          const [, idxStr, verStr] = m;
          photoKeys.push(
            idxStr === "0" && verStr === "0"
              ? `${mlsId}_0`
              : `${mlsId}_${idxStr}_${verStr}`
          );
        }
      }
    }

    const streetKey = normalizeAddrKey(street);
    const matchedRealty = realtyByStreet.get(streetKey);

    const isRedfinListing = Boolean(
      h?.isRedfin ||
        String(h?.mlsStatus || "").toLowerCase().includes("redfin")
    );

    const gisAgent =
      h?.listingAgent?.name || h?.attributionInfo?.listingAgentName || "";
    const gisBroker =
      h?.brokerageName ||
      h?.attributionInfo?.brokerName ||
      h?.attributionInfo?.listingBrokerName ||
      h?.listingBroker?.name ||
      (isRedfinListing ? "Redfin Corporation" : "");

    const courtesyOf =
      matchedRealty?.courtesyOf || formatCourtesyCredit(gisAgent, gisBroker);

    if (
      params.ownAgentName &&
      (!courtesyOf ||
        !courtesyOf
          .toLowerCase()
          .includes(params.ownAgentName.toLowerCase()))
    ) {
      continue;
    }

    // Build instant CDN thumbnail even when h.photos was empty
    const heroPreview =
      matchedRealty?.imageUrl ||
      (dataSourceId && mlsId
        ? `https://ssl.cdn-redfin.com/photo/${dataSourceId}/bigphoto/${mlsId.slice(
            -3
          )}/${photoKeys[0] || `${mlsId}_0`}.jpg`
        : null);

    const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;
    const relUrl = String(h?.url || "").trim();
    const redfinFullUrl = relUrl
      ? `https://www.redfin.com${relUrl.startsWith("/") ? "" : "/"}${relUrl}`
      : "";

    const isSameOffice = Boolean(
      params.officeName &&
        courtesyOf &&
        courtesyOf.toLowerCase().includes(params.officeName.toLowerCase())
    );

    const scored = scoreLeadPotential({
      price,
      beds,
      isSameOffice,
      hasCourtesy: Boolean(courtesyOf),
    });

    const propertyId = String(h?.propertyId || "").trim();
    const listingId = String(h?.listingId || "").trim();

    combinedMap.set(streetKey, {
      id: propertyId
        ? `rf-${propertyId}-${listingId}`
        : `mls-${normalizeAddrKey(fullAddress)}`,
      propertyId: propertyId || undefined,
      listingId: listingId || undefined,
      dataSourceId: dataSourceId || undefined,
      photoKeys: photoKeys.length > 0 ? photoKeys : undefined,
      isRedfinListing,
      address: fullAddress,
      street,
      city,
      state,
      zipCode,
      latitude:
        Number(h?.latLong?.value?.latitude ?? h?.latLong?.latitude ?? 0) ||
        undefined,
      longitude:
        Number(h?.latLong?.value?.longitude ?? h?.latLong?.longitude ?? 0) ||
        undefined,
      mlsNumber: mlsId || undefined,
      daysOnMarket,
      listedDate,
      yearBuilt:
        Number(h?.yearBuilt?.value ?? h?.yearBuilt ?? 0) > 1800
          ? Number(h?.yearBuilt?.value ?? h?.yearBuilt)
          : undefined,
      price,
      beds,
      baths,
      sqft,
      courtesyOf,
      imageUrl: heroPreview,
      imageUrls: [],
      listingUrl: matchedRealty?.detailUrl || redfinFullUrl,
      zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
        fullAddress
      )}_rb/`,
      sourceSite: "MLS",
      leadScore: scored.score,
      whyGoodLeadMagnet: scored.reason,
      isSameOffice,
    });
  }

  // Also add Realty.com multi-brokerage cards that weren't in Redfin's 45-home slice!
  for (const rc of realtyCards) {
    const sk = normalizeAddrKey(rc.street);
    if (combinedMap.has(sk)) continue;
    if (isStrictZip && rc.zipCode && rc.zipCode !== params.locQuery.trim())
      continue;
    if (params.minPrice > 0 && rc.price < params.minPrice) continue;
    if (params.maxPrice > 0 && rc.price > params.maxPrice) continue;
    if (params.minBeds > 0 && rc.beds < params.minBeds) continue;
    if (params.minBaths > 0 && rc.baths < params.minBaths) continue;
    if (onlyJustListed && !rc.isJustListed) continue;
    if (
      params.ownAgentName &&
      (!rc.courtesyOf ||
        !rc.courtesyOf
          .toLowerCase()
          .includes(params.ownAgentName.toLowerCase()))
    ) {
      continue;
    }

    const fullAddress = [
      rc.street,
      rc.city,
      [rc.state, rc.zipCode].filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .join(", ");

    const isSameOffice = Boolean(
      params.officeName &&
        rc.courtesyOf &&
        rc.courtesyOf.toLowerCase().includes(params.officeName.toLowerCase())
    );
    const scored = scoreLeadPotential({
      price: rc.price,
      beds: rc.beds,
      isSameOffice,
      hasCourtesy: Boolean(rc.courtesyOf),
    });

    combinedMap.set(sk, {
      id: `rc-${normalizeAddrKey(fullAddress)}`,
      address: fullAddress,
      street: rc.street,
      city: rc.city,
      state: rc.state,
      zipCode: rc.zipCode,
      listedDate: rc.isJustListed ? "Just Listed" : "Active",
      price: rc.price,
      beds: rc.beds,
      baths: rc.baths,
      sqft: rc.sqft,
      courtesyOf: rc.courtesyOf,
      imageUrl: rc.imageUrl,
      imageUrls: rc.imageUrl ? [rc.imageUrl] : [],
      listingUrl: rc.detailUrl,
      zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
        fullAddress
      )}_rb/`,
      sourceSite: "MLS",
      leadScore: scored.score,
      whyGoodLeadMagnet: scored.reason,
      isSameOffice,
    });
  }

  const list = Array.from(combinedMap.values());

  // Sort within this location: Own Brokerage first -> Non-Redfin named brokerages -> Highest lead score
  list.sort((a, b) => {
    if (a.isSameOffice !== b.isSameOffice) return a.isSameOffice ? -1 : 1;
    const aHasNonRf = Boolean(a.courtesyOf && !a.isRedfinListing);
    const bHasNonRf = Boolean(b.courtesyOf && !b.isRedfinListing);
    if (aHasNonRf !== bHasNonRf) return aHasNonRf ? -1 : 1;
    return b.leadScore - a.leadScore;
  });

  return list;
}

// Direct Public IDX Detail Scraper (`realty.com/homedetails/...`)
async function fetchDirectPublicIdxPortals(params: {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  detailUrlHint?: string;
}): Promise<{
  courtesyOf: string;
  description: string | null;
  photos: string[];
}> {
  const slugify = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const streetAbbrev = params.street
    .replace(/\bPlace\b/gi, "Pl")
    .replace(/\bDrive\b/gi, "Dr")
    .replace(/\bLane\b/gi, "Ln")
    .replace(/\bRoad\b/gi, "Rd")
    .replace(/\bStreet\b/gi, "St")
    .replace(/\bAvenue\b/gi, "Ave")
    .replace(/\bCourt\b/gi, "Ct")
    .replace(/\bCircle\b/gi, "Cir")
    .replace(/\bBoulevard\b/gi, "Blvd")
    .replace(/\bTerrace\b/gi, "Ter")
    .replace(/\bParkway\b/gi, "Pkwy")
    .replace(/\bTrail\b/gi, "Trl");

  const candidateUrls = Array.from(
    new Set(
      [
        params.detailUrlHint && /realty\.com/i.test(params.detailUrlHint)
          ? params.detailUrlHint
          : "",
        `https://www.realty.com/homedetails/${slugify(
          `${streetAbbrev}-${params.city}-${params.state}-${params.zipCode}`
        )}`,
        `https://www.realty.com/homedetails/${slugify(
          `${params.street}-${params.city}-${params.state}-${params.zipCode}`
        )}`,
      ].filter(Boolean)
    )
  );

  let foundAgent = "";
  let foundBroker = "";
  let foundDesc: string | null = null;
  const foundPhotos: string[] = [];
  const streetNum = params.street.trim().split(/\s+/)[0] || "";

  for (const url of candidateUrls) {
    const html = await fetchHtmlWithTimeout(url, 4500);
    if (!html || !streetNum || !html.includes(streetNum)) continue;

    // Pull all high-res photo URLs embedded in Realty.com detail HTML
    for (const imgM of html.matchAll(
      /https?:\/\/[^\s"'<>\\]+\.(?:jpg|jpeg|webp)/gi
    )) {
      const u = imgM[0].replace(/\\u002F/g, "/");
      if (
        !u.includes("logo") &&
        !u.includes("avatar") &&
        !u.includes("icon") &&
        !u.includes("map")
      ) {
        foundPhotos.push(u);
      }
    }

    const nextDataMatch = html.match(
      /<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i
    );
    if (nextDataMatch?.[1]) {
      try {
        const rawJson = nextDataMatch[1];
        const agM = rawJson.match(
          /"(?:listingAgentName|agentName|agent_name)"\s*:\s*"([^"]{3,50})"/i
        );
        const brM = rawJson.match(
          /"(?:listingOfficeName|brokerageName|office_name|brokerName)"\s*:\s*"([^"]{3,65})"/i
        );
        const descM = rawJson.match(
          /"(?:remarks|publicRemarks|marketingRemark|description)"\s*:\s*"([^"]{60,2200})"/i
        );
        if (agM?.[1] && !foundAgent)
          foundAgent = cleanAttributionPart(agM[1]);
        if (brM?.[1] && !foundBroker)
          foundBroker = cleanAttributionPart(brM[1]);
        if (
          descM?.[1] &&
          !foundDesc &&
          isValidPropertyDescription(descM[1], params.city)
        ) {
          foundDesc = descM[1].replace(/\\n/g, " ").trim();
        }
      } catch {}
    }

    const text = htmlToCleanText(html);

    const realtyCourtesyMatch =
      text.match(
        /([A-Z][A-Za-z .,'-]{3,42}?)\s*[.·•,]?\s*Courtesy\s+of\s+([A-Z][A-Za-z0-9 &.,'/-]{3,65}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\s+realMLS|\s+NEFMLS|\s+BeachesMLS|\s+MLS|\.)/i
      ) ||
      text.match(
        /Listing\s+By\s*:\s*([A-Z][A-Za-z .,'-]{3,42}?)\s*-\s*([A-Z][A-Za-z0-9 &.,'/-]{3,65}?)(?=\s+\*|\s+MLS|\.)/i
      );

    if (realtyCourtesyMatch) {
      if (!foundAgent)
        foundAgent = cleanAttributionPart(realtyCourtesyMatch[1]);
      if (!foundBroker)
        foundBroker = cleanAttributionPart(realtyCourtesyMatch[2]);
    }

    if (!foundDesc) {
      const aboutMatch = text.match(
        /About\s+this\s+\d+\s+bedroom[^.]*?(?:house|home|condo|townhouse|property)\s*\.?\s*([A-Z][\s\S]{60,1600}?)(?=\s+[A-Z][A-Za-z .,'-]{2,40}\s+Courtesy\s+of|\s+Courtesy\s+of|\s+Interior\s+features|\s+Show\s+more)/i
      );
      if (
        aboutMatch?.[1] &&
        isValidPropertyDescription(aboutMatch[1], params.city)
      ) {
        foundDesc = aboutMatch[1].trim();
      }
    }

    if (foundAgent && foundBroker && foundDesc) break;
  }

  return {
    courtesyOf: formatCourtesyCredit(foundAgent, foundBroker),
    description: foundDesc,
    photos: Array.from(new Set(foundPhotos)),
  };
}

// Strict Address-Gated Multi-Search + Direct Local IDX Follower
async function fetchVerifiedWebIdxAttribution(params: {
  street: string;
  city: string;
  zipCode: string;
  mlsNumber?: string;
}): Promise<{ courtesyOf: string; description: string | null }> {
  const streetParts = params.street.trim().split(/\s+/);
  const houseNum = streetParts[0] || "";
  const streetWord = (streetParts[1] || "").toLowerCase();
  if (!houseNum || !streetWord) {
    return { courtesyOf: "", description: null };
  }

  const q1 = `"${params.street}" "${params.zipCode || params.city}"`;
  const searchHtmls = await Promise.all([
    fetchHtmlWithTimeout(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q1)}`,
      4000
    ),
    fetchHtmlWithTimeout(
      `https://search.yahoo.com/search?p=${encodeURIComponent(q1)}`,
      4000
    ),
    fetchHtmlWithTimeout(
      `https://www.bing.com/search?q=${encodeURIComponent(q1)}`,
      4000
    ),
  ]);

  const rawJoined = searchHtmls.join("\n");
  const decodedLinks: string[] = [];

  for (const encodedMatch of rawJoined.matchAll(
    /(?:uddg=|RU=)(https?%3A%2F%2F[^&"'<>]+)/gi
  )) {
    try {
      decodedLinks.push(decodeURIComponent(encodedMatch[1]));
    } catch {}
  }
  for (const directMatch of rawJoined.matchAll(
    /https?:\/\/(?:www\.)?[a-z0-9.-]+\.[a-z]{2,}\/[^\s"'<>]+/gi
  )) {
    decodedLinks.push(directMatch[0]);
  }

  const goodIdxUrls = Array.from(
    new Set(
      decodedLinks.filter((u) => {
        const low = u.toLowerCase();
        if (
          low.includes("wikipedia.org") ||
          low.includes("history.com") ||
          low.includes("youtube.com") ||
          low.includes("facebook.com") ||
          low.includes("bing.com") ||
          low.includes("yahoo.com") ||
          low.includes("duckduckgo.com") ||
          low.includes("zillow.com") ||
          low.includes("redfin.com")
        ) {
          return false;
        }
        return (
          low.includes(houseNum.toLowerCase()) &&
          low.includes(streetWord.replace(/[^a-z0-9]/g, ""))
        );
      })
    )
  ).slice(0, 3);

  const idxPagesHtml =
    goodIdxUrls.length > 0
      ? await Promise.all(
          goodIdxUrls.map((u) => fetchHtmlWithTimeout(u, 4200))
        )
      : [];

  let foundAgent = "";
  let foundBroker = "";
  let foundDesc: string | null = null;

  const inspectBlocks = (blocks: string[]) => {
    for (const block of blocks) {
      const low = block.toLowerCase();
      if (!low.includes(houseNum.toLowerCase()) || !low.includes(streetWord)) {
        continue;
      }
      if (JUNK_DESCRIPTION_PATTERNS.test(block)) continue;

      const pairM =
        block.match(
          /(?:Listed\s+by|Listing\s+Courtesy\s+of|Courtesy\s+of|Presented\s+by|Brokered\s+by)\s*[:\-–]?\s*([A-Z][A-Za-z .'-]{3,42}?)(?:\s+\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4})?\s*[,•|]\s*([A-Z][A-Za-z0-9 &.'/-]{3,60}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\.|;|Source|MLS|Hide|$)/i
        ) ||
        block.match(
          /Listing\s+Agent\s*[.:]?\s*([A-Z][A-Za-z .'-]{3,38}?)\s+([A-Z][A-Z0-9 &.'/-]{4,60}?)(?=\s+License|\s+\(?\d{3}\)?[-.\s]\d{3}|\.)/
        );

      if (pairM) {
        if (!foundAgent) foundAgent = cleanAttributionPart(pairM[1]);
        if (!foundBroker) foundBroker = cleanAttributionPart(pairM[2]);
      }

      if (!foundDesc) {
        const descM = block.match(
          /((?:Coming\s+Soon\s+listing|Welcome\s+to\s+this|Welcome\s+home|Discover\s+nearly|Discover\s+this|Newly\s+renovated|Enjoy\s+beautiful|Enjoy\s+the\s+freedom|Step\s+inside|This\s+spacious|This\s+beautiful|This\s+stunning|Move-in\s+ready|Endless\s+Potential)[^<>]{65,950}?\.)/i
        );
        if (descM?.[1] && isValidPropertyDescription(descM[1], params.city)) {
          foundDesc = descM[1].replace(/\s+Hide\..*$/i, "").trim();
        }
      }
    }
  };

  if (idxPagesHtml.length > 0) {
    inspectBlocks(idxPagesHtml.map(htmlToCleanText));
  }

  if (!foundAgent || !foundBroker || !foundDesc) {
    const cards: string[] = [];
    for (const sh of searchHtmls) {
      for (const ch of sh
        .split(
          /<div[^>]+class="[^"]*(?:algo|b_algo|result|web-result)[^"]*"[^>]*>|<li[^>]+class="[^"]*b_algo[^"]*"[^>]*>/i
        )
        .slice(1)) {
        cards.push(htmlToCleanText(ch.slice(0, 4500)));
      }
    }
    inspectBlocks(cards);
  }

  return {
    courtesyOf: formatCourtesyCredit(foundAgent, foundBroker),
    description: foundDesc,
  };
}

// Full 60-Photo Per-Frame Redfin CDN Harvester (Deduplicated)
async function probeRedfinCdnPhotosDirectly(params: {
  dataSourceId?: number;
  mlsNumber?: string;
  listingId?: string;
  photoKeys?: string[];
}): Promise<string[]> {
  const ds = Number(params.dataSourceId || 0);
  const mls = String(params.mlsNumber || "").trim();
  const listId = String(params.listingId || "").trim();

  const checkUrl = async (url: string): Promise<string | null> => {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2200);
      const res = await fetch(url, {
        method: "HEAD",
        signal: ctrl.signal,
        headers: { "User-Agent": USER_AGENT },
      });
      clearTimeout(t);
      return res.ok ? url : null;
    } catch {
      return null;
    }
  };

  const deduplicateByFrameIndex = (urls: string[]): string[] => {
    const seenFrameIdx = new Set<string>();
    const unique: string[] = [];
    for (const u of urls) {
      const file = u.split("/").pop() || u;
      const m =
        file.match(/^([A-Za-z0-9-]+?_\d+)(?:_\d+)?\.(?:jpg|jpeg|webp)$/i) ||
        file.match(/^(item_\d+)\.(?:jpg|jpeg|webp)$/i);
      const key = m ? m[1].toLowerCase() : file.toLowerCase();
      if (seenFrameIdx.has(key)) continue;
      seenFrameIdx.add(key);
      unique.push(u);
    }
    return unique;
  };

  if (
    ds &&
    mls.length >= 3 &&
    Array.isArray(params.photoKeys) &&
    params.photoKeys.length >= 4 &&
    params.photoKeys.length < 55
  ) {
    const subDir = mls.slice(-3);
    const directUrls = params.photoKeys.map(
      (k) => `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${k}.jpg`
    );
    const verified = await Promise.all(directUrls.map((u) => checkUrl(u)));
    const valid = deduplicateByFrameIndex(
      verified.filter((u): u is string => Boolean(u))
    );
    if (valid.length >= 4 && params.photoKeys.length < 35) {
      return valid;
    }
  }

  const discovered: string[] = [];

  if (ds && mls.length >= 3) {
    const subDir = mls.slice(-3);
    const suffixes = ["", "_0", "_1", "_2", "_3", "_4"];

    const probeSingleIndex = async (idx: number): Promise<string | null> => {
      const urls = suffixes.map(
        (sfx) =>
          `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_${idx}${sfx}.jpg`
      );
      const results = await Promise.all(urls.map((u) => checkUrl(u)));
      return results.find(Boolean) || null;
    };

    for (const waveStart of [0, 15, 30, 45]) {
      const indices = Array.from({ length: 15 }, (_, k) => waveStart + k);
      const waveHits = await Promise.all(
        indices.map((i) => probeSingleIndex(i))
      );
      let missesInWave = 0;
      for (const hit of waveHits) {
        if (hit) discovered.push(hit);
        else missesInWave++;
      }
      if (missesInWave >= 14) break;
    }
  }

  if (discovered.length <= 1 && listId) {
    const sysIndices = Array.from({ length: 45 }, (_, i) => i);
    const sysHits = await Promise.all(
      sysIndices.map(async (i) => {
        const candidates = [
          `https://ssl.cdn-redfin.com/system_files/media/${listId}_JPG/genLdpUgcMediaBrowserUrlComp/item_${i}.jpg`,
          `https://ssl.cdn-redfin.com/system_files/media/${listId}_JPG/item_${i}.jpg`,
        ];
        const checks = await Promise.all(candidates.map((u) => checkUrl(u)));
        return checks.find(Boolean) || null;
      })
    );
    for (const h of sysHits) {
      if (h) discovered.push(h);
    }
  }

  return deduplicateByFrameIndex(discovered);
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

async function uploadPhotosToSupabase(
  urls: string[],
  tenantId: string
): Promise<string[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || urls.length === 0) return urls;

  const admin = createAdminClient(supabaseUrl, serviceKey);
  const targetUrls = urls.slice(0, 60);
  const uploaded: string[] = new Array(targetUrls.length);

  const batchSize = 12;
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
            headers: { "User-Agent": USER_AGENT },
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

// GET: Supports Zip Codes + Cities + Property Types + Statuses + Beds + Baths + Min/Max Price + Round-Robin Mixing!
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const rawLocations = String(
    sp.get("locations") || sp.get("area") || "32256, 32065"
  ).trim();
  const officeName = String(sp.get("office") || "").trim();
  const ownAgentName = String(sp.get("ownAgent") || "").trim();
  const propertyTypes = String(sp.get("propertyTypes") || "all").trim();
  const statuses = String(sp.get("statuses") || "all").trim();
  const minBeds = Number(sp.get("minBeds") || 0);
  const minBaths = Number(sp.get("minBaths") || 0);
  const minPrice = Number(sp.get("minPrice") || 0);
  const maxPrice = Number(sp.get("maxPrice") || 0);

  const locationTokens = parseLocationTokens(rawLocations);
  const effectiveLocations =
    locationTokens.length > 0 ? locationTokens : ["32256", "32065"];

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

  const locationBatches = await Promise.all(
    effectiveLocations.map((locQuery) =>
      fetchCombinedListingsForLocation({
        locQuery,
        officeName,
        ownAgentName,
        propertyTypes,
        statuses,
        minBeds,
        minBaths,
        minPrice,
        maxPrice,
      })
    )
  );

  // ROUND-ROBIN INTERLEAVING across every requested Zip Code / City so one area NEVER drowns out the others!
  const seenKeys = new Set<string>(existingKeys);
  const interleaved: CourtesySuggestion[] = [];
  const maxBatchLen = Math.max(0, ...locationBatches.map((b) => b.length));

  for (let rowIdx = 0; rowIdx < maxBatchLen; rowIdx++) {
    for (let bIdx = 0; bIdx < locationBatches.length; bIdx++) {
      const item = locationBatches[bIdx]?.[rowIdx];
      if (!item) continue;
      const k = normalizeAddrKey(item.address);
      const streetZipKey = normalizeAddrKey(`${item.street}${item.zipCode}`);
      if (seenKeys.has(k) || seenKeys.has(streetZipKey)) continue;
      seenKeys.add(k);
      seenKeys.add(streetZipKey);
      interleaved.push(item);
      if (interleaved.length >= 45) break;
    }
    if (interleaved.length >= 45) break;
  }

  // Keep brokerage-office matches pinned at the very top while preserving the multi-zip/city mix below
  const sameOfficeTop = interleaved.filter((i) => i.isSameOffice);
  const othersMixed = interleaved.filter((i) => !i.isSameOffice);
  const finalSuggestions = [...sameOfficeTop, ...othersMixed].slice(0, 40);

  return NextResponse.json({
    hasGoogleSearchKey: true,
    parsedLocations: effectiveLocations,
    totalFound: finalSuggestions.length,
    recommendation:
      "Recommended: Use active listings from your own brokerage/office whenever possible, and obtain quick written/text permission from the listing agent before advertising.",
    zillowSearchUrl: `https://www.zillow.com/homes/${encodeURIComponent(
      effectiveLocations[0] || "Jacksonville, FL"
    )}_rb/`,
    suggestions: finalSuggestions,
  });
}

// POST: Pulls ALL up to 60 real MLS photos, exact Listing Agent + Brokerage, and full MLS remarks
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
  let propertyId = String(body.propertyId || "").trim();
  let listingId = String(body.listingId || "").trim();
  let dataSourceId = Number(body.dataSourceId || 0);
  let mlsNumber = String(body.mlsNumber || "").trim();
  let gisAgentHint = "";
  let gisBrokerHint = "";
  let gisPrice = 0;
  let gisBeds = 0;
  let gisBaths = 0;
  let gisSqft = 0;
  let photoKeys: string[] = Array.isArray(body.photoKeys) ? body.photoKeys : [];

  if (!listingUrl && !fallbackAddrInput && !propertyId) {
    return NextResponse.json(
      { error: "Provide a listing URL, propertyId, or address." },
      { status: 400 }
    );
  }

  const parsedZillow = /zillow\.com\/homedetails\//i.test(listingUrl)
    ? parseAddressPartsFromZillowUrl(listingUrl)
    : { full: fallbackAddrInput, street: "", city: "", state: "", zipCode: "" };

  const addrSplit = (parsedZillow.full || fallbackAddrInput)
    .split(",")
    .map((p) => p.trim());
  const street = parsedZillow.street || addrSplit[0] || "";
  const city = parsedZillow.city || addrSplit[1] || "";
  const stateZip = (addrSplit[2] || "").split(/\s+/);
  const state = parsedZillow.state || stateZip[0] || "FL";
  const zipCode =
    parsedZillow.zipCode ||
    (fallbackAddrInput.match(/\b(\d{5})\b/)?.[1] ?? "");

  const fullAddress =
    [street, city, [state, zipCode].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", ") || fallbackAddrInput;

  // Always resolve GIS dataSourceId + mlsNumber if missing (e.g. from Realty.com card or pasted Zillow link) so the 60-photo CDN harvester runs!
  if ((!dataSourceId || !mlsNumber || !listingId) && fullAddress) {
    try {
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          fullAddress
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
            `https://www.redfin.com/stingray/api/gis?al=1&num_homes=10&sf=1,2,3,5,6,7&status=9&uipt=1,2,3,4,5,6,7,8&v=8&user_poly=${encodeURIComponent(
              poly
            )}`
          );
          const streetNum = street.split(/\s+/)[0];
          const matched = (gisJson?.payload?.homes || []).find((h: any) =>
            String(h?.streetLine?.value || h?.streetLine || "").startsWith(
              streetNum
            )
          );
          if (matched) {
            if (!propertyId && matched.propertyId)
              propertyId = String(matched.propertyId);
            if (!listingId && matched.listingId)
              listingId = String(matched.listingId);
            if (!dataSourceId && matched.dataSourceId)
              dataSourceId = Number(
                matched.dataSourceId?.value ?? matched.dataSourceId
              );
            if (!mlsNumber && matched.mlsId)
              mlsNumber = String(matched.mlsId?.value ?? matched.mlsId);
            gisPrice = Number(matched?.price?.value ?? matched?.price ?? 0);
            gisBeds = Number(matched?.beds ?? 0);
            gisBaths = Number(matched?.baths ?? 0);
            gisSqft = Number(matched?.sqFt?.value ?? matched?.sqFt ?? 0);
            gisAgentHint =
              matched?.listingAgent?.name ||
              matched?.attributionInfo?.listingAgentName ||
              "";
            gisBrokerHint =
              matched?.brokerageName ||
              matched?.attributionInfo?.brokerName ||
              (matched?.isRedfin ? "Redfin Corporation" : "");

            const rawPv = String(
              matched?.photos?.value || matched?.photos || ""
            ).trim();
            if (photoKeys.length === 0 && rawPv && mlsNumber) {
              for (const tok of rawPv.split(/[,;|]+/).slice(0, 60)) {
                const m = tok.trim().match(/^(\d+):(\d+)$/);
                if (m) {
                  photoKeys.push(
                    m[1] === "0" && m[2] === "0"
                      ? `${mlsNumber}_0`
                      : `${mlsNumber}_${m[1]}_${m[2]}`
                  );
                }
              }
            }
          }
        }
      }
    } catch {}
  }

  const [directPortalResult, webIdxResult, cdnPhotos] = await Promise.all([
    fetchDirectPublicIdxPortals({
      street,
      city,
      state,
      zipCode,
      detailUrlHint: listingUrl,
    }),
    fetchVerifiedWebIdxAttribution({
      street,
      city,
      zipCode,
      mlsNumber,
    }),
    probeRedfinCdnPhotosDirectly({
      dataSourceId,
      mlsNumber,
      listingId,
      photoKeys,
    }),
  ]);

  const galleryPhotos =
    cdnPhotos.length >= directPortalResult.photos.length
      ? cdnPhotos
      : directPortalResult.photos;

  const creditCandidates = [
    directPortalResult.courtesyOf,
    webIdxResult.courtesyOf,
    formatCourtesyCredit(gisAgentHint, gisBrokerHint),
  ].filter(Boolean);

  const fullPairCredit = creditCandidates.find((c) => c.includes(","));
  const courtesyOf = fullPairCredit || creditCandidates[0] || "";

  const descCandidates = [
    directPortalResult.description,
    webIdxResult.description,
  ].filter((d): d is string => isValidPropertyDescription(d, city));
  descCandidates.sort((a, b) => b.length - a.length);
  const descText = descCandidates[0] || null;

  const hostedPhotos =
    galleryPhotos.length > 0
      ? await uploadPhotosToSupabase(
          galleryPhotos,
          profile?.tenant_id || "shared"
        )
      : [];

  return NextResponse.json({
    extracted: {
      address: fullAddress || "Courtesy Listing Property",
      street,
      city,
      state,
      zipCode,
      mlsNumber: mlsNumber || undefined,
      price: gisPrice || 0,
      beds: gisBeds || 0,
      baths: gisBaths || 0,
      sqft: gisSqft || 0,
      courtesyOf,
      imageUrl: hostedPhotos[0] || null,
      imageUrls: hostedPhotos,
      description: descText,
      photoNotice:
        hostedPhotos.length > 0
          ? `Automatically pulled & uploaded ${hostedPhotos.length} real MLS listing photo(s)${
              courtesyOf ? ` • Courtesy of ${courtesyOf}` : ""
            }!`
          : "Could not reach external photo gallery for this property — click Add / Upload Photos below to add images.",
    },
  });
}