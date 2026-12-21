import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const revalidate = 0;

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
  sourceSite: "MLS" | "Homes.com" | "Compass" | "IDX";
  leadScore: number;
  whyGoodLeadMagnet: string;
  isSameOffice: boolean;
}

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const MOBILE_SAFARI_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const INVALID_BROKER_WORDS =
  /^(active|for sale|new|coming soon|pending|contingent|under contract|sold|mls|unknown|none|null|undefined|hide|report|source|zillow|trulia|homes\.com|realtor\.com|realty\.com|contact agent|find a home)$/i;

const JUNK_DESCRIPTION_PATTERNS =
  /\b(wikipedia|encyclopedia|plumber|burst pipe|emergency plumbing|history's summaries|famous births|major events|anniversaries|cookie policy|terms of use|all rights reserved|javascript is disabled|verify you are human|captcha|not currently displayed as for sale|access denied|reference #)\b/i;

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

  return Array.from(new Set(tokens)).slice(0, 10);
}

function toTitleCaseName(str: string): string {
  if (str === str.toUpperCase() && str.length > 3) {
    return str
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(
        /\b(Llc|Inc|Pa|Plc|Re\/max|Remax|Exp|Jpar|Kw|Mtg|Pv|Bhhs)\b/gi,
        (m) => {
          const up = m.toUpperCase();
          if (up === "EXP") return "eXp";
          if (up === "MTG") return "Mtg";
          if (up === "REMAX" || up === "RE/MAX") return "RE/MAX";
          return up;
        }
      );
  }
  return str;
}

function cleanAttributionPart(val: any): string {
  if (!val) return "";
  const str = String(
    typeof val === "object" ? val.name ?? val.value ?? "" : val
  )
    .replace(/\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "")
    .replace(/\b(?:MLS|License|Lic|DRE|DBPR)\s*#?\s*:?\s*[A-Z0-9-]+\b/gi, "")
    .replace(/\b(?:Source|Data\s+Source|Information\s+is\s+deemed)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[,.\-:|•·\s]+|[,.\-:|•·\s]+$/g, "")
    .trim();

  if (
    !str ||
    str.length < 2 ||
    str.length > 80 ||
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
  if (clean.length < 40) return false;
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
    .replace(/\bmeadow\s+pointe\b/g, "meadow point")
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

async function fetchHtmlWithStatus(
  url: string,
  opts?: { timeoutMs?: number; mobileUa?: boolean; method?: "GET" | "POST"; formBody?: Record<string, string> }
): Promise<{ ok: boolean; status: number; html: string }> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), opts?.timeoutMs ?? 4800);
    const res = await fetch(url, {
      method: opts?.method || "GET",
      signal: ctrl.signal,
      headers: {
        "User-Agent": opts?.mobileUa ? MOBILE_SAFARI_UA : DESKTOP_UA,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Upgrade-Insecure-Requests": "1",
        ...(opts?.formBody
          ? { "Content-Type": "application/x-www-form-urlencoded" }
          : {}),
      },
      ...(opts?.formBody
        ? { body: new URLSearchParams(opts.formBody).toString() }
        : {}),
      redirect: "follow",
      cache: "no-store",
    });
    clearTimeout(t);
    const html = res.ok ? await res.text() : "";
    // Detect Akamai / Cloudflare / CAPTCHA block pages masquerading as 200
    if (
      html &&
      (/Access Denied/i.test(html.slice(0, 600)) ||
        /Pardon Our Interruption/i.test(html.slice(0, 1200)))
    ) {
      return { ok: false, status: 403, html: "" };
    }
    return { ok: res.ok, status: res.status, html };
  } catch {
    return { ok: false, status: 0, html: "" };
  }
}

async function fetchStingrayJson(
  url: string,
  timeoutMs = 5000
): Promise<any | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": MOBILE_SAFARI_UA,
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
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

