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

const BLOCKED_NON_IDX_DOMAINS =
  /\b(duckduckgo\.com|yahoo\.com|bing\.com|google\.com|facebook\.com|instagram\.com|linkedin\.com|tiktok\.com|youtube\.com|twitter\.com|x\.com|yelp\.com|bbb\.org|wikipedia\.org|voyagejacksonville\.com|mapquest\.com|whitepages\.com|spokeo\.com)\b/i;

// Blocks unbuilt builder floorplans & community model placeholders (e.g. "PARKVIEW Plan", "HYDE Plan", "CRESTWOOD II Plan", "Lot 14 Plan", "/plan/")
function isBuilderFloorplanListing(params: {
  street: string;
  relUrl?: string;
  mlsId?: string;
  rawHome?: any;
}): boolean {
  const s = String(params.street || "").trim();
  if (!s) return true;

  // Reject anything ending in "Plan", "Plans", "Model", "Collection", or "Series", or starting with "Plan " / "The ... Plan"
  if (
    /\b(?:plan|plans|floorplan|floor\s+plan|elevation)\s*$/i.test(s) ||
    /^plan\b/i.test(s) ||
    /\b[A-Z0-9]+\s+(?:I|II|III|IV|V)?\s*Plan\b/i.test(s) ||
    /\bModel\s+Home\b/i.test(s) ||
    /\bTo\s+Be\s+Built\b/i.test(s)
  ) {
    return true;
  }

  // Real courtesy-ready residential addresses must start with a numeric street/house number (rejects "PINEHURST", "GULFPORT", "TBD", "Lot 4")
  if (!/^\d+\s+[A-Za-z0-9]/.test(s)) {
    return true;
  }

  const url = String(params.relUrl || "").toLowerCase();
  if (
    url.includes("/plan/") ||
    url.includes("/community/") ||
    url.includes("floorplan")
  ) {
    return true;
  }

  // Redfin builder-community virtual plan records have isBuilder / floorplan flags or synthetic non-MLS IDs starting with "PLAN"
  const h = params.rawHome;
  if (h) {
    if (Boolean(h?.isFloorplan || h?.isBuilderPlan || h?.communityId)) {
      // Only block communityId if there is NO real MLS number attached
      const mls = String(params.mlsId || "").trim();
      if (!mls || /^plan/i.test(mls)) return true;
    }
  }

  if (params.mlsId && /^plan/i.test(params.mlsId.trim())) {
    return true;
  }

  return false;
}

function normalizeBrokerKey(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/re\s*\/\s*max/g, "remax")
    .replace(/century\s*21/g, "c21")
    .replace(/coldwell\s*banker/g, "coldwellbanker")
    .replace(/keller\s*williams/g, "kellerwilliams")
    .replace(/berkshire\s*hathaway/g, "berkshirehathaway")
    .replace(
      /\b(llc|inc|corp|corporation|company|co|pa|plc|pllc|ltd|pv|realty|real\s+estate|brokerage|properties|group|associates|services|mortgage|mtg)\b/g,
      ""
    )
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

// Universal Settings Brokerage Matcher:
// Works for ANY brokerage saved in Settings (Watson, RE/MAX Specialists, REMAX Specialists, Keller Williams, eXp, Coldwell Banker Vanguard, Florida Homes Realty, Compass, etc.)
function isBrokerageMatch(courtesyText: string, targetOffice: string): boolean {
  if (!courtesyText || !targetOffice) return false;
  const rawA = String(courtesyText)
    .toLowerCase()
    .replace(/re\s*\/\s*max/g, "remax")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const rawB = String(targetOffice)
    .toLowerCase()
    .replace(/re\s*\/\s*max/g, "remax")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!rawA || !rawB) return false;
  if (rawA.includes(rawB) || (rawB.length >= 6 && rawB.includes(rawA))) {
    return true;
  }

  const keyA = normalizeBrokerKey(courtesyText);
  const keyB = normalizeBrokerKey(targetOffice);
  if (!keyA || !keyB || keyB.length < 3) return false;
  return keyA.includes(keyB) || (keyA.length >= 4 && keyB.includes(keyA));
}

function buildBrokerageSearchVariants(officeName: string): string[] {
  const clean = String(officeName || "").trim();
  if (!clean) return [];
  const variants = new Set<string>([clean]);

  if (/\bremax\b/i.test(clean)) {
    variants.add(clean.replace(/\bremax\b/gi, "RE/MAX"));
  }
  if (/re\/max/i.test(clean)) {
    variants.add(clean.replace(/re\/max/gi, "REMAX"));
  }
  const noEntity = clean
    .replace(/,?\s*\b(LLC|Inc\.?|Corp\.?|Corporation|PA|PLLC)\b/gi, "")
    .trim();
  if (noEntity.length >= 4) variants.add(noEntity);

  return Array.from(variants).slice(0, 3);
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
        const spaceZips = curr.split(/\s+/).filter((t) => /^\d{5}$/.test(t));
        if (spaceZips.length > 1) {
          tokens.push(...spaceZips);
        } else {
          tokens.push(curr);
        }
      }
    }
  }

  return Array.from(new Set(tokens)).slice(0, 20);
}

function toTitleCaseName(str: string): string {
  if (str === str.toUpperCase() && str.length > 3) {
    return str
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(
        /\b(Llc|Inc|Pa|Plc|Re\/max|Remax|Exp|Jpar|Kw|Mtg|Pv|Bhhs|Re)\b/gi,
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
    .replace(
      /\b(?:Selling\s+Office|Key\s+Facts|Source|Data\s+Source|Information\s+is\s+deemed)\b.*$/i,
      ""
    )
    .replace(/\s+/g, " ")
    .replace(/^[,.\-:|•·\s]+|[,.\-:|•·\s]+$/g, "")
    .trim();

  if (
    !str ||
    str.length < 2 ||
    str.length > 85 ||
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
    .replace(/^0+\s+/, "")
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

function unwrapVal(field: any): string {
  if (field === null || field === undefined) return "";
  if (typeof field === "object") {
    return String(field.value ?? field.text ?? "").trim();
  }
  return String(field).trim();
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
  opts?: {
    timeoutMs?: number;
    mobileUa?: boolean;
    method?: "GET" | "POST";
    formBody?: Record<string, string>;
  }
): Promise<{ ok: boolean; status: number; html: string }> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), opts?.timeoutMs ?? 4500);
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
  timeoutMs = 5500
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

async function fetchStingrayCsv(
  url: string,
  timeoutMs = 5500
): Promise<string> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": MOBILE_SAFARI_UA,
        Accept: "text/csv,text/plain,*/*",
        Referer: "https://www.redfin.com/",
      },
      cache: "no-store",
    });
    clearTimeout(timer);
    return res.ok ? await res.text() : "";
  } catch {
    return "";
  }
}

