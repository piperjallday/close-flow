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
  sourceSite: "MLS" | "Homes.com" | "Realtor.com";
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
};

const INVALID_BROKER_WORDS =
  /^(active|for sale|new|coming soon|pending|contingent|under contract|sold|mls|unknown|none|null|undefined|hide|report|source|zillow|trulia|homes\.com|realtor\.com|realty\.com|contact agent)$/i;

const JUNK_DESCRIPTION_PATTERNS =
  /\b(wikipedia|encyclopedia|plumber|burst pipe|emergency plumbing|history's summaries|famous births|major events|anniversaries|cookie policy|terms of use|all rights reserved|javascript is disabled|verify you are human|captcha)\b/i;

// Normalizes brokerage names so "REMAX Specialists" matches "RE/MAX SPECIALISTS" & "RE/MAX SPECIALISTS PV"!
function normalizeBrokerKey(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function isBrokerageMatch(courtesyText: string, targetOffice: string): boolean {
  const a = normalizeBrokerKey(courtesyText);
  const b = normalizeBrokerKey(targetOffice);
  if (!a || !b || b.length < 4) return false;
  return a.includes(b) || b.includes(a);
}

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
      } else if (next && /^[A-Za-z]{2}\s+\d{5}$/.test(next)) {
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
      .replace(/\b(Llc|Inc|Pa|Plc|Re\/max|Remax|Exp|Jpar|Kw|Mtg|Pv)\b/gi, (m) => {
        const up = m.toUpperCase();
        if (up === "EXP") return "eXp";
        if (up === "MTG") return "Mtg";
        if (up === "REMAX" || up === "RE/MAX") return "RE/MAX";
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
    if (normalizeBrokerKey(broker).includes(normalizeBrokerKey(agent))) {
      return broker;
    }
    if (normalizeBrokerKey(agent).includes(normalizeBrokerKey(broker))) {
      return agent;
    }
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
    .replace(
      /\b(street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|circle|cir|boulevard|blvd|place|pl|terrace|ter|way|trail|trl|parkway|pkwy)\b/g,
      ""
    )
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
  timeoutMs = 4500
): Promise<string> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Cache-Control": "no-cache",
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
  timeoutMs = 4500
): Promise<any | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        ...BASE_HEADERS,
        Referer: "https://www.redfin.com/",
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

// Geocode Zip Code OR City, State into City Slug + State + Bounding Box via OpenStreetMap Nominatim
async function resolveLocationGeo(locQuery: string): Promise<{
  poly: string;
  cityName: string;
  cityStateSlug: string;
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
      addr.municipality ||
      addr.village ||
      (!isZip ? locQuery.split(",")[0]?.trim() : "") ||
      "Jacksonville";

    const isoState = String(addr["ISO3166-2-lvl4"] || "")
      .replace(/^US-/, "")
      .toUpperCase();
    const fallbackState = !isZip
      ? (locQuery.split(",")[1] || "FL").trim().slice(0, 2).toUpperCase()
      : "FL";
    const stateCode = isoState || fallbackState || "FL";

    const cityStateSlug = `${resolvedCity}-${stateCode}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    return {
      poly,
      cityName: resolvedCity,
      cityStateSlug,
      stateCode,
      zipCode: isZip ? locQuery.trim() : String(addr.postcode || ""),
    };
  } catch {
    return null;
  }
}

// PRIMARY ENGINE A: Homes.com Zip Code & City Search Scraper (`https://www.homes.com/{city-fl}/{zip}/`)
// Homes.com is CoStar's "Your Listing, Your Lead" portal — every single card includes the EXACT Listing Agent Name, Brokerage Name (RE/MAX SPECIALISTS, WATSON, KW, COLDWELL BANKER, FLORIDA HOMES REALTY, EXP, etc.), Price, Specs, Photo, Remarks & Detail URL!
async function fetchHomesComListingsForArea(params: {
  locQuery: string;
  cityName: string;
  cityStateSlug: string;
  stateCode: string;
  zipCode: string;
  propertyTypes: string;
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
    description: string | null;
    imageUrl: string | null;
    detailUrl: string;
  }>
> {
  const isZip = /^\d{5}$/.test(params.locQuery.trim());
  const propLow = params.propertyTypes.toLowerCase();
  const typeSuffix =
    !propLow || propLow === "all"
      ? ""
      : propLow.includes("condo") && !propLow.includes("single")
      ? "condos-for-sale/"
      : propLow.includes("town") && !propLow.includes("single")
      ? "townhomes-for-sale/"
      : propLow.includes("single") &&
        !propLow.includes("condo") &&
        !propLow.includes("town")
      ? "houses-for-sale/"
      : "";

  const urlsToTry = isZip
    ? [
        `https://www.homes.com/${params.cityStateSlug}/${params.locQuery.trim()}/${typeSuffix}`,
        `https://www.homes.com/${params.cityStateSlug}/${params.locQuery.trim()}/p2/`,
      ]
    : [
        `https://www.homes.com/${params.cityStateSlug}/${typeSuffix}`,
        `https://www.homes.com/${params.cityStateSlug}/p2/`,
      ];

  const htmlPages = await Promise.all(
    urlsToTry.map((u) => fetchHtmlWithTimeout(u, 4500))
  );

  const results: Array<{
    street: string;
    city: string;
    state: string;
    zipCode: string;
    price: number;
    beds: number;
    baths: number;
    sqft: number;
    courtesyOf: string;
    description: string | null;
    imageUrl: string | null;
    detailUrl: string;
  }> = [];

  const seenHrefs = new Set<string>();

  for (const html of htmlPages) {
    if (!html) continue;

    // Match every `<a ... href="/property/...">` card on Homes.com SRP
    const propLinkRegex =
      /href="((?:https:\/\/www\.homes\.com)?\/property\/[^"?#]+\/[a-z0-9]+\/?)"/gi;

    for (const m of html.matchAll(propLinkRegex)) {
      const rawHref = m[1];
      const detailUrl = rawHref.startsWith("http")
        ? rawHref
        : `https://www.homes.com${rawHref}`;
      if (seenHrefs.has(detailUrl)) continue;
      seenHrefs.add(detailUrl);

      const pos = m.index || 0;
      // Isolate ONLY this single card's HTML container
      const cardSlice = html.slice(Math.max(0, pos - 1600), pos + 2600);
      const cardText = htmlToCleanText(cardSlice);

      // Skip rentals ("Per Month" / "/mo") & vacant land
      if (/\bPer\s+Month\b|\bHomes\s+for\s+Rent\b/i.test(cardText)) continue;

      const priceM = cardText.match(/\$\s*([0-9]{2,3}(?:,[0-9]{3})+)/);
      if (!priceM) continue;
      const price = Number(priceM[1].replace(/,/g, ""));
      if (price < 50000) continue;

      // Address pattern on Homes.com: "11222 Strategy Ct, Jacksonville, FL 32256"
      const addrM = cardText.match(
        /\b(\d{1,6}\s+[A-Za-z0-9 .#'-]+?(?:\s+(?:Unit|Apt|#)\s*[A-Za-z0-9-]+)?),\s*([A-Za-z .'-]+?),\s*([A-Z]{2})\s+(\d{5})\b/
      );
      if (!addrM) continue;

      const street = addrM[1].trim();
      const city = addrM[2].trim();
      const state = addrM[3].toUpperCase();
      const zipCode = addrM[4];

      if (isZip && zipCode !== params.locQuery.trim()) continue;

      const bedsM = cardText.match(/(\d+)\s*Beds?/i);
      const bathsM = cardText.match(/(\d+(?:\.\d+)?)\s*Baths?/i);
      const sqftM = cardText.match(/([0-9,]{3,6})\s*Sq\s*Ft/i);

      // Extract Thumbnail Image from cardSlice
      const imgM = cardSlice.match(
        /(?:src|data-src)="(https:\/\/images\.homes\.com\/listings\/[^"]+\.(?:jpg|jpeg|webp)[^"]*)"/i
      );
      const imageUrl = imgM?.[1] || null;

      // Homes.com puts Remarks + "Agent Name. BROKERAGE NAME. 11222 Strategy Ct, Jacksonville, FL 32256" right before repeating the address!
      let courtesyOf = "";
      let description: string | null = null;

      const escapedStreetNum = street.split(/\s+/)[0];
      // Look for: `[Agent Name] [ALL-CAPS OR MIXED BROKERAGE NAME] [Street Number]`
      const agentBeforeRepeatAddr = new RegExp(
        `([A-Z][a-zA-Z .'-]{2,34}?)\\s*[·•.]?\\s+([A-Z][A-Z0-9 &.,'/-]{3,60}?(?:REALTY|REAL ESTATE|SPECIALISTS|PROPERTIES|GROUP|CORP|LLC|INC|BROKERAGE|HOMES|PARTNERS|VANGUARD|COMPASS|EXP|RE\\/MAX|REMAX|WATSON|KELLER WILLIAMS)[A-Z0-9 &.,'/-]{0,20})\\.?\\s+${escapedStreetNum}\\s+`,
        "i"
      );

      const agMatch = cardText.match(agentBeforeRepeatAddr);
      if (agMatch) {
        courtesyOf = formatCourtesyCredit(agMatch[1], agMatch[2]);
      }

      // Extract remarks snippet between "Sq Ft." and the Agent Name
      const remarksM = cardText.match(
        /Sq\s*Ft\.?\s+([A-Z*'"0-9][\s\S]{55,520}?)(?=\s+[A-Z][a-z]+\s+[A-Z][a-zA-Z'-]+\s+[A-Z]{2,})/
      );
      if (remarksM?.[1] && isValidPropertyDescription(remarksM[1], city)) {
        description = remarksM[1].trim();
      }

      results.push({
        street,
        city,
        state,
        zipCode,
        price,
        beds: bedsM ? Number(bedsM[1]) : 3,
        baths: bathsM ? Number(bathsM[1]) : 2,
        sqft: sqftM ? Number(sqftM[1].replace(/,/g, "")) : 0,
        courtesyOf,
        description,
        imageUrl,
        detailUrl,
      });
    }
  }

  return results;
}

// PRIMARY ENGINE B: Dedicated Brokerage Pinpoint Search (e.g., when "Pin REMAX Specialists listings first" is checked!)
// Searches web index specifically for active Homes.com / Zillow / Realty listings by that exact brokerage in the requested Zip Codes / Cities!
async function fetchTargetedBrokerageListings(params: {
  officeName: string;
  locations: string[];
}): Promise<CourtesySuggestion[]> {
  if (!params.officeName.trim()) return [];

  // Normalize "REMAX Specialists" -> search both "RE/MAX SPECIALISTS" and "REMAX Specialists"
  const rawOffice = params.officeName.trim();
  const slashVariant = rawOffice.replace(/\bremax\b/i, "RE/MAX");

  const locClause = params.locations
    .slice(0, 4)
    .map((l) => `"${l}"`)
    .join(" OR ");

  const query = `site:homes.com/property (${locClause}) ("${slashVariant}" OR "${rawOffice}")`;

  const searchPages = await Promise.all([
    fetchHtmlWithTimeout(
      `https://search.yahoo.com/search?p=${encodeURIComponent(query)}`,
      4000
    ),
    fetchHtmlWithTimeout(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}`,
      4000
    ),
    fetchHtmlWithTimeout(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      4000
    ),
  ]);

  const joined = searchPages.join("\n");
  const candidateUrls: string[] = [];

  for (const enc of joined.matchAll(
    /(?:uddg=|RU=)(https?%3A%2F%2Fwww\.homes\.com%2Fproperty%2F[^&"'<>]+)/gi
  )) {
    try {
      candidateUrls.push(decodeURIComponent(enc[1]));
    } catch {}
  }
  for (const dir of joined.matchAll(
    /https:\/\/www\.homes\.com\/property\/[a-z0-9-]+\/[a-z0-9]+\/?/gi
  )) {
    candidateUrls.push(dir[0]);
  }

  const uniquePropUrls = Array.from(new Set(candidateUrls)).slice(0, 8);
  if (uniquePropUrls.length === 0) return [];

  const detailPages = await Promise.all(
    uniquePropUrls.map(async (url) => ({
      url,
      html: await fetchHtmlWithTimeout(url, 4200),
    }))
  );

  const pinned: CourtesySuggestion[] = [];

  for (const { url, html } of detailPages) {
    if (!html) continue;
    const text = htmlToCleanText(html);

    // Must be active for sale (skip "Recently Sold" / "Off Market" / "Per Month")
    if (
      /\bRecently\s+Sold\b|\bSold\s+[A-Z][a-z]{2}\s+\d{1,2},\s+202\d\b|\bOff\s+Market\b|\bPer\s+Month\b/i.test(
        text.slice(0, 1400)
      )
    ) {
      continue;
    }

    const title =
      html.match(/<title>([^<]+)<\/title>/i)?.[1] || "";
    const addrM = (title + " " + text.slice(0, 800)).match(
      /\b(\d{1,6}\s+[A-Za-z0-9 .#'-]+?),\s*([A-Za-z .'-]+?),\s*([A-Z]{2})\s+(\d{5})\b/
    );
    if (!addrM) continue;

    const street = addrM[1].trim();
    const city = addrM[2].trim();
    const state = addrM[3].toUpperCase();
    const zipCode = addrM[4];

    const priceM = text.slice(0, 1800).match(/\$\s*([0-9]{2,3}(?:,[0-9]{3})+)/);
    const price = priceM ? Number(priceM[1].replace(/,/g, "")) : 0;
    if (price < 50000) continue;

    const bedsM = text.slice(0, 1800).match(/(\d+)\s*Beds?/i);
    const bathsM = text.slice(0, 1800).match(/(\d+(?:\.\d+)?)\s*Baths?/i);
    const sqftM = text.slice(0, 1800).match(/([0-9,]{3,6})\s*(?:Sq\s*Ft|sqft)/i);
    const mlsM = text.match(/\bMLS\s*#?\s*:?\s*([0-9]{6,9})\b/i);

    // Homes.com detail page attribution: "Listing Agent Greg Mosley RE/MAX SPECIALISTS License #0631208"
    const agentBlockM = text.match(
      /Listing\s+Agent\s*[:.]?\s*([A-Z][a-zA-Z .'-]{3,38}?)\s+(RE\/MAX\s+SPECIALISTS(?:\s+PV)?|[A-Z][A-Z0-9 &.,'/-]{3,55}?)(?=\s+License|\s+Listed\s+on|\s+Co-Listing|\s+\(?\d{3}\)?[-.\s]\d{3})/i
    );

    const courtesyOf = agentBlockM
      ? formatCourtesyCredit(agentBlockM[1], agentBlockM[2])
      : slashVariant;

    if (!isBrokerageMatch(courtesyOf, rawOffice)) continue;

    const photos = extractPhotosFromHomesComHtml(html);
    const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;

    pinned.push({
      id: `hc-${normalizeAddrKey(fullAddress)}`,
      address: fullAddress,
      street,
      city,
      state,
      zipCode,
      mlsNumber: mlsM?.[1] || undefined,
      listedDate: "Office Listing",
      price,
      beds: bedsM ? Number(bedsM[1]) : 3,
      baths: bathsM ? Number(bathsM[1]) : 2,
      sqft: sqftM ? Number(sqftM[1].replace(/,/g, "")) : 0,
      courtesyOf,
      imageUrl: photos[0] || null,
      imageUrls: photos,
      listingUrl: url,
      zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
        fullAddress
      )}_rb/`,
      sourceSite: "Homes.com",
      leadScore: 98,
      whyGoodLeadMagnet: `Matches your brokerage office (${courtesyOf})`,
      isSameOffice: true,
    });
  }

  return pinned;
}

function extractPhotosFromHomesComHtml(html: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of html.matchAll(
    /https:\/\/images\.homes\.com\/listings\/[^\s"'<>\\]+\.(?:jpg|jpeg|webp)/gi
  )) {
    const raw = m[0].replace(/\\u002F/g, "/");
    // Upgrade Homes.com thumbnails (/102/ or /115/) to high-res (/214/ = 1024px+ HD) and deduplicate by image filename
    const hd = raw.replace(/\/listings\/\d+\//, "/listings/214/");
    const fileKey = (hd.split("/").pop() || hd).toLowerCase();
    if (seen.has(fileKey)) continue;
    seen.add(fileKey);
    out.push(hd);
  }
  return out;
}

function scoreLeadPotential(params: {
  price: number;
  beds: number;
  isSameOffice: boolean;
  hasCourtesy: boolean;
}): { score: number; reason: string } {
  let score = 82;
  const reasons: string[] = [];

  if (params.isSameOffice) {
    score += 13;
    reasons.push("Matches your brokerage office");
  }
  if (params.hasCourtesy) score += 2;
  if (params.beds >= 3 && params.beds <= 4) {
    score += 4;
    reasons.push(`${params.beds}-bed layout hits peak buyer search demand`);
  }
  if (params.price >= 200000 && params.price <= 650000) {
    score += 3;
    reasons.push("High-click price band for low-CPL buyer ads");
  }

  return {
    score: Math.min(99, score),
    reason:
      reasons.join(" • ") ||
      "Active multi-brokerage MLS listing ideal for buyer lead ads",
  };
}

// Combines Homes.com Multi-Brokerage Search (Primary!) + Background GIS Metadata Helper (for MLS#, Lat/Lng & 60-Photo CDN IDs — EXCLUDING Redfin-only takeover!)
async function fetchMultiBrokerageListingsForLocation(params: {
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
  const geo = await resolveLocationGeo(params.locQuery);
  if (!geo) return [];

  const isStrictZip = /^\d{5}$/.test(params.locQuery.trim());

  // Run Homes.com Multi-Brokerage SRP + Background GIS Coordinate/MLS-ID helper in parallel
  const gisUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=60&ord=days-on-redfin-asc&page_number=1&sf=1,2,3,5,6,7&status=9&uipt=1,2,3,4,7&v=8${
    params.minBeds > 0 ? `&min_num_beds=${params.minBeds}` : ""
  }${params.minBaths > 0 ? `&min_num_baths=${params.minBaths}` : ""}${
    params.minPrice > 0 ? `&min_price=${params.minPrice}` : ""
  }${params.maxPrice > 0 ? `&max_price=${params.maxPrice}` : ""}&user_poly=${encodeURIComponent(
    geo.poly
  )}`;

  const [homesComCards, gisJson] = await Promise.all([
    fetchHomesComListingsForArea({
      locQuery: params.locQuery,
      cityName: geo.cityName,
      cityStateSlug: geo.cityStateSlug,
      stateCode: geo.stateCode,
      zipCode: geo.zipCode,
      propertyTypes: params.propertyTypes,
    }),
    fetchStingrayJson(gisUrl, 4500),
  ]);

  // Index GIS metadata strictly by street address so Homes.com cards inherit exact GPS lat/lng, MLS #, and 60-photo CDN IDs
  const gisByStreet = new Map<string, any>();
  for (const h of gisJson?.payload?.homes || []) {
    const st = String(h?.streetLine?.value || h?.streetLine || "").trim();
    if (st) gisByStreet.set(normalizeAddrKey(st), h);
  }

  const combined = new Map<string, CourtesySuggestion>();

  // 1. Add ALL Multi-Brokerage Homes.com listings FIRST (RE/MAX, Watson, KW, Coldwell Banker, eXp, Florida Homes Realty, etc.)
  for (const hc of homesComCards) {
    if (params.minPrice > 0 && hc.price < params.minPrice) continue;
    if (params.maxPrice > 0 && hc.price > params.maxPrice) continue;
    if (params.minBeds > 0 && hc.beds < params.minBeds) continue;
    if (params.minBaths > 0 && hc.baths < params.minBaths) continue;

    // Skip Redfin Corporation listings so the feed showcases real multi-brokerage inventory
    if (/redfin\s+corp/i.test(hc.courtesyOf)) continue;

    if (
      params.ownAgentName &&
      (!hc.courtesyOf ||
        !hc.courtesyOf
          .toLowerCase()
          .includes(params.ownAgentName.toLowerCase()))
    ) {
      continue;
    }

    const sk = normalizeAddrKey(hc.street);
    const gisMatch = gisByStreet.get(sk);
    const mlsId = String(
      gisMatch?.mlsId?.value || gisMatch?.mlsId || ""
    ).trim();
    const dataSourceId = Number(
      gisMatch?.dataSourceId?.value ?? gisMatch?.dataSourceId ?? 0
    );

    const fullAddress = `${hc.street}, ${hc.city}, ${hc.state} ${hc.zipCode}`;
    const isSameOffice = isBrokerageMatch(hc.courtesyOf, params.officeName);
    const scored = scoreLeadPotential({
      price: hc.price,
      beds: hc.beds,
      isSameOffice,
      hasCourtesy: Boolean(hc.courtesyOf),
    });

    const heroPhoto =
      hc.imageUrl ||
      (dataSourceId && mlsId
        ? `https://ssl.cdn-redfin.com/photo/${dataSourceId}/bigphoto/${mlsId.slice(
            -3
          )}/${mlsId}_0.jpg`
        : null);

    combined.set(sk, {
      id: `hc-${normalizeAddrKey(fullAddress)}`,
      propertyId: gisMatch?.propertyId
        ? String(gisMatch.propertyId)
        : undefined,
      listingId: gisMatch?.listingId ? String(gisMatch.listingId) : undefined,
      dataSourceId: dataSourceId || undefined,
      mlsNumber: mlsId || undefined,
      address: fullAddress,
      street: hc.street,
      city: hc.city,
      state: hc.state,
      zipCode: hc.zipCode,
      latitude:
        Number(
          gisMatch?.latLong?.value?.latitude ?? gisMatch?.latLong?.latitude ?? 0
        ) || undefined,
      longitude:
        Number(
          gisMatch?.latLong?.value?.longitude ??
            gisMatch?.latLong?.longitude ??
            0
        ) || undefined,
      listedDate: "Active MLS",
      price: hc.price,
      beds: hc.beds,
      baths: hc.baths,
      sqft: hc.sqft,
      courtesyOf: hc.courtesyOf,
      description: hc.description,
      imageUrl: heroPhoto,
      imageUrls: hc.imageUrl ? [hc.imageUrl] : [],
      listingUrl: hc.detailUrl,
      zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
        fullAddress
      )}_rb/`,
      sourceSite: "Homes.com",
      leadScore: scored.score,
      whyGoodLeadMagnet: scored.reason,
      isSameOffice,
    });
  }

  // 2. Supplement with NON-REDFIN MLS listings from GIS if Homes.com had fewer than 20 in that zip (strictly filtering OUT Redfin Corporation!)
  if (combined.size < 20 && !params.ownAgentName) {
    for (const h of gisJson?.payload?.homes || []) {
      if (h?.isRedfin) continue; // EXCLUDE Redfin-listed homes!
      const rawBroker = String(
        h?.brokerageName || h?.attributionInfo?.brokerName || ""
      );
      if (/redfin/i.test(rawBroker)) continue;

      const street = String(
        h?.streetLine?.value || h?.streetLine || ""
      ).trim();
      const city = String(h?.city || geo.cityName).trim();
      const state = String(h?.state || geo.stateCode).trim().toUpperCase();
      const zipCode = String(h?.zip || h?.postalCode?.value || "").trim();
      if (!street || !zipCode) continue;
      if (isStrictZip && zipCode !== params.locQuery.trim()) continue;

      const sk = normalizeAddrKey(street);
      if (combined.has(sk)) continue;

      const price = Number(h?.price?.value ?? h?.price ?? 0);
      const beds = Number(h?.beds ?? 0);
      const baths = Number(h?.baths ?? 0);
      const sqft = Number(h?.sqFt?.value ?? h?.sqFt ?? 0);
      if (price < 50000) continue;

      const mlsId = String(h?.mlsId?.value || h?.mlsId || "").trim();
      const dataSourceId = Number(
        h?.dataSourceId?.value ?? h?.dataSourceId ?? 0
      );
      const courtesyOf = formatCourtesyCredit(
        h?.listingAgent?.name || h?.attributionInfo?.listingAgentName || "",
        rawBroker
      );

      const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;
      const isSameOffice = isBrokerageMatch(courtesyOf, params.officeName);
      const scored = scoreLeadPotential({
        price,
        beds,
        isSameOffice,
        hasCourtesy: Boolean(courtesyOf),
      });

      combined.set(sk, {
        id: `mls-${normalizeAddrKey(fullAddress)}`,
        propertyId: h?.propertyId ? String(h.propertyId) : undefined,
        listingId: h?.listingId ? String(h.listingId) : undefined,
        dataSourceId: dataSourceId || undefined,
        mlsNumber: mlsId || undefined,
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
        listedDate: "Active MLS",
        price,
        beds,
        baths,
        sqft,
        courtesyOf,
        imageUrl:
          dataSourceId && mlsId
            ? `https://ssl.cdn-redfin.com/photo/${dataSourceId}/bigphoto/${mlsId.slice(
                -3
              )}/${mlsId}_0.jpg`
            : null,
        imageUrls: [],
        listingUrl: `https://www.homes.com/${geo.cityStateSlug}/${zipCode}/`,
        zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
          fullAddress
        )}_rb/`,
        sourceSite: "MLS",
        leadScore: scored.score,
        whyGoodLeadMagnet: scored.reason,
        isSameOffice,
      });
    }
  }

  const list = Array.from(combined.values());
  list.sort((a, b) => {
    if (a.isSameOffice !== b.isSameOffice) return a.isSameOffice ? -1 : 1;
    if (Boolean(a.courtesyOf) !== Boolean(b.courtesyOf)) {
      return a.courtesyOf ? -1 : 1;
    }
    return b.leadScore - a.leadScore;
  });

  return list;
}

// Scrapes Homes.com & Realty.com Detail Pages directly for ALL High-Res Photos, Exact Agent + Brokerage, and Full MLS Description
async function fetchHomesAndRealtyDetail(params: {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  detailUrlHint?: string;
}): Promise<{
  courtesyOf: string;
  description: string | null;
  photos: string[];
  mlsNumber?: string;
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
    .replace(/\bBoulevard\b/gi, "Blvd");

  let homesDetailUrl =
    params.detailUrlHint && /homes\.com\/property\//i.test(params.detailUrlHint)
      ? params.detailUrlHint
      : "";

  // If no Homes.com property URL was passed yet, find it quickly via search
  if (!homesDetailUrl && params.street) {
    const q = `site:homes.com/property "${params.street}" "${
      params.zipCode || params.city
    }"`;
    const srp = await fetchHtmlWithTimeout(
      `https://search.yahoo.com/search?p=${encodeURIComponent(q)}`,
      3500
    );
    const mEnc = srp.match(
      /RU=(https?%3A%2F%2Fwww\.homes\.com%2Fproperty%2F[^&"'<>]+)/i
    );
    const mDir = srp.match(
      /https:\/\/www\.homes\.com\/property\/[a-z0-9-]+\/[a-z0-9]+\/?/i
    );
    if (mEnc?.[1]) {
      try {
        homesDetailUrl = decodeURIComponent(mEnc[1]);
      } catch {}
    } else if (mDir?.[0]) {
      homesDetailUrl = mDir[0];
    }
  }

  const candidateUrls = [
    homesDetailUrl,
    `https://www.realty.com/homedetails/${slugify(
      `${streetAbbrev}-${params.city}-${params.state}-${params.zipCode}`
    )}`,
    `https://www.realty.com/homedetails/${slugify(
      `${params.street}-${params.city}-${params.state}-${params.zipCode}`
    )}`,
  ].filter(Boolean);

  let foundAgent = "";
  let foundBroker = "";
  let foundDesc: string | null = null;
  let foundMls: string | undefined;
  let bestPhotos: string[] = [];
  const streetNum = params.street.trim().split(/\s+/)[0] || "";

  for (const url of candidateUrls) {
    const html = await fetchHtmlWithTimeout(url, 4500);
    if (!html || (streetNum && !html.includes(streetNum))) continue;

    if (/homes\.com/i.test(url)) {
      const hcPhotos = extractPhotosFromHomesComHtml(html);
      if (hcPhotos.length > bestPhotos.length) bestPhotos = hcPhotos;

      const text = htmlToCleanText(html);
      const mlsM = text.match(/\bMLS\s*#?\s*:?\s*([A-Z0-9]{5,12})\b/i);
      if (mlsM?.[1] && !foundMls) foundMls = mlsM[1];

      // Homes.com Detail Attribution: "Listing Agent Greg Mosley RE/MAX SPECIALISTS License #0631208"
      const hcAgentM = text.match(
        /Listing\s+Agent\s*[:.]?\s*([A-Z][a-zA-Z .'-]{3,38}?)\s+([A-Z][A-Z0-9 &.,'/-]{3,65}?)(?=\s+License\s*#|\s+Listed\s+on|\s+Co-Listing|\s+Ask\s+Agents|\s+\(?\d{3}\)?[-.\s]\d{3})/i
      );
      if (hcAgentM) {
        if (!foundAgent) foundAgent = cleanAttributionPart(hcAgentM[1]);
        if (!foundBroker) foundBroker = cleanAttributionPart(hcAgentM[2]);
      }

      // Homes.com Full Property Description sits right before "Listing Agent"
      const hcDescM = text.match(
        /(?:About\s+This\s+Home|Sq\s*Ft)\s*\.?\s*([A-Z*'"0-9][\s\S]{70,2200}?)(?=\s+Listing\s+Agent\b)/i
      );
      if (
        hcDescM?.[1] &&
        !foundDesc &&
        isValidPropertyDescription(hcDescM[1], params.city)
      ) {
        foundDesc = hcDescM[1].trim();
      }
    } else {
      // Realty.com Detail Parser
      const text = htmlToCleanText(html);
      const realtyM = text.match(
        /([A-Z][A-Za-z .,'-]{3,42}?)\s*[.·•,]?\s*Courtesy\s+of\s+([A-Z][A-Za-z0-9 &.,'/-]{3,65}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\s+realMLS|\s+NEFMLS|\s+MLS|\.)/i
      );
      if (realtyM) {
        if (!foundAgent) foundAgent = cleanAttributionPart(realtyM[1]);
        if (!foundBroker) foundBroker = cleanAttributionPart(realtyM[2]);
      }

      if (!foundDesc) {
        const aboutM = text.match(
          /About\s+this\s+\d+\s+bedroom[^.]*?(?:house|home|condo|townhouse|property)\s*\.?\s*([A-Z][\s\S]{60,1600}?)(?=\s+[A-Z][A-Za-z .,'-]{2,40}\s+Courtesy\s+of|\s+Courtesy\s+of|\s+Interior\s+features)/i
        );
        if (aboutM?.[1] && isValidPropertyDescription(aboutM[1], params.city)) {
          foundDesc = aboutM[1].trim();
        }
      }
    }
  }

  return {
    courtesyOf: formatCourtesyCredit(foundAgent, foundBroker),
    description: foundDesc,
    photos: bestPhotos,
    mlsNumber: foundMls,
  };
}

// Background 60-Photo MLS CDN Harvester (Deduplicated)
async function probeMlsCdnPhotos(params: {
  dataSourceId?: number;
  mlsNumber?: string;
}): Promise<string[]> {
  const ds = Number(params.dataSourceId || 0);
  const mls = String(params.mlsNumber || "").trim();
  if (!ds || mls.length < 3) return [];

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

  const subDir = mls.slice(-3);
  const suffixes = ["", "_0", "_1", "_2", "_3", "_4"];
  const discovered: string[] = [];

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
    const waveHits = await Promise.all(indices.map((i) => probeSingleIndex(i)));
    let misses = 0;
    for (const hit of waveHits) {
      if (hit) discovered.push(hit);
      else misses++;
    }
    if (misses >= 14) break;
  }

  return discovered;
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

// GET: Multi-Brokerage Homes.com + Dedicated Office Pinpoint Search (No Redfin Takeover!)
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

  // Run multi-zip Homes.com searches AND dedicated Brokerage Pinpoint search (when office checkbox is checked!) in parallel
  const [pinnedOfficeListings, locationBatches] = await Promise.all([
    officeName && !ownAgentName
      ? fetchTargetedBrokerageListings({
          officeName,
          locations: effectiveLocations,
        })
      : Promise.resolve([]),
    Promise.all(
      effectiveLocations.map((locQuery) =>
        fetchMultiBrokerageListingsForLocation({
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
    ),
  ]);

  const seenKeys = new Set<string>(existingKeys);
  const finalResults: CourtesySuggestion[] = [];

  const pushUnique = (item: CourtesySuggestion) => {
    if (minPrice > 0 && item.price < minPrice) return;
    if (maxPrice > 0 && item.price > maxPrice) return;
    if (minBeds > 0 && item.beds < minBeds) return;
    if (minBaths > 0 && item.baths < minBaths) return;

    const k = normalizeAddrKey(item.address);
    const streetZipKey = normalizeAddrKey(`${item.street}${item.zipCode}`);
    if (seenKeys.has(k) || seenKeys.has(streetZipKey)) return;
    seenKeys.add(k);
    seenKeys.add(streetZipKey);
    finalResults.push(item);
  };

  // 1. Place Pinned Brokerage Office matches (e.g. RE/MAX SPECIALISTS) right at the top!
  for (const item of pinnedOfficeListings) {
    pushUnique(item);
  }
  for (const batch of locationBatches) {
    for (const item of batch) {
      if (item.isSameOffice) pushUnique(item);
    }
  }

  // 2. Round-robin interleave all other brokerages evenly across every Zip Code / City!
  const maxBatchLen = Math.max(0, ...locationBatches.map((b) => b.length));
  for (let rowIdx = 0; rowIdx < maxBatchLen; rowIdx++) {
    for (let bIdx = 0; bIdx < locationBatches.length; bIdx++) {
      const item = locationBatches[bIdx]?.[rowIdx];
      if (!item) continue;
      pushUnique(item);
      if (finalResults.length >= 45) break;
    }
    if (finalResults.length >= 45) break;
  }

  return NextResponse.json({
    hasGoogleSearchKey: true,
    parsedLocations: effectiveLocations,
    totalFound: finalResults.length,
    suggestions: finalResults.slice(0, 45),
  });
}

// POST: Pulls ALL High-Res Photos (Homes.com HD Gallery + 60-Photo MLS CDN), Exact Agent + Brokerage, and Full MLS Description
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
  let dataSourceId = Number(body.dataSourceId || 0);
  let mlsNumber = String(body.mlsNumber || "").trim();
  let gisPrice = 0;
  let gisBeds = 0;
  let gisBaths = 0;
  let gisSqft = 0;

  if (!listingUrl && !fallbackAddrInput) {
    return NextResponse.json(
      { error: "Provide a listing URL or address." },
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

  // Resolve MLS # & dataSourceId in background for 60-photo MLS CDN lookup if not already present
  if ((!dataSourceId || !mlsNumber) && fullAddress) {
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
            if (!dataSourceId && matched.dataSourceId) {
              dataSourceId = Number(
                matched.dataSourceId?.value ?? matched.dataSourceId
              );
            }
            if (!mlsNumber && matched.mlsId) {
              mlsNumber = String(matched.mlsId?.value ?? matched.mlsId);
            }
            gisPrice = Number(matched?.price?.value ?? matched?.price ?? 0);
            gisBeds = Number(matched?.beds ?? 0);
            gisBaths = Number(matched?.baths ?? 0);
            gisSqft = Number(matched?.sqFt?.value ?? matched?.sqFt ?? 0);
          }
        }
      }
    } catch {}
  }

  const [portalDetail, cdnPhotos] = await Promise.all([
    fetchHomesAndRealtyDetail({
      street,
      city,
      state,
      zipCode,
      detailUrlHint: listingUrl,
    }),
    probeMlsCdnPhotos({ dataSourceId, mlsNumber }),
  ]);

  const galleryPhotos =
    portalDetail.photos.length >= cdnPhotos.length
      ? portalDetail.photos
      : cdnPhotos;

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
      mlsNumber: mlsNumber || portalDetail.mlsNumber || undefined,
      price: gisPrice || 0,
      beds: gisBeds || 0,
      baths: gisBaths || 0,
      sqft: gisSqft || 0,
      courtesyOf: portalDetail.courtesyOf,
      imageUrl: hostedPhotos[0] || null,
      imageUrls: hostedPhotos,
      description: portalDetail.description,
      photoNotice:
        hostedPhotos.length > 0
          ? `Automatically pulled & uploaded ${hostedPhotos.length} real MLS listing photo(s)${
              portalDetail.courtesyOf
                ? ` • Courtesy of ${portalDetail.courtesyOf}`
                : ""
            }!`
          : "Could not reach external photo gallery for this property — click Add / Upload Photos below to add images.",
    },
  });
}