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
  isOwnListing?: boolean;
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

function normalizeBrokerKey(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/re\s*\/\s*max/g, "remax")
    .replace(/century\s*21/g, "c21")
    .replace(
      /\b(llc|inc|corp|corporation|company|co|pa|plc|pllc|ltd|pv|realty|real\s+estate|brokerage|properties|group|associates)\b/g,
      ""
    )
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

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
  if (rawA.includes(rawB)) return true;

  const keyA = normalizeBrokerKey(courtesyText);
  const keyB = normalizeBrokerKey(targetOffice);
  if (!keyA || !keyB || keyB.length < 3) return false;
  return keyA.includes(keyB) || (keyA.length >= 5 && keyB.includes(keyA));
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
    .replace(/,?\s*\b(LLC|Inc\.?|Corp\.?|PA|PLLC)\b/gi, "")
    .trim();
  if (noEntity.length >= 4) variants.add(noEntity);

  return Array.from(variants).slice(0, 3);
}

function isAgentNameMatch(textToCheck: string, targetAgent: string): boolean {
  const hay = String(textToCheck || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ");
  const parts = String(targetAgent || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((p) => p.length >= 2);
  if (parts.length === 0) return false;
  if (parts.length === 1) return hay.includes(parts[0]);
  const first = parts[0];
  const last = parts[parts.length - 1];
  return hay.includes(first) && hay.includes(last);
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
        "User-Agent": DESKTOP_UA,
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

  const matchedRow = allRows.find((r) => {
    const name = String(r?.name || "").toLowerCase();
    if (isZip) {
      return name === clean || String(r?.type) === "2";
    }
    return (
      String(r?.type) === "6" ||
      (cityName && name.includes(cityName.toLowerCase()))
    );
  });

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
    const span = 0.105;
    const south = lat - span;
    const north = lat + span;
    const west = lng - span * 1.18;
    const east = lng + span * 1.18;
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
          const span = 0.12;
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

async function searchWebFromCloudIp(query: string): Promise<string> {
  const [ddgLite, ddgHtml, yahooRes] = await Promise.all([
    fetchHtmlWithStatus("https://lite.duckduckgo.com/lite/", {
      method: "POST",
      formBody: { q: query },
      mobileUa: true,
      timeoutMs: 4500,
    }),
    fetchHtmlWithStatus("https://html.duckduckgo.com/html/", {
      method: "POST",
      formBody: { q: query },
      mobileUa: true,
      timeoutMs: 4500,
    }),
    fetchHtmlWithStatus(
      `https://search.yahoo.com/search?p=${encodeURIComponent(query)}`,
      { mobileUa: true, timeoutMs: 4200 }
    ),
  ]);

  return `${ddgLite.html}\n${ddgHtml.html}\n${yahooRes.html}`;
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

    // "Listing office: RE/MAX SPECIALISTS. Listing agent: FRANKIE GUERRIDO" (Jemez / Showcase IDX / BoomTown)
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

//Dedicated Agent ("My MLS Listings") Discovery Engine!
// ALWAYS searches metro/state-wide (NEVER restricted by whatever zip pills are in the UI!) so an agent's active listings in 32207, 32210, 32225, 32043, 32092, 32177, 32091, 32033 ALL pull in!
// Also parses multi-listing agent roster pages (like an agent's own IDX site or Zillow/RE/MAX profile snippet) using `matchAll` so 6-15 listings on one page are all extracted!
async function fetchOwnAgentActiveMlsListings(params: {
  ownAgentName: string;
  brokerageHint: string;
  agentWebsiteHint?: string;
}): Promise<CourtesySuggestion[]> {
  const agent = params.ownAgentName.trim();
  if (!agent) return [];

  const brokerVariants = buildBrokerageSearchVariants(params.brokerageHint);
  const primaryBroker = brokerVariants[0] || params.brokerageHint || "MLS";

  // Broad queries with ZERO zip-pill restriction so every active listing by this agent across all zip codes is found!
  const queries = [
    `"${agent}" "Listed by" FL`,
    `"${agent}" "Listing agent" "${primaryBroker}"`,
    `"${agent}" "${primaryBroker}" ("For Sale" OR "Just Listed" OR "Active" OR "sqft")`,
    `site:zillow.com/profile "${agent}" "For sale"`,
  ];

  const searchPages = await Promise.all(
    queries.map((q) => searchWebFromCloudIp(q))
  );
  const searchHtml = searchPages.join("\n");

  const discoveredMap = new Map<string, CourtesySuggestion>();
  const urlsToInspect: string[] = [];

  if (params.agentWebsiteHint && /^https?:\/\//i.test(params.agentWebsiteHint)) {
    urlsToInspect.push(params.agentWebsiteHint);
  }

  // Helper that extracts ALL active property cards out of a single text block or multi-listing agent roster page
  const extractAllPropertiesFromAgentText = (
    rawText: string,
    sourceUrl: string,
    requireSoldCheck = true
  ) => {
    // Isolate "For sale" section if this is a Zillow profile snippet containing both "Sold (...)" and "For sale (...)"
    let workingText = rawText;
    const forSaleSplit = workingText.match(/For\s+sale\s*\(\d+\)\s*([\s\S]*)/i);
    if (forSaleSplit?.[1]) {
      workingText = forSaleSplit[1];
    }

    // Match standard numbered addresses ("2121 FLESHER Avenue, Jacksonville, FL 32207", "12301 Kernan Forest Boulevard Unit 2104, Jacksonville, FL 32225")
    // AND 0-number / unnumbered land/street listings ("0 WESTMORELAND Street, Starke, FL 32091" or "WESTMORELAND Street, Starke, FL 32091")
    const multiAddrRegex =
      /(?:\$\s*([0-9]{2,3}(?:,[0-9]{3})+)\s*[^$]{0,90}?)?\b((?:\d{1,6}\s+)?[A-Z0-9][A-Za-z0-9 .#'-]{2,42}?\s+(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Circle|Cir|Boulevard|Blvd|Way|Place|Pl|Trail|Trl|Parkway|Pkwy|Highway|Hwy|100A)(?:\s+(?:Unit|Apt|#)\s*[A-Za-z0-9-]+)?)\.?,?\s+([A-Z][A-Za-z .'-]{2,26}?),\s*([A-Z]{2})\s+(\d{5})\b/g;

    for (const m of workingText.matchAll(multiAddrRegex)) {
      const idx = m.index || 0;
      const beforeWindow = workingText.slice(Math.max(0, idx - 140), idx);
      const afterWindow = workingText.slice(idx, idx + 260);
      const localCard = `${beforeWindow} ${afterWindow}`;

      // Skip past sold history entries ("Sold 24 days ago", "Sold 2 months ago", "Recently Sold")
      if (
        requireSoldCheck &&
        /\bSold\s+\d+\s+(?:days?|months?|years?)\s+ago\b|\bRecently\s+Sold\b|\bStatus\s*:\s*(?:Sold|Closed)\b/i.test(
          afterWindow.slice(0, 140)
        )
      ) {
        continue;
      }

      // Skip nearby-comps tables ("0.65 mi. Single Family Home")
      if (/\d+\.\d+\s*mi\.\s*Single\s+Family/i.test(beforeWindow)) {
        continue;
      }

      const rawStreet = m[2].trim().replace(/^0\s+/, "");
      const city = toTitleCaseName(m[3].trim());
      const state = m[4].toUpperCase();
      const zipCode = m[5];

      if (
        /^(?:Main| Elm| Oak)\s+St$/i.test(rawStreet) ||
        rawStreet.length < 5
      ) {
        continue;
      }

      const street = toTitleCaseName(rawStreet);
      const priceFromLead = m[1] ? Number(m[1].replace(/,/g, "")) : 0;
      const priceFromLocal = localCard.match(/\$\s*([0-9]{2,3}(?:,[0-9]{3})+)/);
      const price =
        priceFromLead ||
        (priceFromLocal ? Number(priceFromLocal[1].replace(/,/g, "")) : 0);

      const bedsM = localCard.match(/(\d+)\s*(?:Beds?|bd|Bedrooms?)\b/i);
      const bathsM = localCard.match(
        /(\d+(?:\.\d+)?)\s*(?:Full\s+\d+\s+Half\s+)?(?:Baths?|ba|Bathrooms?)\b/i
      );
      const sqftM = localCard.match(
        /([0-9,]{3,6})\s*(?:Sq\.?\s*Ft|sqft|Square\s+feet)/i
      );
      const mlsM =
        sourceUrl.match(/[-/](\d{7})(?:\/|$)/) ||
        localCard.match(/\b(?:#|MLS\s*(?:listing|#)?\s*:?\s*)(21\d{5})\b/i);
      const mlsNumber = mlsM?.[1] || undefined;

      const courtesyOf = formatCourtesyCredit(agent, primaryBroker);
      const fullAddress = `${street}, ${city}, ${state} ${zipCode}`;
      const addrKey = normalizeAddrKey(`${street}${zipCode}`);

      const existing = discoveredMap.get(addrKey);
      if (!existing || (!existing.price && price > 0) || (!existing.mlsNumber && mlsNumber)) {
        discoveredMap.set(addrKey, {
          id: `own-${addrKey}`,
          isOwnListing: true,
          dataSourceId: mlsNumber ? 149 : existing?.dataSourceId,
          address: fullAddress,
          street,
          city,
          state,
          zipCode,
          mlsNumber: mlsNumber || existing?.mlsNumber,
          listedDate: "My Active MLS",
          price: price || existing?.price || 0,
          beds: bedsM ? Number(bedsM[1]) : existing?.beds || 3,
          baths: bathsM ? Number(bathsM[1]) : existing?.baths || 2,
          sqft: sqftM
            ? Number(sqftM[1].replace(/,/g, ""))
            : existing?.sqft || 0,
          courtesyOf,
          imageUrl:
            mlsNumber
              ? `https://ssl.cdn-redfin.com/photo/149/bigphoto/${mlsNumber.slice(
                  -3
                )}/${mlsNumber}_0.jpg`
              : existing?.imageUrl || null,
          imageUrls: existing?.imageUrls || [],
          listingUrl: sourceUrl || existing?.listingUrl || "",
          zillowUrl: `https://www.zillow.com/homes/${encodeURIComponent(
            fullAddress
          )}_rb/`,
          sourceSite: "MLS",
          leadScore: 99,
          whyGoodLeadMagnet: `Your active MLS listing (${courtesyOf})`,
          isSameOffice: false,
        });
      }
    }
  };

  // 1. Parse search result snippets AND collect ANY real estate / personal IDX URLs mentioning the agent!
  const resultBlocks = searchHtml.split(
    /<tr[\s>]|<div[^>]+class="[^"]*(?:result|algo|ddg)[^"]*"[^>]*>/i
  );

  for (const rawBlock of resultBlocks) {
    const text = htmlToCleanText(rawBlock);
    if (!isAgentNameMatch(text, agent)) continue;

    const blockUrls: string[] = [];
    for (const enc of rawBlock.matchAll(
      /(?:uddg=|RU=)(https?%3A%2F%2F[^&"'<>]+)/gi
    )) {
      try {
        blockUrls.push(decodeURIComponent(enc[1]));
      } catch {}
    }
    for (const dir of rawBlock.matchAll(
      /https?:\/\/(?:www\.)?[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s"'<>]*)?/gi
    )) {
      blockUrls.push(dir[0]);
    }

    const bestBlockUrl =
      blockUrls.find((u) => !BLOCKED_NON_IDX_DOMAINS.test(u)) || "";

    for (const u of blockUrls) {
      if (
        !BLOCKED_NON_IDX_DOMAINS.test(u) &&
        !/zillow\.com|redfin\.com|homes\.com\/real-estate-agents/i.test(u)
      ) {
        urlsToInspect.push(u);
      }
    }

    // Extract addresses directly from this verified agent snippet (catches Zillow profile "For sale (10)" & IDX "Listed by FRANKIE GUERRIDO" snippets!)
    extractAllPropertiesFromAgentText(text, bestBlockUrl, true);
  }

  // 2. Fetch discovered open IDX & personal agent websites (like frankiesellmyhouse.com, lovefloridalivinggroup.com, jemezhomesland.com) and extract ALL active listings on them!
  const uniqueUrls = Array.from(new Set(urlsToInspect)).slice(0, 10);
  if (uniqueUrls.length > 0) {
    const fetched = await Promise.all(
      uniqueUrls.map(async (url) => ({
        url,
        ...(await fetchHtmlWithStatus(url, { mobileUa: true, timeoutMs: 4200 })),
      }))
    );

    for (const { url, html } of fetched) {
      if (!html) continue;
      const text = htmlToCleanText(html);
      if (!isAgentNameMatch(text, agent)) continue;

      const title = html.match(/<title>([^<]+)<\/title>/i)?.[1] || "";
      extractAllPropertiesFromAgentText(`${title}. ${text}`, url, true);
    }
  }

  // 3. Hydrate every discovered own-listing against Redfin GIS by its 5-digit Zip Code so every row gets its exact MLS #, dataSourceId, GPS coordinates, and crisp MLS photo thumbnail!
  const items = Array.from(discoveredMap.values());
  const uniqueZips = Array.from(
    new Set(items.map((it) => it.zipCode).filter((z) => /^\d{5}$/.test(z)))
  ).slice(0, 8);

  if (uniqueZips.length > 0) {
    const zipGisHomes = new Map<string, any[]>();
    await Promise.all(
      uniqueZips.map(async (z) => {
        const reg = await resolveRedfinRegionAndPoly(z);
        if (!reg) return;
        const clause = reg.regionId
          ? `region_id=${reg.regionId}&region_type=${reg.regionType || "2"}`
          : `user_poly=${encodeURIComponent(reg.poly || "")}`;
        const gj = await fetchStingrayJson(
          `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&${clause}&sf=1,2,3,5,6,7&status=9&uipt=1,2,3,4,5,6,7,8&v=8`,
          4500
        );
        if (gj?.payload?.homes) {
          zipGisHomes.set(z, gj.payload.homes);
        }
      })
    );

    for (const it of items) {
      const homes = zipGisHomes.get(it.zipCode) || [];
      const sk = normalizeAddrKey(it.street);
      const hit = homes.find((h: any) => {
        const hKey = normalizeAddrKey(unwrapVal(h?.streetLine));
        return hKey === sk || (sk.length >= 6 && hKey.includes(sk));
      });
      if (hit) {
        const mlsId = unwrapVal(hit?.mlsId);
        const dsId = Number(unwrapVal(hit?.dataSourceId) || 149);
        if (Number(unwrapVal(hit?.price)) > 0) {
          it.price = Number(unwrapVal(hit?.price));
        }
        if (Number(unwrapVal(hit?.beds)) > 0) {
          it.beds = Number(unwrapVal(hit?.beds));
        }
        if (Number(unwrapVal(hit?.baths)) > 0) {
          it.baths = Number(unwrapVal(hit?.baths));
        }
        if (Number(unwrapVal(hit?.sqFt)) > 0) {
          it.sqft = Number(unwrapVal(hit?.sqFt));
        }
        if (mlsId) it.mlsNumber = mlsId;
        it.dataSourceId = dsId;
        if (hit?.propertyId) it.propertyId = String(hit.propertyId);
        if (hit?.listingId) it.listingId = String(hit.listingId);
        it.latitude =
          Number(
            hit?.latLong?.value?.latitude ?? hit?.latLong?.latitude ?? 0
          ) || undefined;
        it.longitude =
          Number(
            hit?.latLong?.value?.longitude ?? hit?.latLong?.longitude ?? 0
          ) || undefined;
        if (dsId && it.mlsNumber) {
          it.imageUrl = `https://ssl.cdn-redfin.com/photo/${dsId}/bigphoto/${it.mlsNumber.slice(
            -3
          )}/${it.mlsNumber}_0.jpg`;
        }
      }
    }
  }

  return items.filter((it) => it.price >= 20000);
}

// Targeted Office Pinpoint Search (ONLY runs when user checks "Pin [Office] listings first"!)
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
          (text.match(/([0-9,]{3,6})\s*(?:Sq\.?\s*Ft|sqft)/i)?.[1] || "0").replace(
            /,/g,
            ""
          )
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

// Uncapped Single-Location Fetcher (Strictly sets `isSameOffice = false` when `officeName` is empty!)
async function fetchUncappedMlsForLocation(params: {
  locQuery: string;
  officeName: string; // Empty string when "Pin [Office] listings first" is UNCHECKED!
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

  const regionClause = resolved.regionId
    ? `region_id=${encodeURIComponent(
        resolved.regionId
      )}&region_type=${encodeURIComponent(resolved.regionType || "2")}`
    : `user_poly=${encodeURIComponent(resolved.poly || "")}`;

  const gisUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&${regionClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`;
  const csvUrl = `https://www.redfin.com/stingray/api/gis-csv?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&${regionClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`;

  let [gisJson, csvText] = await Promise.all([
    fetchStingrayJson(gisUrl, 5500),
    fetchStingrayCsv(csvUrl, 5500),
  ]);

  if (
    (!gisJson?.payload?.homes || gisJson.payload.homes.length === 0) &&
    resolved.regionId &&
    resolved.poly
  ) {
    const polyClause = `user_poly=${encodeURIComponent(resolved.poly)}`;
    [gisJson, csvText] = await Promise.all([
      fetchStingrayJson(
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&${polyClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
        5500
      ),
      fetchStingrayCsv(
        `https://www.redfin.com/stingray/api/gis-csv?al=1&num_homes=350&ord=days-on-redfin-asc&page_number=1&${polyClause}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`,
        5500
      ),
    ]);
  }

  const rawHomes: any[] = gisJson?.payload?.homes || [];
  const csvRows = parseCsvRows(csvText);
  const byAddr = new Map<string, CourtesySuggestion>();

  for (const h of rawHomes) {
    const street = unwrapVal(h?.streetLine);
    const city = unwrapVal(h?.city) || resolved.cityName;
    const state = (unwrapVal(h?.state) || resolved.stateCode).toUpperCase();
    const relUrl = unwrapVal(h?.url);

    const urlZipMatch = relUrl.match(/-(\d{5})\/(?:unit-[^/]+\/)?home\//i);
    const zipCode =
      unwrapVal(h?.zip) ||
      unwrapVal(h?.postalCode) ||
      urlZipMatch?.[1] ||
      resolved.zipCode;

    if (!street || !/^\d{5}$/.test(zipCode)) continue;
    if (isStrictZip && zipCode !== params.locQuery.trim()) continue;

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

    const mlsId = unwrapVal(h?.mlsId);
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

    byAddr.set(normalizeAddrKey(`${street}${zipCode}`), {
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

    const mlsId = (row["MLS#"] || "").trim();
    const csvUrlCol =
      row[
        "URL (SEE HTTPS://WWW.REDFIN.COM/BUY-A-HOME/COMPARATIVE-MARKET-ANALYSIS FOR INFO ON PRICING)"
      ] ||
      row["URL"] ||
      "";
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
  // STRICT CHECKBOX RESPECT: `officeParam` is ONLY sent when "Pin [Brokerage] listings first" is CHECKED!
  const officeParam = String(sp.get("office") || "").trim();
  const shouldPinOffice = Boolean(officeParam);

  let ownAgentName = String(sp.get("ownAgent") || "").trim();
  const shouldSearchOwnMls =
    sp.get("ownMlsOnly") === "true" || Boolean(ownAgentName);

  const propertyTypes = String(sp.get("propertyTypes") || "all").trim();
  const statuses = String(sp.get("statuses") || "all").trim();
  const minBeds = Number(sp.get("minBeds") || 0);
  const minBaths = Number(sp.get("minBaths") || 0);
  const minPrice = Number(sp.get("minPrice") || 0);
  const maxPrice = Number(sp.get("maxPrice") || 0);

  const existingKeys = new Set<string>();
  let tenantBrokerage = "";
  let tenantAgentName = "";
  let tenantWebsiteUrl = "";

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
        .select("*")
        .eq("id", profile.tenant_id)
        .maybeSingle(),
    ]);

    (existingRows || []).forEach((r) => {
      if (r.address) existingKeys.add(normalizeAddrKey(r.address));
    });

    tenantBrokerage = String(
      tenantRow?.brokerage || tenantRow?.name || ""
    ).trim();
    tenantAgentName = String(tenantRow?.agent_name || "").trim();
    tenantWebsiteUrl = String(
      tenantRow?.website_url || tenantRow?.mainline_config?.website_url || ""
    ).trim();
  }

  if (shouldSearchOwnMls && !ownAgentName && tenantAgentName) {
    ownAgentName = tenantAgentName;
  }

  // ONLY match/badge/pin office listings when the checkbox was actually checked!
  const officeToPin = shouldPinOffice ? officeParam || tenantBrokerage : "";

  const locationTokens = parseLocationTokens(rawLocations);

  if (locationTokens.length === 0 && !ownAgentName) {
    return NextResponse.json({
      engineVersion: "2026-12-21-checkbox-fixed-v8",
      parsedLocations: [],
      totalFound: 0,
      diagnostics: [],
      suggestions: [],
    });
  }

  // Decide whether to fetch zip-level courtesy listings:
  // - If Own MLS is unchecked -> YES, fetch all zip listings.
  // - If BOTH Own MLS AND Pin Office are checked -> YES, fetch zip listings too so we show Own MLS + Office Listings!
  // - If ONLY Own MLS is checked -> NO zip noise needed (pure metro-wide Own MLS search!).
  const shouldFetchZipInventory =
    locationTokens.length > 0 && (!ownAgentName || shouldPinOffice);

  const [ownAgentListings, targetedOfficeListings, batchReports] =
    await Promise.all([
      ownAgentName
        ? fetchOwnAgentActiveMlsListings({
            ownAgentName,
            brokerageHint: officeParam || tenantBrokerage,
            agentWebsiteHint: tenantWebsiteUrl,
          })
        : Promise.resolve([]),
      shouldPinOffice && officeToPin && locationTokens.length > 0
        ? fetchTargetedOfficeListings({
            officeName: officeToPin,
            locations: locationTokens,
          })
        : Promise.resolve([]),
      shouldFetchZipInventory
        ? Promise.all(
            locationTokens.map((locQuery) =>
              fetchUncappedMlsForLocation({
                locQuery,
                officeName: officeToPin, // Empty when unchecked -> NO auto-badging!
                propertyTypes,
                statuses,
                minBeds,
                minBaths,
                minPrice,
                maxPrice,
              })
            )
          )
        : Promise.resolve([]),
    ]);

  const seenKeys = new Set<string>(existingKeys);
  const interleaved: CourtesySuggestion[] = [];

  const pushUnique = (item: CourtesySuggestion, bypassFilters = false) => {
    if (!bypassFilters) {
      if (minPrice > 0 && item.price < minPrice) return;
      if (maxPrice > 0 && item.price > maxPrice) return;
      if (minBeds > 0 && item.beds < minBeds) return;
      if (minBaths > 0 && item.baths < minBaths) return;
    }

    const k = normalizeAddrKey(item.address);
    const streetZipKey = normalizeAddrKey(`${item.street}${item.zipCode}`);
    if (seenKeys.has(k) || seenKeys.has(streetZipKey)) return;
    seenKeys.add(k);
    seenKeys.add(streetZipKey);
    interleaved.push(item);
  };

  // 1. Add the agent's own active MLS listings FIRST (never blocked by beds/baths/zip filters when user asked for their own MLS listings!)
  for (const item of ownAgentListings) {
    pushUnique(item, true);
  }

  // 2. Add targeted office listings if "Pin [Office] listings first" is checked
  for (const item of targetedOfficeListings) {
    pushUnique(item, false);
  }

  // 3. Round-robin interleave zip inventory across all entered Zip Codes / Cities
  const maxBatchLen = Math.max(0, ...batchReports.map((r) => r.items.length));
  for (let rowIdx = 0; rowIdx < maxBatchLen; rowIdx++) {
    for (let bIdx = 0; bIdx < batchReports.length; bIdx++) {
      const item = batchReports[bIdx]?.items?.[rowIdx];
      if (!item) continue;
      pushUnique(item, false);
      if (interleaved.length >= 600) break;
    }
    if (interleaved.length >= 600) break;
  }

  // 4. Pre-enrich brokerage credits from Real Geeks IDX by MLS#
  const enrichLimit = shouldPinOffice ? 75 : 30;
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

  // 5. ONLY mark `isSameOffice = true` and sort office matches to the top if `shouldPinOffice` is TRUE!
  for (const item of interleaved) {
    if (shouldPinOffice && officeToPin) {
      item.isSameOffice =
        !item.isOwnListing && isBrokerageMatch(item.courtesyOf, officeToPin);
      if (item.isSameOffice) {
        item.leadScore = Math.max(item.leadScore, 98);
        item.whyGoodLeadMagnet = `Matches your brokerage office (${item.courtesyOf})`;
      }
    } else {
      item.isSameOffice = false;
    }
  }

  let finalResults = interleaved;

  if (ownAgentName && !shouldPinOffice) {
    // ONLY "Only my own MLS listings" is checked -> strictly show the agent's own active MLS listings!
    finalResults = interleaved.filter(
      (i) => i.isOwnListing || isAgentNameMatch(i.courtesyOf, ownAgentName)
    );
  } else if (ownAgentName && shouldPinOffice) {
    // BOTH boxes are checked -> 1st: Agent's Own MLS Listings, 2nd: Office Matches in selected zips, 3rd: Remaining active listings in selected zips (never empty!)
    const ownList = interleaved.filter(
      (i) => i.isOwnListing || isAgentNameMatch(i.courtesyOf, ownAgentName)
    );
    const officeList = interleaved.filter(
      (i) =>
        !i.isOwnListing &&
        !isAgentNameMatch(i.courtesyOf, ownAgentName) &&
        i.isSameOffice
    );
    const restList = interleaved.filter(
      (i) =>
        !i.isOwnListing &&
        !isAgentNameMatch(i.courtesyOf, ownAgentName) &&
        !i.isSameOffice
    );
    finalResults = [...ownList, ...officeList, ...restList];
  } else if (shouldPinOffice) {
    // ONLY "Pin [Office] listings first" is checked -> 1st: Office Matches (RE/MAX == REMAX), 2nd: Multi-zip interleaved MLS listings
    const officeMatches = interleaved.filter((i) => i.isSameOffice);
    const others = interleaved.filter((i) => !i.isSameOffice);
    finalResults = [...officeMatches, ...others];
  }

  return NextResponse.json({
    engineVersion: "2026-12-21-checkbox-fixed-v8",
    parsedLocations: locationTokens,
    pinOfficeActive: shouldPinOffice,
    ownMlsActive: Boolean(ownAgentName),
    ownListingsFound: ownAgentListings.length,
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

  if (body.mode === "enrich_batch" && Array.isArray(body.items)) {
    const pinOfficeName = String(body.office || "").trim();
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
              pinOfficeName && isBrokerageMatch(info.courtesyOf, pinOfficeName)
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
          return hk === targetKey || (targetKey.length >= 6 && hk.includes(targetKey));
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
    engineVersion: "2026-12-21-checkbox-fixed-v8",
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