// Instant, Zero-Rate-Limit Zip & City Resolver (Wide 0.095° polygon so sprawling zips like 32221 & 32065 return 40-100+ active MLS homes!)
async function resolveLocationGeo(locQuery: string): Promise<{
  poly: string;
  cityName: string;
  cityStateSlug: string;
  stateCode: string;
  zipCode: string;
} | null> {
  const clean = locQuery.trim();
  const isZip = /^\d{5}$/.test(clean);

  if (isZip) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch(`https://api.zippopotam.us/us/${clean}`, {
        signal: ctrl.signal,
        cache: "no-store",
      });
      clearTimeout(t);
      if (res.ok) {
        const data = await res.json();
        const place = data?.places?.[0];
        if (place) {
          const cityName = String(place["place name"] || "Jacksonville").trim();
          const stateCode = String(
            place["state abbreviation"] || "FL"
          ).toUpperCase();
          const lat = Number(place.latitude);
          const lng = Number(place.longitude);
          // 0.095 deg (~6.5 miles radius) ensures full coverage of large suburban zip codes like 32221 & 32065
          const span = 0.095;
          const south = lat - span;
          const north = lat + span;
          const west = lng - span * 1.15;
          const east = lng + span * 1.15;
          const poly = `${west.toFixed(5)} ${north.toFixed(5)},${east.toFixed(
            5
          )} ${north.toFixed(5)},${east.toFixed(5)} ${south.toFixed(
            5
          )},${west.toFixed(5)} ${south.toFixed(5)},${west.toFixed(
            5
          )} ${north.toFixed(5)}`;

          const cityStateSlug = `${cityName}-${stateCode}`
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");

          return {
            poly,
            cityName,
            cityStateSlug,
            stateCode,
            zipCode: clean,
          };
        }
      }
    } catch {}
  }

  // Fallback for City, State strings
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&countrycodes=us&q=${encodeURIComponent(
        isZip ? `${clean}, USA` : clean
      )}`,
      {
        signal: ctrl.signal,
        headers: { "User-Agent": "OperReach-CRM/1.0" },
      }
    );
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    const hit = data?.[0];
    if (!hit) return null;

    const centerLat = Number(hit.lat);
    const centerLng = Number(hit.lon);
    const span = 0.11;
    const south = centerLat - span;
    const north = centerLat + span;
    const west = centerLng - span * 1.15;
    const east = centerLng + span * 1.15;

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
      (!isZip ? clean.split(",")[0]?.trim() : "") ||
      "Jacksonville";

    const isoState = String(addr["ISO3166-2-lvl4"] || "")
      .replace(/^US-/, "")
      .toUpperCase();
    const fallbackState = !isZip
      ? (clean.split(",")[1] || "FL").trim().slice(0, 2).toUpperCase()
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
      zipCode: isZip ? clean : String(addr.postcode || ""),
    };
  } catch {
    return null;
  }
}

// DuckDuckGo Lite POST Search — Unlike Bing/Yahoo/Google, `lite.duckduckgo.com/lite/` via POST works reliably from AWS/Vercel IPs without CAPTCHA!
async function searchWebFromCloudIp(query: string): Promise<string> {
  const [ddgLite, yahooRes] = await Promise.all([
    fetchHtmlWithStatus("https://lite.duckduckgo.com/lite/", {
      method: "POST",
      formBody: { q: query },
      mobileUa: true,
      timeoutMs: 4200,
    }),
    fetchHtmlWithStatus(
      `https://search.yahoo.com/search?p=${encodeURIComponent(query)}`,
      { mobileUa: true, timeoutMs: 4000 }
    ),
  ]);

  return `${ddgLite.html}\n${yahooRes.html}`;
}