function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const cols: string[] = [];
    let curr = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          curr += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cols.push(curr.trim());
        curr = "";
      } else {
        curr += ch;
      }
    }
    cols.push(curr.trim());
    return cols;
  };

  const headers = splitLine(lines[0]).map((h) => h.toUpperCase());
  const out: Array<Record<string, string>> = [];

  for (let r = 1; r < lines.length; r++) {
    if (/^In accordance with local MLS/i.test(lines[r])) continue;
    const vals = splitLine(lines[r]);
    if (vals.length < 5) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? "";
    });
    out.push(obj);
  }
  return out;
}

function buildRedfinUiptParam(propertyTypesRaw: string): string {
  const low = propertyTypesRaw.toLowerCase();
  if (!low || low.includes("all")) return "1,2,3,4,7,8";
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
  return codes.size > 0 ? Array.from(codes).join(",") : "1,2,3,4,7,8";
}

async function resolveRedfinRegionAndPoly(locQuery: string): Promise<{
  regionId?: string;
  regionType?: string;
  poly?: string;
  cityName: string;
  cityStateSlug: string;
  stateCode: string;
  zipCode: string;
} | null> {
  const clean = locQuery.trim();
  const isZip = /^\d{5}$/.test(clean);

  const [autoJson, zippoJson] = await Promise.all([
    fetchStingrayJson(
      `https://www.redfin.com/stingray/do/location-autocomplete?location=${encodeURIComponent(
        clean
      )}&start=0&count=10&v=2`,
      3500
    ),
    isZip
      ? fetch(`https://api.zippopotam.us/us/${clean}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  let cityName =
    zippoJson?.places?.[0]?.["place name"] ||
    (!isZip ? clean.split(",")[0]?.trim() : "") ||
    "";
  let stateCode = String(
    zippoJson?.places?.[0]?.["state abbreviation"] ||
      (!isZip ? clean.split(",")[1]?.trim() : "") ||
      "FL"
  )
    .slice(0, 2)
    .toUpperCase();

  const allRows: any[] = [
    ...(autoJson?.payload?.exactMatch ? [autoJson.payload.exactMatch] : []),
    ...((autoJson?.payload?.sections || []).flatMap((s: any) => s?.rows || [])),
  ];

  // For 5-digit ZIP codes, strictly prefer postal-code region `type === "2"` AND exact name match so Redfin never substitutes a tiny sub-neighborhood!
  const matchedRow = isZip
    ? allRows.find(
        (r) => String(r?.type) === "2" && String(r?.name || "").trim() === clean
      ) || allRows.find((r) => String(r?.type) === "2")
    : allRows.find(
        (r) =>
          String(r?.type) === "6" ||
          (cityName &&
            String(r?.name || "")
              .toLowerCase()
              .includes(cityName.toLowerCase()))
      );

  let regionId: string | undefined;
  let regionType: string | undefined;

  if (matchedRow?.id) {
    const rawId = String(matchedRow.id);
    if (rawId.includes("_")) {
      const [tPart, idPart] = rawId.split("_");
      regionType = String(matchedRow.type || tPart);
      regionId = idPart;
    } else {
      regionId = rawId;
      regionType = String(matchedRow.type || (isZip ? "2" : "6"));
    }
    if (matchedRow.subName) {
      const subParts = String(matchedRow.subName)
        .split(",")
        .map((s) => s.trim());
      if (!cityName && subParts[0]) cityName = subParts[0];
      if (subParts[1]) stateCode = subParts[1].slice(0, 2).toUpperCase();
    }
  }

  let poly: string | undefined;
  if (zippoJson?.places?.[0]) {
    const lat = Number(zippoJson.places[0].latitude);
    const lng = Number(zippoJson.places[0].longitude);
    // Generous 0.115 deg (~8 mi) box around ZIP centroid so large suburban/riverfront zips like 32223, 32256, 32065, 32221 capture every corner
    const span = 0.115;
    const south = lat - span;
    const north = lat + span;
    const west = lng - span * 1.2;
    const east = lng + span * 1.2;
    poly = `${west.toFixed(5)} ${north.toFixed(5)},${east.toFixed(
      5
    )} ${north.toFixed(5)},${east.toFixed(5)} ${south.toFixed(
      5
    )},${west.toFixed(5)} ${south.toFixed(5)},${west.toFixed(
      5
    )} ${north.toFixed(5)}`;
  } else if (!isZip && !regionId) {
    try {
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&countrycodes=us&q=${encodeURIComponent(
          clean
        )}`,
        { headers: { "User-Agent": "OperReach-CRM/1.0" } }
      );
      if (nomRes.ok) {
        const nom = await nomRes.json();
        if (nom?.[0]?.lat && nom?.[0]?.lon) {
          const lat = Number(nom[0].lat);
          const lng = Number(nom[0].lon);
          const span = 0.13;
          poly = `${(lng - span).toFixed(5)} ${(lat + span).toFixed(5)},${(
            lng + span
          ).toFixed(5)} ${(lat + span).toFixed(5)},${(lng + span).toFixed(
            5
          )} ${(lat - span).toFixed(5)},${(lng - span).toFixed(5)} ${(
            lat - span
          ).toFixed(5)},${(lng - span).toFixed(5)} ${(lat + span).toFixed(5)}`;
          if (!cityName) {
            cityName = nom[0]?.address?.city || nom[0]?.address?.town || clean;
          }
        }
      }
    } catch {}
  }

  if (!regionId && !poly) return null;

  const cityStateSlug = `${cityName || "homes"}-${stateCode}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return {
    regionId,
    regionType,
    poly,
    cityName: cityName || clean,
    cityStateSlug,
    stateCode,
    zipCode: isZip ? clean : "",
  };
}

// Cloud-safe search using Bing RSS XML (`format=rss`) + DuckDuckGo Lite + Yahoo Mobile
async function searchWebFromCloudIp(query: string): Promise<string> {
  const [bingRss, ddgLite, yahooRes] = await Promise.all([
    fetchHtmlWithStatus(
      `https://www.bing.com/search?q=${encodeURIComponent(
        query
      )}&format=rss&count=20`,
      { mobileUa: false, timeoutMs: 4500 }
    ),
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

  const rssNormalized = (bingRss.html || "")
    .replace(/<item>/gi, '<tr class="result">')
    .replace(/<\/item>/gi, "</tr>")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");

  return `${rssNormalized}\n${ddgLite.html}\n${yahooRes.html}`;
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

// Direct Real Geeks MLS-Number IDX Lookup
async function fetchDirectRealMlsIdxByMlsNumber(
  mlsNumber: string,
  streetHint = ""
): Promise<{
  courtesyOf: string;
  description: string | null;
  photoCount?: number;
}> {
  const mls = String(mlsNumber || "").trim();
  if (!/^\d{5,9}$/.test(mls)) {
    return { courtesyOf: "", description: null };
  }

  const urls = [
    `https://www.jacksonvillenewlistings.com/property/${mls}/`,
    `https://www.militaryrealtyflorida.com/property/${mls}/`,
    `https://www.floridarealestatecentral.com/property-search/detail/117/${mls}/`,
  ];

  const pages = await Promise.all(
    urls.map((u) => fetchHtmlWithStatus(u, { timeoutMs: 3600 }))
  );

  let courtesyOf = "";
  let description: string | null = null;
  let photoCount: number | undefined;

  for (const { html } of pages) {
    if (!html) continue;
    const text = htmlToCleanText(html);

    const houseNum = streetHint.trim().split(/\s+/)[0];
    if (
      houseNum &&
      /^\d+$/.test(houseNum) &&
      houseNum !== "0" &&
      !text.includes(houseNum)
    ) {
      continue;
    }

    if (!photoCount) {
      const cntM =
        text.match(/\b1\s+of\s+(\d{1,3})\b/i) ||
        text.match(/\bShow\s+All\s+(\d{1,3})\s+Photos\b/i) ||
        text.match(/\bShowing\s+1\s+of\s+(\d{1,3})\b/i);
      if (cntM?.[1]) photoCount = Number(cntM[1]);
    }

    if (!courtesyOf) {
      const rgCourtesyM = text.match(
        /Listing\s+courtesy\s+of\s+([A-Za-z0-9 &.,'/-]{3,75}?)(?=\.\s+Selling\s+Office|\.\s+Key\s+Facts|\.\s+Add\s+to\s+Favorites|\.\s+Request\s+Info|\.)/i
      );
      if (rgCourtesyM?.[1]) {
        courtesyOf = cleanAttributionPart(rgCourtesyM[1]);
      }
    }

    if (!courtesyOf) {
      const pairM = text.match(
        /(?:Listed\s+by|Listing\s+Courtesy\s+of|Courtesy\s+of)\s*[:\-]?\s*([A-Za-z0-9 &.,'/-]{3,75}?)(?=\.|Key\s+Facts|Selling\s+Office|MLS#|$)/i
      );
      if (pairM?.[1]) {
        courtesyOf = cleanAttributionPart(pairM[1]);
      }
    }

    if (!description) {
      const descM =
        text.match(
          /Property\s+Description\.?\s+([A-Z*'"0-9][\s\S]{45,2400}?)(?=\s+Additional\s+Information\b|\s+\(904\)\s*\d{3}-\d{4}|\s+text\s*\/\s*call\s+904|\s+Property\s+Details\b|\s+Read\s+More\b)/i
        ) ||
        text.match(
          /Status\s+ACTIVE\.?[\s\S]{0,180}?Property\s+Description\.?\s+([A-Z*'"0-9][\s\S]{45,2000}?)(?=\s+Year\s+Built\s+\d{4}|\s+Additional\s+Information)/i
        );

      if (descM?.[1]) {
        const cleanedDesc = descM[1]
          .replace(/\s*\(904\)\s*\d{3}-\d{4}.*$/i, "")
          .replace(/\s*Call\s+Now\..*$/i, "")
          .trim();
        if (cleanedDesc.length >= 40) {
          description = cleanedDesc;
        }
      }
    }

    if (courtesyOf && description && photoCount) break;
  }

  return { courtesyOf, description, photoCount };
}

// Nationwide Cloud-Safe Web & IDX Resolver for Single Property Detail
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
    /https?:\/\/(?:www\.)?[a-z0-9.-]+\.[a-z]{2,}\/[^\s"'<>]+/gi
  )) {
    candidateUrls.push(dir[0]);
  }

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
          !BLOCKED_NON_IDX_DOMAINS.test(low)
        );
      })
    )
  ).slice(0, 6);

  const fetchedPages = await Promise.all(
    filteredUrls.map(async (url) => ({
      url,
      ...(await fetchHtmlWithStatus(url, { mobileUa: true, timeoutMs: 4200 })),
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
      streetNum !== "0" &&
      (!low.includes(streetNum.toLowerCase()) ||
        (streetWord && !low.includes(streetWord)))
    ) {
      return;
    }

    const nomadM = text.match(
      /Listing\s+Courtesy\s+of\s*:\s*([A-Z0-9 &.,'/-]{3,65}?)\.?\s+Listing\s+Agent\s*:\s*([A-Z][A-Za-z .'-]{3,40}?)(?=\s+\d{3}[-.\s]\d{3}|\.)/i
    );
    if (nomadM) {
      if (!foundBroker) foundBroker = cleanAttributionPart(nomadM[1]);
      if (!foundAgent) foundAgent = cleanAttributionPart(nomadM[2]);
    }

    const officeAgentM = text.match(
      /Listing\s+office\s*:\s*([A-Za-z0-9 &.,'/-]{3,65}?)\.?\s+Listing\s+agent\s*:\s*([A-Za-z .'-]{3,42}?)(?=\.|\s+Agent\s+license|\s+MLS|$)/i
    );
    if (officeAgentM) {
      if (!foundBroker) foundBroker = cleanAttributionPart(officeAgentM[1]);
      if (!foundAgent) foundAgent = cleanAttributionPart(officeAgentM[2]);
    }

    const realtyM = text.match(
      /([A-Z][A-Za-z .,'-]{3,40}?)\s*[.·•,]?\s*Courtesy\s+of\s+([A-Z0-9][A-Za-z0-9 &.,'/-]{3,65}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\s+realMLS|\s+NEFMLS|\s+MLS|\.)/i
    );
    if (realtyM) {
      if (!foundAgent) foundAgent = cleanAttributionPart(realtyM[1]);
      if (!foundBroker) foundBroker = cleanAttributionPart(realtyM[2]);
    }

    const listedPairM = text.match(
      /(?:Listed\s+by|Listing\s+Courtesy\s+of|Brokered\s+by|Presented\s+by)\s*[:\-–]?\s*([A-Z][A-Za-z .'-]{3,40}?)(?:,?\s+\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4})?(?:\s+\S+@\S+)?\s*[,•|]\s*([A-Z0-9][A-Za-z0-9 &.,'/-]{3,65}?)(?=\s*,?\s*\(?\d{3}\)?[-.\s]\d{3}|\.|;|MLS|Source|Location|Hide|$)/i
    );
    if (listedPairM) {
      if (!foundAgent) foundAgent = cleanAttributionPart(listedPairM[1]);
      if (!foundBroker) foundBroker = cleanAttributionPart(listedPairM[2]);
    }

    const hcM = text.match(
      /Listing\s+Agent\s*[:.]?\s*([A-Z][a-zA-Z .'-]{2,38}?)\s+([A-Z0-9][A-Z0-9 &.,'/-]{3,70}?)(?=\s+License|\s+Listed\s+on|\s+Co-Listing|\s+\(?\d{3}\)?[-.\s]\d{3})/
    );
    if (hcM) {
      if (!foundAgent) foundAgent = cleanAttributionPart(hcM[1]);
      if (!foundBroker) foundBroker = cleanAttributionPart(hcM[2]);
    }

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
        /((?:Welcome\s+to|Welcome\s+home|Newly\s+renovated|Turnkey\s+opportunity|Discover|Enjoy|Move-in\s+ready|This\s+beautiful|This\s+stunning|This\s+spacious|Step\s+inside|Gorgeous|Charming)[^<>]{65,1200}?\.)/i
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
    const mlsM = text.match(
      /\b(?:MLS|MLS\s+listing|NEFMLS|realMLS)\s*#?\s*:?\s*([0-9]{6,9})\b/i
    );
    if (mlsM?.[1] && !foundMls) foundMls = mlsM[1];

    parseVerifiedTextBlock(text);
  }

  if (!foundAgent || !foundBroker || !foundDesc) {
    const snippetRows = srpHtml.split(/<tr[\s>]|<div[^>]+class="[^"]*result/i);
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

// Targeted Office Pinpoint Search (Works for ANY brokerage saved in Settings: Watson, RE/MAX Specialists, KW, Coldwell Banker, eXp, etc.)
async function fetchTargetedOfficeListings(params: {
  officeName: string;
  locations: string[];
}): Promise<CourtesySuggestion[]> {
  const targetOffice = params.officeName.trim();
  if (!targetOffice || params.locations.length === 0) return [];

  const officeVariants = buildBrokerageSearchVariants(targetOffice);
  const primaryOfficeVariant = officeVariants[0] || targetOffice;
  const officeOrClause =
    officeVariants.length > 1
      ? `(${officeVariants.map((v) => `"${v}"`).join(" OR ")})`
      : `"${primaryOfficeVariant}"`;

  const locClause = `(${params.locations
    .slice(0, 6)
    .map((l) => `"${l}"`)
    .join(" OR ")})`;

  const queries = [
    `${locClause} ${officeOrClause} ("Listing courtesy of" OR "Listed by" OR "Listing office")`,
    `site:jacksonvillenewlistings.com ${locClause} ${officeOrClause}`,
    `site:militaryrealtyflorida.com ${locClause} ${officeOrClause}`,
  ];

  const searchPages = await Promise.all(
    queries.map((q) => searchWebFromCloudIp(q))
  );
  const searchHtml = searchPages.join("\n");
  if (!searchHtml) return [];

  const discoveredMap = new Map<string, CourtesySuggestion>();
  const zipFilters = params.locations.filter((l) => /^\d{5}$/.test(l));

  const resultBlocks = searchHtml.split(
    /<tr[\s>]|<div[^>]+class="[^"]*(?:result|algo|ddg)[^"]*"[^>]*>/i
  );

  for (const rawBlock of resultBlocks) {
    const text = htmlToCleanText(rawBlock);
    if (!isBrokerageMatch(text, targetOffice)) continue;
    if (
      /\bRecently\s+Sold\b|\bSOLD\s+ON\b|\bOff\s+Market\b|\bPer\s+Month\b/i.test(
        text
      )
    ) {
      continue;
    }

    const addrM = text.match(
      /\b(\d{1,6}\s+[A-Za-z0-9 .#'-]+?(?:\s+(?:Unit|Apt|#)\s*[A-Za-z0-9-]+)?),\s*([A-Za-z .'-]+?),\s*([A-Z]{2})\s+(\d{5})\b/
    );
    if (!addrM) continue;

    const street = toTitleCaseName(addrM[1].trim());
    const city = toTitleCaseName(addrM[2].trim());
    const state = addrM[3].toUpperCase();
    const zipCode = addrM[4];

    if (isBuilderFloorplanListing({ street })) continue;
    if (zipFilters.length > 0 && !zipFilters.includes(zipCode)) continue;

    const priceM = text.match(/\$\s*([0-9]{2,3}(?:,[0-9]{3})+)/);
    const price = priceM ? Number(priceM[1].replace(/,/g, "")) : 0;
    if (price < 35000) continue;

    const mlsM =
      rawBlock.match(/\/property\/(\d{6,9})\/?/i) ||
      text.match(/\b(?:MLS|NEFMLS|realMLS)\s*#?\s*:?\s*([0-9]{6,9})\b/i);
    const mlsNumber = mlsM?.[1] || undefined;

    const courtesyOf = cleanAttributionPart(primaryOfficeVariant);
    const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;
    const addrKey = normalizeAddrKey(`${street}${zipCode}`);

    if (!discoveredMap.has(addrKey)) {
      discoveredMap.set(addrKey, {
        id: `off-${addrKey}`,
        dataSourceId: mlsNumber ? 149 : undefined,
        address: fullAddress,
        street,
        city,
        state,
        zipCode,
        mlsNumber,
        listedDate: "Office Listing",
        price,
        beds: Number(text.match(/(\d+)\s*(?:Beds?|bd)\b/i)?.[1] || 3),
        baths: Number(
          text.match(/(\d+(?:\.\d+)?)\s*(?:Baths?|ba)\b/i)?.[1] || 2
        ),
        sqft: Number(
          (
            text.match(/([0-9,]{3,6})\s*(?:Sq\.?\s*Ft|sqft)/i)?.[1] || "0"
          ).replace(/,/g, "")
        ),
        courtesyOf,
        imageUrl: mlsNumber
          ? `https://ssl.cdn-redfin.com/photo/149/bigphoto/${mlsNumber.slice(
              -3
            )}/${mlsNumber}_0.jpg`
          : null,
        imageUrls: [],
        listingUrl: "",
        zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
          fullAddress
        )}_rb/`,
        sourceSite: "IDX",
        leadScore: 98,
        whyGoodLeadMagnet: `Matches your brokerage office (${courtesyOf})`,
        isSameOffice: true,
      });
    }
  }

  return Array.from(discoveredMap.values());
}

function scoreLeadPotential(params: {
  price: number;
  beds: number;
  isSameOffice: boolean;
  hasCourtesy: boolean;
}): { score: number; reason: string } {
  let score = 83;
  const reasons: string[] = [];

  if (params.isSameOffice) {
    score += 13;
    reasons.push("Matches your brokerage office");
  }
  if (params.hasCourtesy) score += 2;
  if (params.beds >= 3 && params.beds <= 4) {
    score += 3;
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

// Uncapped Single-Location Fetcher:
// Queries BOTH Official `region_id` (pages 1 & 2) AND Wide ZIP Polygon (`user_poly`) in parallel + `gis-csv`, AND strips out ALL Builder Floorplan listings!
async function fetchUncappedMlsForLocation(params: {
  locQuery: string;
  officeName: string;
  propertyTypes: string;
  statuses: string;
  minBeds: number;
  minBaths: number;
  minPrice: number;
  maxPrice: number;
}): Promise<{
  loc: string;
  regionId?: string;
  mlsGisRaw: number;
  csvRaw: number;
  keptForZip: number;
  items: CourtesySuggestion[];
}> {
  const resolved = await resolveRedfinRegionAndPoly(params.locQuery);
  if (!resolved) {
    return {
      loc: params.locQuery,
      mlsGisRaw: 0,
      csvRaw: 0,
      keptForZip: 0,
      items: [],
    };
  }

  const isStrictZip = /^\d{5}$/.test(params.locQuery.trim());
  const uipt = buildRedfinUiptParam(params.propertyTypes);
  const onlyJustListed =
    params.statuses.toLowerCase().includes("just_listed") &&
    !params.statuses.toLowerCase().includes("active") &&
    !params.statuses.toLowerCase().includes("all");

  const filterParams = `${
    params.minBeds > 0 ? `&min_num_beds=${params.minBeds}` : ""
  }${params.minBaths > 0 ? `&min_num_baths=${params.minBaths}` : ""}${
    params.minPrice > 0 ? `&min_price=${params.minPrice}` : ""
  }${params.maxPrice > 0 ? `&max_price=${params.maxPrice}` : ""}`;

  // Always fetch BOTH `region_id` AND `user_poly` in parallel (plus CSV for both!) so NO zip code ever gets artificially capped at 21-25 listings!
  const gisRequests: Array<Promise<any | null>> = [];
  const csvRequests: Array<Promise<string>> = [];

  // Polite staggered multi-band fetcher: runs max 3 requests per wave (220ms apart) with MOBILE_SAFARI_UA
  // so Redfin's burst WAF never 403s, while non-overlapping price tiers union 60-150+ homes per ZIP!
  const gisUrlsWave1: string[] = [];
  const gisUrlsWave2: string[] = [];
  const gisUrlsWave3: string[] = [];

  const baseClause = resolved.regionId
    ? `region_id=${encodeURIComponent(resolved.regionId)}&region_type=${encodeURIComponent(
        resolved.regionType || "2"
      )}`
    : `user_poly=${encodeURIComponent(resolved.poly || "")}`;

  // Wave 1: Primary full-zip newest + recommended + polygon fallback
  gisUrlsWave1.push(
    `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&${baseClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
    `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=redfin-recommended-asc&page_number=1&${baseClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`
  );
  if (resolved.poly && resolved.regionId) {
    gisUrlsWave1.push(
      `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&user_poly=${encodeURIComponent(
        resolved.poly
      )}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`
    );
  }

  // Wave 2 & Wave 3: 4 Geographic Sub-Quadrants (NW, NE, SW, SE) + Price-Asc / Price-Desc
  // Splitting the ZIP polygon into 4 quadrants forces Redfin to return ~20 homes PER quadrant (60-120+ total!)
  if (resolved.poly) {
    const pts = resolved.poly
      .split(",")
      .map((pair) => pair.trim().split(/\s+/).map(Number));
    if (pts.length >= 4) {
      const lngs = pts.map((p) => p[0]).filter(Number.isFinite);
      const lats = pts.map((p) => p[1]).filter(Number.isFinite);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const midLng = (minLng + maxLng) / 2;
      const midLat = (minLat + maxLat) / 2;
      const makeBox = (w: number, e: number, s: number, n: number) =>
        `${w.toFixed(5)} ${n.toFixed(5)},${e.toFixed(5)} ${n.toFixed(5)},${e.toFixed(5)} ${s.toFixed(5)},${w.toFixed(5)} ${s.toFixed(5)},${w.toFixed(5)} ${n.toFixed(5)}`;

      const nw = makeBox(minLng, midLng, midLat, maxLat);
      const ne = makeBox(midLng, maxLng, midLat, maxLat);
      const sw = makeBox(minLng, midLng, minLat, midLat);
      const se = makeBox(midLng, maxLng, minLat, midLat);

      gisUrlsWave2.push(
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&user_poly=${encodeURIComponent(nw)}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&user_poly=${encodeURIComponent(ne)}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=price-asc&page_number=1&${baseClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`
      );
      gisUrlsWave3.push(
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&user_poly=${encodeURIComponent(sw)}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&user_poly=${encodeURIComponent(se)}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=price-desc&page_number=1&${baseClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`
      );
    }
  } else {
    gisUrlsWave2.push(
      `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=price-asc&page_number=1&${baseClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
      `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=price-desc&page_number=1&${baseClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
      `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-desc&page_number=1&${baseClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`
    );
  }
  csvRequests.push(
    fetchStingrayCsv(
      `https://www.redfin.com/stingray/api/gis-csv?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&${baseClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
      5500
    )
  );

  const w1 = await Promise.all(gisUrlsWave1.map((u) => fetchStingrayJson(u, 5500)));
  await new Promise((r) => setTimeout(r, 450));
  const w2 = await Promise.all(gisUrlsWave2.map((u) => fetchStingrayJson(u, 5500)));
  let w3: any[] = [];
  if (gisUrlsWave3.length > 0) {
    await new Promise((r) => setTimeout(r, 450));
    w3 = await Promise.all(gisUrlsWave3.map((u) => fetchStingrayJson(u, 5500)));
  }
  const csvPayloads = await Promise.all(csvRequests);
  const gisPayloads = [...w1, ...w2, ...w3];
  const rawHomes: any[] = gisPayloads.flatMap(
    (g) => g?.payload?.homes || []
  );
  const csvRows = csvPayloads.flatMap((c) => parseCsvRows(c));
  const byAddr = new Map<string, CourtesySuggestion>();

  for (const h of rawHomes) {
    const street = unwrapVal(h?.streetLine);
    const city = unwrapVal(h?.city) || resolved.cityName;
    const state = (unwrapVal(h?.state) || resolved.stateCode).toUpperCase();
    const relUrl = unwrapVal(h?.url);
    const mlsId = unwrapVal(h?.mlsId);

    // STRICT BUILDER FLOORPLAN GUARD: Blocks "PARKVIEW Plan", "HYDE Plan", "GULFPORT Plan", "CRESTWOOD II Plan", etc.!
    if (
      isBuilderFloorplanListing({
        street,
        relUrl,
        mlsId,
        rawHome: h,
      })
    ) {
      continue;
    }

    const urlZipMatch = relUrl.match(/-(\d{5})\/(?:unit-[^/]+\/)?home\//i);
    const zipCode =
      unwrapVal(h?.zip) ||
      unwrapVal(h?.postalCode) ||
      urlZipMatch?.[1] ||
      resolved.zipCode;

    if (!street || !/^\d{5}$/.test(zipCode)) continue;
    if (isStrictZip && zipCode !== params.locQuery.trim()) continue;

    const addrKey = normalizeAddrKey(`${street}${zipCode}`);
    if (byAddr.has(addrKey)) continue;

    const price = Number(unwrapVal(h?.price) || 0);
    const beds = Number(unwrapVal(h?.beds) || 0);
    const baths = Number(unwrapVal(h?.baths) || 0);
    const sqft = Number(unwrapVal(h?.sqFt) || 0);

    if (price < 35000) continue;
    if (params.minPrice > 0 && price < params.minPrice) continue;
    if (params.maxPrice > 0 && price > params.maxPrice) continue;
    if (params.minBeds > 0 && beds < params.minBeds) continue;
    if (params.minBaths > 0 && baths < params.minBaths) continue;

    const rawDom = h?.dom?.value ?? h?.dom;
    const rawTimeMs = h?.timeOnRedfin?.value ?? h?.timeOnRedfin;
    let daysOnMarket = 0;
    if (Number.isFinite(Number(rawDom)) && rawDom !== null && rawDom !== "") {
      daysOnMarket = Math.max(0, Math.round(Number(rawDom)));
    } else if (Number.isFinite(Number(rawTimeMs)) && Number(rawTimeMs) > 0) {
      daysOnMarket = Math.max(0, Math.round(Number(rawTimeMs) / 86400000));
    }
    if (onlyJustListed && daysOnMarket > 14) continue;

    const listedDate =
      daysOnMarket === 0
        ? "Just Listed"
        : new Date(Date.now() - daysOnMarket * 86400000).toLocaleDateString(
            "en-US",
            { month: "short", day: "2-digit", year: "numeric" }
          );

    const dataSourceId = Number(unwrapVal(h?.dataSourceId) || 0);
    const isRedfinListing = Boolean(h?.isRedfin);

    const rawPv = unwrapVal(h?.photos);
    const photoKeys: string[] = [];
    if (rawPv && mlsId && /\d+:\d+/.test(rawPv)) {
      for (const tok of rawPv.split(/[,;|]+/).slice(0, 70)) {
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

    const rawBroker =
      unwrapVal(h?.brokerageName) ||
      unwrapVal(h?.attributionInfo?.brokerName) ||
      unwrapVal(h?.attributionInfo?.listingBrokerName) ||
      (isRedfinListing ? "Redfin Corporation" : "");

    const courtesyOf = formatCourtesyCredit(
      unwrapVal(h?.listingAgent?.name) ||
        unwrapVal(h?.attributionInfo?.listingAgentName),
      rawBroker
    );

    const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;
    const isSameOffice = Boolean(
      params.officeName && isBrokerageMatch(courtesyOf, params.officeName)
    );
    const scored = scoreLeadPotential({
      price,
      beds,
      isSameOffice,
      hasCourtesy: Boolean(courtesyOf),
    });

    const redfinUrl = relUrl
      ? `https://www.redfin.com${relUrl.startsWith("/") ? "" : "/"}${relUrl}`
      : "";

    byAddr.set(addrKey, {
      id: h?.propertyId
        ? `mls-${h.propertyId}-${h.listingId || ""}`
        : `mls-${normalizeAddrKey(fullAddress)}`,
      propertyId: h?.propertyId ? String(h.propertyId) : undefined,
      listingId: h?.listingId ? String(h.listingId) : undefined,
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
        Number(unwrapVal(h?.yearBuilt) || 0) > 1800
          ? Number(unwrapVal(h?.yearBuilt))
          : undefined,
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

  const inferredDsId =
    Array.from(byAddr.values()).find((x) => x.dataSourceId)?.dataSourceId ||
    149;

  for (const row of csvRows) {
    const street = (row["ADDRESS"] || "").trim();
    const city = (row["CITY"] || resolved.cityName).trim();
    const state = (
      row["STATE OR PROVINCE"] ||
      row["STATE"] ||
      resolved.stateCode
    )
      .trim()
      .toUpperCase();
    const zipCode = (row["ZIP OR POSTAL CODE"] || row["ZIP"] || "").trim();
    const mlsId = (row["MLS#"] || "").trim();
    const csvUrlCol =
      row[
        "URL (SEE HTTPS://WWW.REDFIN.COM/BUY-A-HOME/COMPARATIVE-MARKET-ANALYSIS FOR INFO ON PRICING)"
      ] ||
      row["URL"] ||
      "";

    // Block builder floorplan rows from CSV too!
    if (
      isBuilderFloorplanListing({
        street,
        relUrl: csvUrlCol,
        mlsId,
      }) ||
      /new\s+construction\s+plan/i.test(row["SALE TYPE"] || "")
    ) {
      continue;
    }

    if (!street || !/^\d{5}$/.test(zipCode)) continue;
    if (isStrictZip && zipCode !== params.locQuery.trim()) continue;

    const key = normalizeAddrKey(`${street}${zipCode}`);
    if (byAddr.has(key)) continue;

    const price = Number((row["PRICE"] || "0").replace(/[^0-9.]/g, ""));
    const beds = Number(row["BEDS"] || 0);
    const baths = Number(row["BATHS"] || 0);
    const sqft = Number(row["SQUARE FEET"] || 0);
    if (price < 35000) continue;
    if (params.minPrice > 0 && price < params.minPrice) continue;
    if (params.maxPrice > 0 && price > params.maxPrice) continue;
    if (params.minBeds > 0 && beds < params.minBeds) continue;
    if (params.minBaths > 0 && baths < params.minBaths) continue;

    const daysOnMarket = Math.max(0, Number(row["DAYS ON MARKET"] || 0) || 0);
    if (onlyJustListed && daysOnMarket > 14) continue;

    const listedDate =
      daysOnMarket === 0
        ? "Just Listed"
        : new Date(Date.now() - daysOnMarket * 86400000).toLocaleDateString(
            "en-US",
            { month: "short", day: "2-digit", year: "numeric" }
          );

    const propIdMatch = csvUrlCol.match(/\/home\/(\d+)/);
    const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;

    byAddr.set(key, {
      id: propIdMatch?.[1]
        ? `mls-${propIdMatch[1]}`
        : `mls-${normalizeAddrKey(fullAddress)}`,
      propertyId: propIdMatch?.[1],
      dataSourceId: mlsId ? inferredDsId : undefined,
      address: fullAddress,
      street,
      city,
      state,
      zipCode,
      latitude: Number(row["LATITUDE"] || 0) || undefined,
      longitude: Number(row["LONGITUDE"] || 0) || undefined,
      mlsNumber: mlsId || undefined,
      propertyType: row["PROPERTY TYPE"] || undefined,
      daysOnMarket,
      listedDate,
      yearBuilt: Number(row["YEAR BUILT"] || 0) || undefined,
      price,
      beds,
      baths,
      sqft,
      courtesyOf: "",
      imageUrl:
        inferredDsId && mlsId
          ? `https://ssl.cdn-redfin.com/photo/${inferredDsId}/bigphoto/${mlsId.slice(
              -3
            )}/${mlsId}_0.jpg`
          : null,
      imageUrls: [],
      listingUrl: csvUrlCol,
      zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
        fullAddress
      )}_rb/`,
      sourceSite: "MLS",
      leadScore: 87,
      whyGoodLeadMagnet: "Active MLS listing ideal for buyer lead ads",
      isSameOffice: false,
    });
  }

  const items = Array.from(byAddr.values());
  items.sort((a, b) => {
    if (a.isSameOffice !== b.isSameOffice) return a.isSameOffice ? -1 : 1;
    if (Boolean(a.isRedfinListing) !== Boolean(b.isRedfinListing)) {
      return a.isRedfinListing ? 1 : -1;
    }
    return (a.daysOnMarket ?? 999) - (b.daysOnMarket ?? 999);
  });

  return {
    loc: params.locQuery,
    regionId: resolved.regionId,
    mlsGisRaw: rawHomes.length,
    csvRaw: csvRows.length,
    keptForZip: items.length,
    items,
  };
}

// Full 70-Photo MLS CDN Harvester
async function probeMlsCdnPhotos(params: {
  dataSourceId?: number;
  mlsNumber?: string;
  photoKeys?: string[];
  expectedCount?: number;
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
  const maxIdx = Math.min(70, Math.max(64, params.expectedCount || 64));

  const probeSingleIndex = async (idx: number): Promise<string | null> => {
    const urls = suffixes.map(
      (sfx) =>
        `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_${idx}${sfx}.jpg`
    );
    const results = await Promise.all(urls.map((u) => checkUrl(u)));
    return results.find(Boolean) || null;
  };

  for (let waveStart = 0; waveStart < maxIdx; waveStart += 16) {
    const len = Math.min(16, maxIdx - waveStart);
    const indices = Array.from({ length: len }, (_, k) => waveStart + k);
    const waveHits = await Promise.all(indices.map((i) => probeSingleIndex(i)));
    let misses = 0;
    for (const hit of waveHits) {
      if (hit) discovered.push(hit);
      else misses++;
    }
    if (misses >= len - 1) break;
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
  const targetUrls = urls.slice(0, 68);
  const uploaded: string[] = new Array(targetUrls.length);

  const batchSize = 15;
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
    sp.get("locations") || sp.get("area") || ""
  ).trim();
  const officeParam = String(sp.get("office") || "").trim();
  const shouldPinOffice = Boolean(officeParam);

  const propertyTypes = String(sp.get("propertyTypes") || "all").trim();
  const statuses = String(sp.get("statuses") || "all").trim();
  const minBeds = Number(sp.get("minBeds") || 0);
  const minBaths = Number(sp.get("minBaths") || 0);
  const minPrice = Number(sp.get("minPrice") || 0);
  const maxPrice = Number(sp.get("maxPrice") || 0);

  const existingKeys = new Set<string>();
  let tenantBrokerage = "";

  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.tenant_id) {
    const [{ data: existingRows }, { data: tenantRow }] = await Promise.all([
      supabase
        .from("listings")
        .select("address")
        .eq("tenant_id", profile.tenant_id),
      supabase
        .from("tenants")
        .select("name, brokerage")
        .eq("id", profile.tenant_id)
        .maybeSingle(),
    ]);

    (existingRows || []).forEach((r) => {
      if (r.address) existingKeys.add(normalizeAddrKey(r.address));
    });

    tenantBrokerage = String(
      tenantRow?.brokerage || tenantRow?.name || ""
    ).trim();
  }

  // Strictly read the user's Settings brokerage whenever the "Pin [Brokerage] listings first" checkbox is checked
  const officeToPin = shouldPinOffice ? tenantBrokerage || officeParam : "";
  const locationTokens = parseLocationTokens(rawLocations);

  if (locationTokens.length === 0) {
    return NextResponse.json({
      engineVersion: "2026-12-21-courtesy-uncapped-v10",
      configuredBrokerage: tenantBrokerage || null,
      parsedLocations: [],
      totalFound: 0,
      diagnostics: [],
      suggestions: [],
    });
  }

  const [targetedOfficeListings, batchReports] = await Promise.all([
    shouldPinOffice && officeToPin
      ? fetchTargetedOfficeListings({
          officeName: officeToPin,
          locations: locationTokens,
        })
      : Promise.resolve([]),
    Promise.all(
      locationTokens.map((locQuery) =>
        fetchUncappedMlsForLocation({
          locQuery,
          officeName: officeToPin,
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
  const interleaved: CourtesySuggestion[] = [];

  const pushUnique = (item: CourtesySuggestion) => {
    if (isBuilderFloorplanListing({ street: item.street, mlsId: item.mlsNumber })) {
      return;
    }
    if (minPrice > 0 && item.price < minPrice) return;
    if (maxPrice > 0 && item.price > maxPrice) return;
    if (minBeds > 0 && item.beds < minBeds) return;
    if (minBaths > 0 && item.baths < minBaths) return;

    const k = normalizeAddrKey(item.address);
    const streetZipKey = normalizeAddrKey(`${item.street}${item.zipCode}`);
    if (seenKeys.has(k) || seenKeys.has(streetZipKey)) return;
    seenKeys.add(k);
    seenKeys.add(streetZipKey);
    interleaved.push(item);
  };

  for (const item of targetedOfficeListings) {
    pushUnique(item);
  }

  // Uncapped round-robin across all entered ZIP codes / cities (no 25-per-zip cap; supports up to 1,000+ active properties!)
  const maxBatchLen = Math.max(0, ...batchReports.map((r) => r.items.length));
  for (let rowIdx = 0; rowIdx < maxBatchLen; rowIdx++) {
    for (let bIdx = 0; bIdx < batchReports.length; bIdx++) {
      const item = batchReports[bIdx]?.items?.[rowIdx];
      if (!item) continue;
      pushUnique(item);
      if (interleaved.length >= 1000) break;
    }
    if (interleaved.length >= 1000) break;
  }

  // Pre-enrich up to 100 MLS listings when office-pinning is active so office listings deeper in the ZIP feed jump straight to Page 1!
  const enrichLimit = shouldPinOffice ? 100 : 35;
  const candidatesToEnrich = interleaved
    .filter((it) => it.mlsNumber && !it.courtesyOf && !it.isRedfinListing)
    .slice(0, enrichLimit);

  const waveSize = 25;
  for (let start = 0; start < candidatesToEnrich.length; start += waveSize) {
    const wave = candidatesToEnrich.slice(start, start + waveSize);
    await Promise.all(
      wave.map(async (item) => {
        if (!item.mlsNumber) return;
        const idxInfo = await fetchDirectRealMlsIdxByMlsNumber(
          item.mlsNumber,
          item.street
        );
        if (idxInfo.courtesyOf) {
          item.courtesyOf = idxInfo.courtesyOf;
        }
        if (idxInfo.description && !item.description) {
          item.description = idxInfo.description;
        }
      })
    );
  }

  for (const item of interleaved) {
    if (shouldPinOffice && officeToPin) {
      item.isSameOffice = isBrokerageMatch(item.courtesyOf, officeToPin);
      if (item.isSameOffice) {
        item.leadScore = Math.max(item.leadScore, 98);
        item.whyGoodLeadMagnet = `Matches your brokerage office (${item.courtesyOf})`;
      }
    } else {
      item.isSameOffice = false;
    }
  }

  let finalResults = interleaved;
  if (shouldPinOffice) {
    const officeMatches = interleaved.filter((i) => i.isSameOffice);
    const others = interleaved.filter((i) => !i.isSameOffice);
    finalResults = [...officeMatches, ...others];
  }

  // Verify/heal guessed cover thumbnails for top 30 results lacking photoKeys (fixes broken office/CSV thumbnails)
  const needsThumbCheck = finalResults
    .slice(0, 30)
    .filter((it: CourtesySuggestion) => it.mlsNumber && (!it.photoKeys || it.photoKeys.length === 0));

  await Promise.all(
    needsThumbCheck.map(async (item: CourtesySuggestion) => {
      const ds = item.dataSourceId || 149;
      const mls = String(item.mlsNumber || "").trim();
      if (!mls || mls.length < 3) return;
      const subDir = mls.slice(-3);
      const candidates = [
        `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_0.jpg`,
        `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_0_0.jpg`,
        `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_1_0.jpg`,
        `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_1.jpg`,
      ];
      for (const url of candidates) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 1600);
          const r = await fetch(url, {
            method: "HEAD",
            signal: ctrl.signal,
            headers: { "User-Agent": MOBILE_SAFARI_UA },
          });
          clearTimeout(t);
          if (r.ok) {
            item.imageUrl = url;
            return;
          }
        } catch {}
      }
    })
  );

  return NextResponse.json({
    engineVersion: "2026-12-21-courtesy-uncapped-v10",
    configuredBrokerage: tenantBrokerage || null,
    parsedLocations: locationTokens,
    pinOfficeActive: shouldPinOffice,
    officeMatchCount: finalResults.filter((i) => i.isSameOffice).length,
    totalFound: finalResults.length,
    diagnostics: batchReports.map((r) => ({
      location: r.loc,
      regionId: r.regionId || "poly",
      mlsGisRaw: r.mlsGisRaw,
      csvRaw: r.csvRaw,
      keptForZip: r.keptForZip,
    })),
    suggestions: finalResults,
  });
}

// POST: Background batch enricher (`mode: "enrich_batch"`) + single-listing 68-photo & full remarks extractor
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));

  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  let tenantBrokerage = "";
  if (profile?.tenant_id) {
    const { data: tenantRow } = await supabase
      .from("tenants")
      .select("name, brokerage")
      .eq("id", profile.tenant_id)
      .maybeSingle();
    tenantBrokerage = String(
      tenantRow?.brokerage || tenantRow?.name || ""
    ).trim();
  }

  if (body.mode === "enrich_batch" && Array.isArray(body.items)) {
    const pinOfficeRequested = Boolean(String(body.office || "").trim());
    const officeTarget = pinOfficeRequested
      ? tenantBrokerage || String(body.office || "").trim()
      : "";
    const slice = body.items.slice(0, 25);
    const enriched: Record<
      string,
      {
        courtesyOf: string;
        description: string | null;
        isSameOffice: boolean;
      }
    > = {};

    await Promise.all(
      slice.map(async (it: any) => {
        const id = String(it?.id || "");
        const mls = String(it?.mlsNumber || "");
        const street = String(it?.street || "");
        if (!id || !mls) return;
        const info = await fetchDirectRealMlsIdxByMlsNumber(mls, street);
        if (info.courtesyOf || info.description) {
          enriched[id] = {
            courtesyOf: info.courtesyOf,
            description: info.description,
            isSameOffice: Boolean(
              officeTarget && isBrokerageMatch(info.courtesyOf, officeTarget)
            ),
          };
        }
      })
    );

    return NextResponse.json({ enriched });
  }

  const listingUrl = String(body.zillowUrl || body.listingUrl || "").trim();
  const fallbackAddrInput = String(body.address || "").trim();
  let dataSourceId = Number(body.dataSourceId || 0);
  let mlsNumber = String(body.mlsNumber || "").trim();
  let photoKeys: string[] = Array.isArray(body.photoKeys) ? body.photoKeys : [];
  let gisPrice = 0;
  let gisBeds = 0;
  let gisBaths = 0;
  let gisSqft = 0;

  if (!listingUrl && !fallbackAddrInput && !mlsNumber) {
    return NextResponse.json(
      { error: "Provide a listing URL, MLS#, or address." },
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

  if ((!dataSourceId || !mlsNumber) && zipCode) {
    try {
      const region = await resolveRedfinRegionAndPoly(zipCode);
      if (region) {
        const clause = region.regionId
          ? `region_id=${region.regionId}&region_type=${region.regionType || "2"}`
          : `user_poly=${encodeURIComponent(region.poly || "")}`;
        const gisJson = await fetchStingrayJson(
          `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&${clause}&sf=1,2,3,5,6,7&status=9&uipt=1,2,3,4,5,6,7,8&v=8`,
          5000
        );
        const targetKey = normalizeAddrKey(street);
        const matched = (gisJson?.payload?.homes || []).find((h: any) => {
          const hk = normalizeAddrKey(unwrapVal(h?.streetLine));
          return (
            hk === targetKey ||
            (targetKey.length >= 6 && hk.includes(targetKey))
          );
        });
        if (matched) {
          if (!dataSourceId) {
            dataSourceId = Number(unwrapVal(matched.dataSourceId) || 149);
          }
          if (!mlsNumber) {
            mlsNumber = unwrapVal(matched.mlsId);
          }
          gisPrice = Number(unwrapVal(matched.price) || 0);
          gisBeds = Number(unwrapVal(matched.beds) || 0);
          gisBaths = Number(unwrapVal(matched.baths) || 0);
          gisSqft = Number(unwrapVal(matched.sqFt) || 0);

          const rawPv = unwrapVal(matched.photos);
          if (photoKeys.length === 0 && rawPv && mlsNumber) {
            for (const tok of rawPv.split(/[,;|]+/).slice(0, 70)) {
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

  const [directIdx, webPortalDetail] = await Promise.all([
    fetchDirectRealMlsIdxByMlsNumber(mlsNumber, street),
    fetchCloudSafePropertyAttributionAndRemarks({
      street,
      city,
      state,
      zipCode,
      mlsNumber,
      detailUrlHint: listingUrl,
    }),
  ]);

  const cdnPhotos = await probeMlsCdnPhotos({
    dataSourceId: dataSourceId || 149,
    mlsNumber: mlsNumber || webPortalDetail.mlsNumber,
    photoKeys,
    expectedCount: directIdx.photoCount,
  });

  const galleryPhotos =
    cdnPhotos.length >= webPortalDetail.photos.length
      ? cdnPhotos
      : webPortalDetail.photos;

  const courtesyCandidates = [
    webPortalDetail.courtesyOf,
    directIdx.courtesyOf,
  ].filter(Boolean);
  const fullPair = courtesyCandidates.find((c) => c.includes(","));
  const courtesyOf = fullPair || courtesyCandidates[0] || "";

  const descCandidates = [
    directIdx.description,
    webPortalDetail.description,
  ].filter((d): d is string => Boolean(d && d.length >= 40));
  descCandidates.sort((a, b) => b.length - a.length);
  const description = descCandidates[0] || null;

  const hostedPhotos =
    galleryPhotos.length > 0
      ? await uploadPhotosToSupabase(
          galleryPhotos,
          profile?.tenant_id || "shared"
        )
      : [];

  return NextResponse.json({
    engineVersion: "2026-12-21-courtesy-uncapped-v10",
    extracted: {
      address: fullAddress || "Courtesy Listing Property",
      street,
      city,
      state,
      zipCode,
      mlsNumber: mlsNumber || webPortalDetail.mlsNumber || undefined,
      price: gisPrice || 0,
      beds: gisBeds || 0,
      baths: gisBaths || 0,
      sqft: gisSqft || 0,
      courtesyOf,
      imageUrl: hostedPhotos[0] || null,
      imageUrls: hostedPhotos,
      description,
      photoNotice:
        hostedPhotos.length > 0
          ? `Automatically pulled & uploaded ${hostedPhotos.length} real MLS listing photo(s)${
              courtesyOf ? ` • Courtesy of ${courtesyOf}` : ""
            }!`
          : "Could not reach external photo gallery for this property — click Add / Upload Photos below to add images.",
    },
  });
}