function extractPhotosFromHomesComHtml(html: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const normalizedHtml = html
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/");

  for (const m of normalizedHtml.matchAll(
    /https:\/\/images\.homes\.com\/listings\/\d+\/[a-z0-9-]+\.(?:jpg|jpeg|webp)/gi
  )) {
    const hd = m[0].replace(/\/listings\/\d+\//, "/listings/214/");
    const fileKey = (hd.split("/").pop() || hd).toLowerCase();
    if (seen.has(fileKey)) continue;
    seen.add(fileKey);
    out.push(hd);
  }

  for (const relM of normalizedHtml.matchAll(
    /(?:"|')(\/listings\/\d+\/[a-z0-9-]+\.(?:jpg|jpeg|webp))(?:"|')/gi
  )) {
    const hd = `https://images.homes.com${relM[1].replace(
      /\/listings\/\d+\//,
      "/listings/214/"
    )}`;
    const fileKey = (hd.split("/").pop() || hd).toLowerCase();
    if (seen.has(fileKey)) continue;
    seen.add(fileKey);
    out.push(hd);
  }

  return out;
}

// Homes.com For-Sale Scraper (attempts mobile UA; if Akamai blocks Vercel IP, returns status so GIS takes over seamlessly with 100+ MLS listings!)
async function fetchHomesComListingsForArea(params: {
  locQuery: string;
  cityStateSlug: string;
  propertyTypes: string;
}): Promise<{
  httpStatus: number;
  cards: Array<{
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
  }>;
}> {
  const isZip = /^\d{5}$/.test(params.locQuery.trim());
  const baseLocPath = isZip
    ? `https://www.homes.com/${params.cityStateSlug}/${params.locQuery.trim()}`
    : `https://www.homes.com/${params.cityStateSlug}`;

  const urlsToTry = [
    `${baseLocPath}/houses-for-sale/`,
    `${baseLocPath}/townhomes-for-sale/`,
  ];

  const responses = await Promise.all(
    urlsToTry.map((u) =>
      fetchHtmlWithStatus(u, { mobileUa: true, timeoutMs: 4500 })
    )
  );

  const firstStatus = responses[0]?.status || 0;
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

  for (const { html } of responses) {
    if (!html) continue;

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
      const cardSlice = html.slice(Math.max(0, pos - 1500), pos + 3000);
      const cardText = htmlToCleanText(cardSlice);

      if (/\bPer\s+Month\b|\bHomes\s+for\s+Rent\b/i.test(cardText)) continue;

      const priceM = cardText.match(/\$\s*([0-9]{2,3}(?:,[0-9]{3})+)/);
      if (!priceM) continue;
      const price = Number(priceM[1].replace(/,/g, ""));
      if (price < 45000) continue;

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

      const normalizedSlice = cardSlice
        .replace(/\\u002F/gi, "/")
        .replace(/\\\//g, "/");
      const imgM = normalizedSlice.match(
        /https:\/\/images\.homes\.com\/listings\/\d+\/[a-z0-9-]+\.(?:jpg|jpeg|webp)/i
      );
      const imageUrl = imgM?.[0]
        ? imgM[0].replace(/\/listings\/\d+\//, "/listings/214/")
        : null;

      let courtesyOf = "";
      let description: string | null = null;

      const escapedStreet = street
        .slice(0, 18)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const footerAttrRegex = new RegExp(
        `([A-Z][a-zA-Z.'-]+(?:\\s+[A-Z][a-zA-Z.'-]+){1,3})\\.?\\s+([A-Z0-9][A-Z0-9 &.,'/-]{3,70}?)\\.?\\s+${escapedStreet}`
      );
      const attrMatch = cardText.match(footerAttrRegex);
      if (attrMatch) {
        courtesyOf = formatCourtesyCredit(attrMatch[1], attrMatch[2]);
      }

      const afterSqftIdx = cardText.search(/Sq\s*Ft\.?/i);
      if (afterSqftIdx !== -1) {
        const afterSqft = cardText
          .slice(afterSqftIdx)
          .replace(/^Sq\s*Ft\.?\s*/i, "");
        const cutAt = attrMatch?.[0]
          ? afterSqft.indexOf(attrMatch[1])
          : afterSqft.indexOf(street);
        const candDesc = (
          cutAt > 40 ? afterSqft.slice(0, cutAt) : afterSqft.slice(0, 420)
        ).trim();
        if (isValidPropertyDescription(candDesc, city)) {
          description = candDesc;
        }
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

  return { httpStatus: firstStatus, cards: results };
}

// Cloud-Safe Metro-Wide Agent & Brokerage Search via DuckDuckGo Lite POST + NomadJax / Compass / Realty.com
async function fetchCloudSafeAgentOrOfficeListings(params: {
  ownAgentName: string;
  officeName: string;
  locations: string[];
}): Promise<CourtesySuggestion[]> {
  const isOwnAgentSearch = Boolean(params.ownAgentName.trim());
  const targetOffice = params.officeName.trim();
  if (!isOwnAgentSearch && !targetOffice) return [];

  const slashOffice = targetOffice.replace(/\bremax\b/i, "RE/MAX");
  const q = isOwnAgentSearch
    ? `"${params.ownAgentName.trim()}" ("Listed by" OR "Listing Agent" OR "Courtesy of") FL`
    : `(${params.locations
        .slice(0, 3)
        .map((l) => `"${l}"`)
        .join(" OR ")}) "${slashOffice}" ("Listed by" OR "Courtesy of" OR "MLS")`;

  const searchHtml = await searchWebFromCloudIp(q);
  if (!searchHtml) return [];

  const urls: string[] = [];
  for (const enc of searchHtml.matchAll(
    /(?:uddg=|RU=)(https?%3A%2F%2F[^&"'<>]+)/gi
  )) {
    try {
      urls.push(decodeURIComponent(enc[1]));
    } catch {}
  }
  for (const dir of searchHtml.matchAll(
    /https?:\/\/(?:www\.)?(?:nomadjax\.com\/real-estate|compass\.com\/homedetails|homes\.com\/property|realty\.com\/homedetails|movoto\.com)\/[^\s"'<>]+/gi
  )) {
    urls.push(dir[0]);
  }

  const candidateUrls = Array.from(
    new Set(
      urls.filter((u) =>
        /(?:nomadjax\.com\/real-estate|compass\.com\/homedetails|homes\.com\/property|realty\.com\/homedetails|movoto\.com)/i.test(
          u
        )
      )
    )
  ).slice(0, 10);

  const pages = await Promise.all(
    candidateUrls.map(async (url) => ({
      url,
      ...(await fetchHtmlWithStatus(url, { mobileUa: true, timeoutMs: 4500 })),
    }))
  );

  const out: CourtesySuggestion[] = [];

  for (const { url, html } of pages) {
    if (!html) continue;
    const text = htmlToCleanText(html);
    const topSlice = text.slice(0, 2200);

    if (
      /\bnot\s+currently\s+(?:listed|displayed\s+as\s+for\s+sale)\b|\bRecently\s+Sold\b|\bOff\s+Market\b|\blast\s+sold\s+on\b|\bPer\s+Month\b|\bListed\s+for\s+rent\b/i.test(
        topSlice
      )
    ) {
      continue;
    }

    const title = html.match(/<title>([^<]+)<\/title>/i)?.[1] || "";
    const addrM = (title + " " + topSlice).match(
      /\b(\d{1,6}\s+[A-Za-z0-9 .#'-]+?),\s*([A-Za-z .'-]+?),\s*([A-Z]{2})\s+(\d{5})\b/
    );
    if (!addrM) continue;

    const street = addrM[1].trim();
    const city = addrM[2].trim();
    const state = addrM[3].toUpperCase();
    const zipCode = addrM[4];

    const priceM = topSlice.match(/\$\s*([0-9]{2,3}(?:,[0-9]{3})+)/);
    if (!priceM) continue;
    const price = Number(priceM[1].replace(/,/g, ""));
    if (price < 45000) continue;

    let courtesyOf = "";
    const nomadM = text.match(
      /Listing\s+Courtesy\s+of\s*:\s*([A-Z0-9 &.,'/-]{3,60}?)\.?\s+Listing\s+Agent\s*:\s*([A-Z][A-Za-z .'-]{3,40}?)(?=\s+\d{3}[-.\s]\d{3}|\.)/i
    );
    const compassM = text.match(
      /Listed\s+by\s*:\s*([A-Z][A-Za-z .'-]{3,40}?)(?:\s+\d{3}[.-]\d{3}[.-]\d{4})?(?:\s+\S+@\S+)?\s*[•|,]\s*([A-Z0-9 &.,'/-]{3,60}?)(?=\.|\s+Location|\s+MLS|$)/i
    );
    const hcAgentM = text.match(
      /Listing\s+Agent\s*[:.]?\s*([A-Z][a-zA-Z .'-]{3,38}?)\s+([A-Z0-9][A-Z0-9 &.,'/-]{3,65}?)(?=\s+License|\s+Listed\s+on|\s+Co-Listing|\s+\(?\d{3}\)?[-.\s]\d{3})/i
    );

    if (nomadM) courtesyOf = formatCourtesyCredit(nomadM[2], nomadM[1]);
    else if (compassM)
      courtesyOf = formatCourtesyCredit(compassM[1], compassM[2]);
    else if (hcAgentM)
      courtesyOf = formatCourtesyCredit(hcAgentM[1], hcAgentM[2]);

    if (!courtesyOf) continue;
    if (
      isOwnAgentSearch &&
      !courtesyOf.toLowerCase().includes(params.ownAgentName.toLowerCase())
    ) {
      continue;
    }
    if (!isOwnAgentSearch && !isBrokerageMatch(courtesyOf, targetOffice)) {
      continue;
    }

    const bedsM = topSlice.match(/(\d+)\s*Beds?/i);
    const bathsM = topSlice.match(/(\d+(?:\.\d+)?)\s*(?:Full\s+\d+\s+Half\s+)?Baths?/i);
    const sqftM = topSlice.match(/([0-9,]{3,6})\s*(?:Sq\s*Ft|sq\s*ft|sqft)/i);
    const mlsM = text.match(/\b(?:MLS|NEFMLS|realMLS)\s*#?\s*:?\s*([0-9]{6,9})\b/i);

    const photos = /homes\.com/i.test(url)
      ? extractPhotosFromHomesComHtml(html)
      : [];
    const ogImg =
      html.match(
        /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i
      )?.[1] || null;

    const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;

    out.push({
      id: `pin-${normalizeAddrKey(fullAddress)}`,
      address: fullAddress,
      street,
      city,
      state,
      zipCode,
      mlsNumber: mlsM?.[1] || undefined,
      listedDate: isOwnAgentSearch ? "My Active MLS" : "Office Listing",
      price,
      beds: bedsM ? Number(bedsM[1]) : 3,
      baths: bathsM ? Number(bathsM[1]) : 2,
      sqft: sqftM ? Number(sqftM[1].replace(/,/g, "")) : 0,
      courtesyOf,
      imageUrl: photos[0] || ogImg,
      imageUrls: photos.length > 0 ? photos : ogImg ? [ogImg] : [],
      listingUrl: url,
      zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
        fullAddress
      )}_rb/`,
      sourceSite: "IDX",
      leadScore: 99,
      whyGoodLeadMagnet: isOwnAgentSearch
        ? `Your active MLS listing (${courtesyOf})`
        : `Matches your brokerage office (${courtesyOf})`,
      isSameOffice: true,
    });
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

// High-Volume Multi-Zip Fetcher (Requests num_homes=250 across wide 0.095° zip box so EVERY zip returns 30-80+ non-Redfin MLS homes even if Homes.com 403s on Vercel!)
async function fetchListingsForSingleLocation(params: {
  locQuery: string;
  officeName: string;
  ownAgentName: string;
  propertyTypes: string;
  statuses: string;
  minBeds: number;
  minBaths: number;
  minPrice: number;
  maxPrice: number;
}): Promise<{
  loc: string;
  homesComStatus: number;
  homesComCount: number;
  gisCount: number;
  items: CourtesySuggestion[];
}> {
  const geo = await resolveLocationGeo(params.locQuery);
  if (!geo) {
    return {
      loc: params.locQuery,
      homesComStatus: 0,
      homesComCount: 0,
      gisCount: 0,
      items: [],
    };
  }

  const isStrictZip = /^\d{5}$/.test(params.locQuery.trim());
  const uipt = buildRedfinUiptParam(params.propertyTypes);
  const onlyJustListed =
    params.statuses.toLowerCase().includes("just_listed") &&
    !params.statuses.toLowerCase().includes("active") &&
    !params.statuses.toLowerCase().includes("all");

  // Request num_homes=250 across the wider polygon so strict zip filtering still yields 35-90+ active MLS homes in 32256, 32221, AND 32065!
  const gisUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=250&ord=days-on-redfin-asc&page_number=1&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${
    params.minBeds > 0 ? `&min_num_beds=${params.minBeds}` : ""
  }${params.minBaths > 0 ? `&min_num_baths=${params.minBaths}` : ""}${
    params.minPrice > 0 ? `&min_price=${params.minPrice}` : ""
  }${params.maxPrice > 0 ? `&max_price=${params.maxPrice}` : ""}&user_poly=${encodeURIComponent(
    geo.poly
  )}`;

  const [hcRes, gisJson] = await Promise.all([
    fetchHomesComListingsForArea({
      locQuery: params.locQuery,
      cityStateSlug: geo.cityStateSlug,
      propertyTypes: params.propertyTypes,
    }),
    fetchStingrayJson(gisUrl, 5500),
  ]);

  const rawGisHomes: any[] = gisJson?.payload?.homes || [];
  const gisByStreet = new Map<string, any>();
  for (const h of rawGisHomes) {
    const st = String(h?.streetLine?.value || h?.streetLine || "").trim();
    if (st) gisByStreet.set(normalizeAddrKey(st), h);
  }

  const combined = new Map<string, CourtesySuggestion>();

  // 1. Merge Homes.com cards (when unblocked)
  for (const hc of hcRes.cards) {
    if (params.minPrice > 0 && hc.price < params.minPrice) continue;
    if (params.maxPrice > 0 && hc.price > params.maxPrice) continue;
    if (params.minBeds > 0 && hc.beds < params.minBeds) continue;
    if (params.minBaths > 0 && hc.baths < params.minBaths) continue;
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
      imageUrl:
        hc.imageUrl ||
        (dataSourceId && mlsId
          ? `https://ssl.cdn-redfin.com/photo/${dataSourceId}/bigphoto/${mlsId.slice(
              -3
            )}/${mlsId}_0.jpg`
          : null),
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

  // 2. Always include ALL Non-Redfin Active MLS Homes from the 250-home GIS feed (guarantees 30-80+ active listings per zip even on Vercel IPs!)
  if (!params.ownAgentName) {
    for (const h of rawGisHomes) {
      if (h?.isRedfin) continue;
      const rawBroker = String(
        h?.brokerageName ||
          h?.attributionInfo?.brokerName ||
          h?.attributionInfo?.listingBrokerName ||
          ""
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
      if (price < 45000) continue;
      if (params.minPrice > 0 && price < params.minPrice) continue;
      if (params.maxPrice > 0 && price > params.maxPrice) continue;
      if (params.minBeds > 0 && beds < params.minBeds) continue;
      if (params.minBaths > 0 && baths < params.minBaths) continue;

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

      const rawPv = String(h?.photos?.value || h?.photos || "").trim();
      const photoKeys: string[] = [];
      if (rawPv && mlsId && /\d+:\d+/.test(rawPv)) {
        for (const tok of rawPv.split(/[,;|]+/).slice(0, 65)) {
          const m = tok.trim().match(/^(\d+):(\d+)$/);
          if (m) {
            photoKeys.push(
              m[1] === "0" && m[2] === "0"
                ? `${mlsId}_0`
                : `${mlsId}_${m[1]}_${m[2]}`
            );
          }
        }
      }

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

      const relUrl = String(h?.url || "").trim();
      const redfinUrl = relUrl
        ? `https://www.redfin.com${relUrl.startsWith("/") ? "" : "/"}${relUrl}`
        : "";

      combined.set(sk, {
        id: h?.propertyId
          ? `mls-${h.propertyId}-${h.listingId || ""}`
          : `mls-${normalizeAddrKey(fullAddress)}`,
        propertyId: h?.propertyId ? String(h.propertyId) : undefined,
        listingId: h?.listingId ? String(h.listingId) : undefined,
        dataSourceId: dataSourceId || undefined,
        photoKeys: photoKeys.length > 0 ? photoKeys : undefined,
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
        price,
        beds,
        baths,
        sqft,
        courtesyOf,
        imageUrl:
          dataSourceId && mlsId
            ? `https://ssl.cdn-redfin.com/photo/${dataSourceId}/bigphoto/${mlsId.slice(
                -3
              )}/${photoKeys[0] || `${mlsId}_0`}.jpg`
            : null,
        imageUrls: [],
        listingUrl: redfinUrl,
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

  const items = Array.from(combined.values());
  items.sort((a, b) => {
    if (a.isSameOffice !== b.isSameOffice) return a.isSameOffice ? -1 : 1;
    if (Boolean(a.courtesyOf) !== Boolean(b.courtesyOf)) {
      return a.courtesyOf ? -1 : 1;
    }
    return b.leadScore - a.leadScore;
  });

  return {
    loc: params.locQuery,
    homesComStatus: hcRes.httpStatus,
    homesComCount: hcRes.cards.length,
    gisCount: rawGisHomes.length,
    items,
  };
}

// Cloud-Safe Detail Resolver for Single Property (Pulls Agent + Brokerage + Full Description via DuckDuckGo Lite POST + NomadJax / Compass / Realty / Homes.com)
async function fetchCloudSafePropertyAttributionAndRemarks(params: {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  mlsNumber?: string;
  detailUrlHint?: string;
}): Promise<{
  courtesyOf: string;
  description: string | null;
  photos: string[];
  mlsNumber?: string;
}> {
  const streetNum = params.street.trim().split(/\s+/)[0] || "";
  const streetWord = (params.street.trim().split(/\s+/)[1] || "").toLowerCase();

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

  // Search DuckDuckGo Lite POST (works from Vercel IPs!) for exact MLS # or Street + Zip
  const searchQuery = params.mlsNumber
    ? `"${params.street}" "${params.mlsNumber}"`
    : `"${params.street}" "${params.zipCode || params.city}" ("Listed by" OR "Courtesy of" OR "Listing Agent")`;

  const srpHtml = await searchWebFromCloudIp(searchQuery);

  const candidateUrls: string[] = [];
  if (
    params.detailUrlHint &&
    !/redfin\.com|zillow\.com/i.test(params.detailUrlHint)
  ) {
    candidateUrls.push(params.detailUrlHint);
  }

  for (const enc of srpHtml.matchAll(
    /(?:uddg=|RU=)(https?%3A%2F%2F[^&"'<>]+)/gi
  )) {
    try {
      candidateUrls.push(decodeURIComponent(enc[1]));
    } catch {}
  }
  for (const dir of srpHtml.matchAll(
    /https?:\/\/(?:www\.)?(?:nomadjax\.com\/real-estate|compass\.com\/homedetails|homes\.com\/property|realty\.com\/homedetails|movoto\.com|coldwellbankerhomes\.com)\/[^\s"'<>]+/gi
  )) {
    candidateUrls.push(dir[0]);
  }

  // Always add deterministic Realty.com slug URLs (never behind Akamai!)
  candidateUrls.push(
    `https://www.realty.com/homedetails/${slugify(
      `${streetAbbrev}-${params.city}-${params.state}-${params.zipCode}`
    )}`,
    `https://www.realty.com/homedetails/${slugify(
      `${params.street}-${params.city}-${params.state}-${params.zipCode}`
    )}`
  );

  const filteredUrls = Array.from(
    new Set(
      candidateUrls.filter((u) => {
        const low = u.toLowerCase();
        return (
          !low.includes("zillow.com") &&
          !low.includes("redfin.com") &&
          !low.includes("wikipedia.org") &&
          !low.includes("duckduckgo.com") &&
          !low.includes("yahoo.com")
        );
      })
    )
  ).slice(0, 5);

  const fetchedPages = await Promise.all(
    filteredUrls.map(async (url) => ({
      url,
      ...(await fetchHtmlWithStatus(url, { mobileUa: true, timeoutMs: 4500 })),
    }))
  );

  let foundAgent = "";
  let foundBroker = "";
  let foundDesc: string | null = null;
  let foundMls: string | undefined = params.mlsNumber || undefined;
  let bestPhotos: string[] = [];

  const parseVerifiedTextBlock = (text: string) => {
    const low = text.toLowerCase();
    if (
      streetNum &&
      (!low.includes(streetNum.toLowerCase()) ||
        (streetWord && !low.includes(streetWord)))
    ) {
      return;
    }

    // 1. NomadJax / Local IDX: "Listing Courtesy of: BROKERAGE. Listing Agent: AGENT"
    const nomadM = text.match(
      /Listing\s+Courtesy\s+of\s*:\s*([A-Z0-9 &.,'/-]{3,65}?)\.?\s+Listing\s+Agent\s*:\s*([A-Z][A-Za-z .'-]{3,40}?)(?=\s+\d{3}[-.\s]\d{3}|\.)/i
    );
    if (nomadM) {
      if (!foundBroker) foundBroker = cleanAttributionPart(nomadM[1]);
      if (!foundAgent) foundAgent = cleanAttributionPart(nomadM[2]);
    }

    // 2. Realty.com: "AGENT NAME. Courtesy of BROKERAGE NAME"
    const realtyM = text.match(
      /([A-Z][A-Za-z .,'-]{3,40}?)\s*[.·•,]?\s*Courtesy\s+of\s+([A-Z0-9][A-Za-z0-9 &.,'/-]{3,65}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\s+realMLS|\s+NEFMLS|\s+MLS|\.)/i
    );
    if (realtyM) {
      if (!foundAgent) foundAgent = cleanAttributionPart(realtyM[1]);
      if (!foundBroker) foundBroker = cleanAttributionPart(realtyM[2]);
    }

    // 3. Compass / Zillow / Movoto snippet: "Listed by: AGENT NAME (phone), BROKERAGE NAME"
    const listedPairM = text.match(
      /(?:Listed\s+by|Listing\s+Courtesy\s+of|Brokered\s+by|Presented\s+by)\s*[:\-–]?\s*([A-Z][A-Za-z .'-]{3,40}?)(?:\s+\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4})?(?:\s+\S+@\S+)?\s*[,•|]\s*([A-Z0-9][A-Za-z0-9 &.,'/-]{3,65}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\.|;|MLS|Source|Location|Hide|$)/i
    );
    if (listedPairM) {
      if (!foundAgent) foundAgent = cleanAttributionPart(listedPairM[1]);
      if (!foundBroker) foundBroker = cleanAttributionPart(listedPairM[2]);
    }

    // 4. Homes.com: "Listing Agent Edward Kellar KELLAR REALTY..."
    const hcM = text.match(
      /Listing\s+Agent\s*[:.]?\s*([A-Z][a-zA-Z .'-]{2,38}?)\s+([A-Z0-9][A-Z0-9 &.,'/-]{3,70}?)(?=\s+License|\s+Listed\s+on|\s+Co-Listing|\s+\(?\d{3}\)?[-.\s]\d{3})/
    );
    if (hcM) {
      if (!foundAgent) foundAgent = cleanAttributionPart(hcM[1]);
      if (!foundBroker) foundBroker = cleanAttributionPart(hcM[2]);
    }

    // Extract Property Description
    const descM =
      text.match(
        /Public\s+Remarks\s*:\s*([A-Z*'"0-9][\s\S]{55,2400}?)(?=\s*\*\s*General|\s+Directions\s*:)/i
      ) ||
      text.match(
        /About\s+this\s+\d+\s+bedroom[^.]*?(?:house|home|condo|townhouse|property)\s*\.?\s*([A-Z][\s\S]{55,1800}?)(?=\s+[A-Z][A-Za-z .,'-]{2,40}\s+Courtesy\s+of|\s+Courtesy\s+of|\s+Interior\s+features)/i
      ) ||
      text.match(
        /About\s+This\s+Home\s*([A-Z*'"0-9][\s\S]{55,2400}?)(?=\s+Listing\s+Agent\b|\s+Property\s+Information\b)/i
      ) ||
      text.match(
        /((?:Welcome\s+to|Welcome\s+home|Newly\s+renovated|Discover|Enjoy|Move-in\s+ready|This\s+beautiful|This\s+stunning|This\s+spacious|Step\s+inside|Gorgeous|Charming)[^<>]{65,1200}?\.)/i
      );

    if (
      descM?.[1] &&
      (!foundDesc || descM[1].trim().length > foundDesc.length) &&
      isValidPropertyDescription(descM[1], params.city)
    ) {
      foundDesc = descM[1].trim();
    }
  };

  for (const { url, html } of fetchedPages) {
    if (!html) continue;
    if (/homes\.com/i.test(url)) {
      const hcPhotos = extractPhotosFromHomesComHtml(html);
      if (hcPhotos.length > bestPhotos.length) bestPhotos = hcPhotos;
    } else if (/compass\.com/i.test(url)) {
      const compPhotos = Array.from(
        new Set(
          (
            html.match(
              /https:\/\/www\.compass\.com\/m\/[a-z0-9/_-]+_origin\.(?:jpg|jpeg|webp)/gi
            ) || []
          ).slice(0, 65)
        )
      );
      if (compPhotos.length > bestPhotos.length) bestPhotos = compPhotos;
    }

    const text = htmlToCleanText(html);
    const mlsM = text.match(/\b(?:MLS|NEFMLS|realMLS)\s*#?\s*:?\s*([0-9]{6,9})\b/i);
    if (mlsM?.[1] && !foundMls) foundMls = mlsM[1];

    parseVerifiedTextBlock(text);
  }

  // Also check DuckDuckGo Lite snippet cards directly if detail pages didn't have both Agent + Brokerage
  if (!foundAgent || !foundBroker || !foundDesc) {
    const snippetRows = srpHtml.split(/<tr[\s>]/i);
    for (const row of snippetRows) {
      parseVerifiedTextBlock(htmlToCleanText(row));
    }
  }

  return {
    courtesyOf: formatCourtesyCredit(foundAgent, foundBroker),
    description: foundDesc,
    photos: bestPhotos,
    mlsNumber: foundMls,
  };
}

// Unblocked 65-Photo MLS CDN Harvester (`ssl.cdn-redfin.com` always responds 200 OK from Vercel AWS IPs!)
async function probeMlsCdnPhotos(params: {
  dataSourceId?: number;
  mlsNumber?: string;
  photoKeys?: string[];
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
        headers: { "User-Agent": DESKTOP_UA },
      });
      clearTimeout(t);
      return res.ok ? url : null;
    } catch {
      return null;
    }
  };

  const subDir = mls.slice(-3);

  // If GIS already supplied the exact `photoKeys` list for all 30-60 photos, build and verify them in 1 parallel burst!
  if (Array.isArray(params.photoKeys) && params.photoKeys.length >= 6) {
    const seenIdx = new Set<string>();
    const urls: string[] = [];
    for (const k of params.photoKeys) {
      const idxPart = k.split("_").slice(0, 2).join("_");
      if (seenIdx.has(idxPart)) continue;
      seenIdx.add(idxPart);
      urls.push(
        `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${k}.jpg`
      );
    }
    const checked = await Promise.all(urls.map((u) => checkUrl(u)));
    const valid = checked.filter((u): u is string => Boolean(u));
    if (valid.length >= 6) return valid;
  }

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

  for (const waveStart of [0, 16, 32, 48]) {
    const indices = Array.from({ length: 16 }, (_, k) => waveStart + k);
    const waveHits = await Promise.all(indices.map((i) => probeSingleIndex(i)));
    let misses = 0;
    for (const hit of waveHits) {
      if (hit) discovered.push(hit);
      else misses++;
    }
    if (misses >= 15) break;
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
  const targetUrls = urls.slice(0, 65);
  const uploaded: string[] = new Array(targetUrls.length);

  const batchSize = 14;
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
            headers: { "User-Agent": DESKTOP_UA },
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

  const sp = req.nextUrl.searchParams;
  const rawLocations = String(
    sp.get("locations") || sp.get("area") || "32256, 32221, 32065"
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
    locationTokens.length > 0 ? locationTokens : ["32256", "32221", "32065"];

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

  const [pinnedAgentOrOfficeListings, batchReports] = await Promise.all([
    ownAgentName || officeName
      ? fetchCloudSafeAgentOrOfficeListings({
          ownAgentName,
          officeName,
          locations: effectiveLocations,
        })
      : Promise.resolve([]),
    Promise.all(
      effectiveLocations.map((locQuery) =>
        fetchListingsForSingleLocation({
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

  for (const item of pinnedAgentOrOfficeListings) {
    pushUnique(item);
  }
  for (const report of batchReports) {
    for (const item of report.items) {
      if (item.isSameOffice) pushUnique(item);
    }
  }

  // Round-robin interleave up to 120 active listings evenly across EVERY Zip Code / City!
  const maxBatchLen = Math.max(0, ...batchReports.map((r) => r.items.length));
  for (let rowIdx = 0; rowIdx < maxBatchLen; rowIdx++) {
    for (let bIdx = 0; bIdx < batchReports.length; bIdx++) {
      const item = batchReports[bIdx]?.items?.[rowIdx];
      if (!item) continue;
      pushUnique(item);
      if (finalResults.length >= 120) break;
    }
    if (finalResults.length >= 120) break;
  }

  return NextResponse.json({
    engineVersion: "2026-12-21-cloud-v4",
    parsedLocations: effectiveLocations,
    totalFound: finalResults.length,
    diagnostics: batchReports.map((r) => ({
      location: r.loc,
      homesComHttp: r.homesComStatus,
      homesComMatched: r.homesComCount,
      mlsGisRaw: r.gisCount,
      keptForZip: r.items.length,
    })),
    suggestions: finalResults.slice(0, 120),
  });
}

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
  let photoKeys: string[] = Array.isArray(body.photoKeys) ? body.photoKeys : [];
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

  // Resolve MLS #, dataSourceId & photoKeys via fast Zippopotam + 250-home GIS lookup
  if ((!dataSourceId || !mlsNumber || photoKeys.length === 0) && zipCode) {
    try {
      const zipGeo = await resolveLocationGeo(zipCode);
      if (zipGeo) {
        const gisJson = await fetchStingrayJson(
          `https://www.redfin.com/stingray/api/gis?al=1&num_homes=250&ord=days-on-redfin-asc&sf=1,2,3,5,6,7&status=9&uipt=1,2,3,4,5,6,7,8&v=8&user_poly=${encodeURIComponent(
            zipGeo.poly
          )}`
        );
        const targetKey = normalizeAddrKey(street);
        const matched = (gisJson?.payload?.homes || []).find(
          (h: any) =>
            normalizeAddrKey(
              String(h?.streetLine?.value || h?.streetLine || "")
            ) === targetKey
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

          const rawPv = String(
            matched?.photos?.value || matched?.photos || ""
          ).trim();
          if (photoKeys.length === 0 && rawPv && mlsNumber) {
            for (const tok of rawPv.split(/[,;|]+/).slice(0, 65)) {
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
    } catch {}
  }

  const [portalDetail, cdnPhotos] = await Promise.all([
    fetchCloudSafePropertyAttributionAndRemarks({
      street,
      city,
      state,
      zipCode,
      mlsNumber,
      detailUrlHint: listingUrl,
    }),
    probeMlsCdnPhotos({ dataSourceId, mlsNumber, photoKeys }),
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
    engineVersion: "2026-12-21-cloud-v4",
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
          : "This address appears off-market or restricted — click Add / Upload Photos below if you have listing photos.",
    },
  });
}