import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

interface CourtesySuggestion {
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
  sourceSite: "MLS / Redfin" | "Zillow" | "Realtor.com";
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
  /^(active|for sale|new|coming soon|pending|contingent|under contract|sold|mls|unknown|none|null|undefined|hide|report|source)$/i;

function toTitleCaseName(str: string): string {
  // Convert ALL-CAPS MLS names like "STEPHEN HACHEY" or "LOWEST FEE REALTY LLC" cleanly
  if (str === str.toUpperCase() && str.length > 3) {
    return str
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\b(Llc|Inc|Pa|Plc|Re\/max|Exp|Jpar|Kw)\b/gi, (m) =>
        m.toUpperCase() === "EXP" ? "eXp" : m.toUpperCase()
      );
  }
  return str;
}

function cleanAttributionPart(val: any): string {
  if (!val) return "";
  const str = String(
    typeof val === "object" ? val.name ?? val.value ?? "" : val
  )
    // Strip embedded phone numbers like "813-642-6030" or "(904) 720-2755"
    .replace(/\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, "")
    .replace(/\bMLS\s*#?\s*[A-Z0-9-]+\b/gi, "")
    .replace(/\bSource\s*:.*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, "")
    .trim();

  if (!str || str.length < 2 || INVALID_BROKER_WORDS.test(str)) return "";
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

async function getRedfinSessionCookie(pathHint = "/"): Promise<string> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch(`https://www.redfin.com${pathHint}`, {
      method: "GET",
      signal: ctrl.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "manual",
    });
    clearTimeout(timer);

    const getSetCookie = (res.headers as any).getSetCookie;
    const rawCookies: string[] =
      typeof getSetCookie === "function"
        ? getSetCookie.call(res.headers)
        : (res.headers.get("set-cookie") || "").split(/,(?=[^;]+=[^;]+)/);

    return rawCookies
      .map((c) => c.split(";")[0]?.trim())
      .filter(Boolean)
      .join("; ");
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

// Engine 1: Fixed Realtor.com Vesta GraphQL Lookup (No conflicting postal_code + search_location fields!)
async function fetchFromRealtorGraphQL(params: {
  address: string;
  street?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  mlsNumber?: string;
}): Promise<{
  photos: string[];
  courtesyOf: string;
  description: string | null;
  price?: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  yearBuilt?: number;
  lotSize?: string;
  mlsNumber?: string;
}> {
  const searchLocation =
    [params.city, params.state, params.zipCode].filter(Boolean).join(", ") ||
    params.zipCode ||
    params.address;

  const gqlQuery = `
    query ConsumerSearchQuery($query: HomeSearchCriteria!) {
      home_search(query: $query, limit: 20) {
        results {
          property_id
          listing_id
          list_price
          location {
            address {
              line
              city
              state_code
              postal_code
            }
          }
          description {
            beds
            baths
            sqft
            lot_sqft
            year_built
            text
          }
          source {
            id
            name
            agents {
              agent_name
              office_name
            }
          }
          advertisers {
            name
            office {
              name
            }
          }
          primary_photo {
            href
          }
          photos {
            href
          }
        }
      }
    }
  `;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);

    // Query strictly by postal_code (or address string) so Realtor GraphQL doesn't reject conflicting inputs
    const queryInput: Record<string, any> = params.zipCode
      ? {
          status: ["for_sale", "ready_to_build"],
          postal_code: params.zipCode,
          ...(params.street
            ? { street_name: params.street.replace(/^\d+\s+/, "").split(/\s+/)[0] }
            : {}),
        }
      : {
          status: ["for_sale"],
          search_location: { location: searchLocation },
        };

    const res = await fetch(
      "https://www.realtor.com/api/v1/hulk?client_id=rdc-x&schema=vesta",
      {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "User-Agent": USER_AGENT,
          "Content-Type": "application/json",
          Accept: "application/json",
          Origin: "https://www.realtor.com",
          Referer: "https://www.realtor.com/",
        },
        body: JSON.stringify({
          operationName: "ConsumerSearchQuery",
          variables: { query: queryInput },
          query: gqlQuery,
        }),
      }
    );
    clearTimeout(timer);

    let results: any[] = [];
    if (res.ok) {
      const json = await res.json();
      results = json?.data?.home_search?.results || [];
    }

    // Retry with plain search_location if street_name filter wasn't supported on that schema
    if (results.length === 0) {
      const retryRes = await fetch(
        "https://www.realtor.com/api/v1/hulk?client_id=rdc-x&schema=vesta",
        {
          method: "POST",
          headers: {
            "User-Agent": USER_AGENT,
            "Content-Type": "application/json",
            Accept: "application/json",
            Origin: "https://www.realtor.com",
            Referer: "https://www.realtor.com/",
          },
          body: JSON.stringify({
            operationName: "ConsumerSearchQuery",
            variables: {
              query: {
                status: ["for_sale"],
                search_location: {
                  location:
                    [params.street, params.city, params.state, params.zipCode]
                      .filter(Boolean)
                      .join(", ") || params.address,
                },
              },
            },
            query: gqlQuery,
          }),
        }
      );
      if (retryRes.ok) {
        const rj = await retryRes.json();
        results = rj?.data?.home_search?.results || [];
      }
    }

    const targetStreetNum = (params.street || params.address)
      .trim()
      .split(/\s+/)[0]
      ?.toLowerCase();

    const matched =
      results.find((r) => {
        if (
          params.mlsNumber &&
          String(r?.source?.id || "") === params.mlsNumber
        ) {
          return true;
        }
        const line = String(r?.location?.address?.line || "").toLowerCase();
        return targetStreetNum && line.startsWith(targetStreetNum);
      }) || null;

    if (!matched) {
      return { photos: [], courtesyOf: "", description: null };
    }

    const upgradeRdcPhoto = (u: string) =>
      u.replace(/s\.jpg$/i, "od-w1024_h768_x2.webp");

    const rawPhotos: string[] = [];
    if (matched.primary_photo?.href) rawPhotos.push(matched.primary_photo.href);
    if (Array.isArray(matched.photos)) {
      for (const p of matched.photos) {
        if (p?.href) rawPhotos.push(p.href);
      }
    }

    let srcAgent = matched?.source?.agents?.[0];
    let adv = matched?.advertisers?.[0];
    let fullText: string | null = matched?.description?.text || null;

    // Always call HomeDetails by property_id when description or full photo gallery wasn't included in search cards
    if (matched.property_id && (!fullText || rawPhotos.length <= 4)) {
      try {
        const detailQuery = `
          query HomeDetails($propertyId: ID!) {
            home(property_id: $propertyId) {
              description { text }
              source { agents { agent_name office_name } }
              advertisers { name office { name } }
              photos { href }
            }
          }
        `;
        const dRes = await fetch(
          "https://www.realtor.com/api/v1/hulk?client_id=rdc-x&schema=vesta",
          {
            method: "POST",
            headers: {
              "User-Agent": USER_AGENT,
              "Content-Type": "application/json",
              Origin: "https://www.realtor.com",
              Referer: "https://www.realtor.com/",
            },
            body: JSON.stringify({
              operationName: "HomeDetails",
              variables: { propertyId: String(matched.property_id) },
              query: detailQuery,
            }),
          }
        );
        if (dRes.ok) {
          const dJson = await dRes.json();
          const homeObj = dJson?.data?.home;
          if (homeObj?.description?.text) {
            fullText = homeObj.description.text;
          }
          if (homeObj?.source?.agents?.[0]) {
            srcAgent = homeObj.source.agents[0];
          }
          if (homeObj?.advertisers?.[0]) {
            adv = homeObj.advertisers[0];
          }
          if (Array.isArray(homeObj?.photos)) {
            for (const p of homeObj.photos) {
              if (p?.href) rawPhotos.push(p.href);
            }
          }
        }
      } catch {}
    }

    const agentName = srcAgent?.agent_name || adv?.name || "";
    const officeName = srcAgent?.office_name || adv?.office?.name || "";
    const courtesyOf = formatCourtesyCredit(agentName, officeName);
    const upgradedPhotos = Array.from(new Set(rawPhotos.map(upgradeRdcPhoto)));

    const lotSqft = Number(matched?.description?.lot_sqft || 0);
    return {
      photos: upgradedPhotos,
      courtesyOf,
      description: fullText,
      price: Number(matched?.list_price || 0) || undefined,
      beds: Number(matched?.description?.beds || 0) || undefined,
      baths: Number(matched?.description?.baths || 0) || undefined,
      sqft: Number(matched?.description?.sqft || 0) || undefined,
      yearBuilt: Number(matched?.description?.year_built || 0) || undefined,
      lotSize:
        lotSqft > 0
          ? lotSqft >= 43560
            ? `${(lotSqft / 43560).toFixed(2)} acres`
            : `${lotSqft.toLocaleString()} sqft`
          : undefined,
      mlsNumber: matched?.source?.id ? String(matched.source.id) : undefined,
    };
  } catch {
    return { photos: [], courtesyOf: "", description: null };
  }
}

// Engine 3: Per-Frame Multi-Suffix Redfin CDN Photo Harvester
// Fixes the 1-2 photo bug! Each photo index (0..34) on ssl.cdn-redfin.com can have its OWN revision suffix ("", "_0", "_1", "_2", "_3"), AND Redfin-listed properties also store photos under /system_files/media/{listingId}_JPG/...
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

  // Case A: Exact photoKeys were parsed from GIS h.photos -> verify & return all of them!
  if (ds && mls.length >= 3 && Array.isArray(params.photoKeys) && params.photoKeys.length >= 4) {
    const subDir = mls.slice(-3);
    const directUrls = params.photoKeys.map(
      (k) => `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${k}.jpg`
    );
    const verified = await Promise.all(directUrls.map((u) => checkUrl(u)));
    const valid = verified.filter((u): u is string => Boolean(u));
    if (valid.length >= 4) return valid;
  }

  const discovered: string[] = [];

  // Case B: Probe per-index across ALL common suffixes ("", "_0", "_1", "_2", "_3") in fast batches of 10 indices so mixed-version galleries pull all 25-35 photos!
  if (ds && mls.length >= 3) {
    const subDir = mls.slice(-3);
    const suffixes = ["", "_0", "_1", "_2", "_3"];

    const probeSingleIndex = async (idx: number): Promise<string | null> => {
      const urls = suffixes.map(
        (sfx) =>
          `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_${idx}${sfx}.jpg`
      );
      const results = await Promise.all(urls.map((u) => checkUrl(u)));
      return results.find(Boolean) || null;
    };

    // Probe indices 0..31 in 2 parallel waves of 16 indices
    for (const waveStart of [0, 16]) {
      const indices = Array.from({ length: 16 }, (_, k) => waveStart + k);
      const waveHits = await Promise.all(indices.map((i) => probeSingleIndex(i)));
      let missesInWave = 0;
      for (const hit of waveHits) {
        if (hit) {
          discovered.push(hit);
        } else {
          missesInWave++;
        }
      }
      // If an entire wave past index 0 is empty, we've reached the end of the gallery
      if (missesInWave >= 15) break;
    }
  }

  // Case C: Redfin-owned / Coming-Soon listings (like 12074 Green Thicket Ln, MLS #123372) store photos in system_files/media/{listingId}_JPG/
  if (discovered.length <= 2 && listId) {
    const sysIndices = Array.from({ length: 30 }, (_, i) => i);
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

  return Array.from(new Set(discovered));
}

// Engine 4: Multi-Engine Public Web Search (Yahoo Search + Bing HTML) for Listing Agent, Brokerage & Full MLS Remarks
// Extracts Zillow/Redfin/IDX snippets like:
//   "Listed by: STEPHEN HACHEY 813-642-6030, LOWEST FEE REALTY LLC 904-720-2755" -> "Stephen Hachey, Lowest Fee Realty LLC"
//   "Listed by Redfin. Heather Kruayai REDFIN." -> "Heather Kruayai, Redfin Corporation"
async function fetchWebIdxAttributionAndRemarks(params: {
  address: string;
  street?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  mlsNumber?: string;
}): Promise<{ courtesyOf: string; description: string | null }> {
  const streetPart = (params.street || params.address.split(",")[0] || "").trim();
  const zipOrCity = params.zipCode || params.city || "FL";

  const queries = [
    `"${streetPart}" "${zipOrCity}" "Listed by"`,
    ...(params.mlsNumber
      ? [`"${streetPart}" "${params.mlsNumber}"`]
      : [`"${streetPart}" "${zipOrCity}" zillow`]),
  ];

  const fetchSearchHtml = async (url: string): Promise<string> => {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3500);
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      clearTimeout(t);
      return res.ok ? await res.text() : "";
    } catch {
      return "";
    }
  };

  const pages = await Promise.all([
    fetchSearchHtml(
      `https://search.yahoo.com/search?p=${encodeURIComponent(queries[0])}`
    ),
    fetchSearchHtml(
      `https://search.yahoo.com/search?p=${encodeURIComponent(
        queries[1] || queries[0]
      )}`
    ),
    fetchSearchHtml(
      `https://www.bing.com/search?q=${encodeURIComponent(queries[0])}`
    ),
  ]);

  const combinedText = pages
    .join(" ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");

  if (!combinedText.trim()) {
    return { courtesyOf: "", description: null };
  }

  let courtesyOf = "";

  // Pattern 1: Zillow/MLS format -> "Listed by: STEPHEN HACHEY 813-642-6030, LOWEST FEE REALTY LLC 904-720-2755"
  const zillowListedMatch = combinedText.match(
    /(?:Listed by|Listing courtesy of|Courtesy of|Brokered by)\s*:\s*([A-Za-z .'-]{3,42}?)(?:\s+\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4})?\s*,\s*([A-Za-z0-9 &.'/-]{3,55}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\.|Source:|MLS#?|Bedrooms|Hide|$)/i
  );
  if (zillowListedMatch) {
    courtesyOf = formatCourtesyCredit(
      zillowListedMatch[1],
      zillowListedMatch[2]
    );
  }

  // Pattern 2: Redfin snippet format -> "Listed by Redfin. Heather Kruayai REDFIN" or "Listing agent Heather Kruayai"
  if (!courtesyOf) {
    const rfBrokerFirst = combinedText.match(
      /Listed by\s+([A-Za-z0-9 &.'/-]{3,45}?)\.\s*([A-Z][a-z]+\s+[A-Z][a-z'-]+)/
    );
    if (rfBrokerFirst) {
      const broker = /^redfin$/i.test(rfBrokerFirst[1].trim())
        ? "Redfin Corporation"
        : rfBrokerFirst[1];
      courtesyOf = formatCourtesyCredit(rfBrokerFirst[2], broker);
    }
  }

  // Pattern 3: General "Listed by [Agent/Brokerage]"
  if (!courtesyOf) {
    const genericMatch = combinedText.match(
      /(?:Listed by|Listing courtesy of|Brokered by)\s*[:\-]?\s*([A-Za-z0-9 &.,'/-]{5,70}?)(?=\.|Source:|MLS|\d{3}[-.\s]\d{3}|Contact|$)/i
    );
    if (genericMatch) {
      courtesyOf = cleanAttributionPart(genericMatch[1]);
    }
  }

  // Extract property description sentences from search snippets
  let description: string | null = null;

  // Zillow remarks frequently precede "Hide." or "Listed by:"
  const beforeListedBy = combinedText.match(
    /(?:\$\d{1,3}(?:,\d{3})+\/mo\.?\s*|\bEst\.\s*:\s*\$[\d,]+\/mo\.?\s*)([A-Z][^<>]{70,650}?)(?=\s+Hide\.|\s+Listed by:|\s+\d+\s+(?:minutes|hours|days)\s+on\s+Zillow)/i
  );
  if (beforeListedBy?.[1]) {
    description = beforeListedBy[1].trim();
  }

  if (!description) {
    const leadHookMatch = combinedText.match(
      /((?:Newly renovated|Welcome home|Welcome to|Enjoy|Designed for|This inviting|This beautiful|This stunning|Stunning|Move-in ready|Gorgeous|Discover|Nestled|Charming| meticulously| completely remodeled| updated \d)[^<>]{75,600}?\.)/i
    );
    if (leadHookMatch?.[1]) {
      description = leadHookMatch[1]
        .replace(/\s+Hide\..*$/i, "")
        .trim();
    }
  }

  return { courtesyOf, description };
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

  const json = await fetchStingrayJson(gisUrl, "", 5000);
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
    const dataSourceId = Number(
      h?.dataSourceId?.value ?? h?.dataSourceId ?? 0
    );

    // Parse ALL photo tokens whether separated by commas or semicolons (e.g. "0:0,1:1,2:0" or "0:0;1:2;2:1")
    const rawPhotoValue = String(h?.photos?.value || h?.photos || "").trim();
    const photoKeys: string[] = [];
    if (rawPhotoValue && mlsId && /\d+:\d+/.test(rawPhotoValue)) {
      const tokens = rawPhotoValue.split(/[,;|]+/).slice(0, 35);
      for (const tok of tokens) {
        const m = tok.trim().match(/^(\d+):(\d+)$/);
        if (m) {
          const [, idxStr, verStr] = m;
          if (idxStr === "0" && verStr === "0") {
            photoKeys.push(`${mlsId}_0`);
          } else {
            photoKeys.push(`${mlsId}_${idxStr}_${verStr}`);
          }
        }
      }
    }

    const isRedfinListing = Boolean(
      h?.isRedfin ||
        String(h?.mlsStatus || "").toLowerCase().includes("redfin")
    );

    const agentName =
      h?.listingAgent?.name || h?.attributionInfo?.listingAgentName || "";
    const brokerName =
      h?.brokerageName ||
      h?.attributionInfo?.brokerName ||
      h?.attributionInfo?.listingBrokerName ||
      h?.listingBroker?.name ||
      (isRedfinListing ? "Redfin Corporation" : "");

    const courtesyOf = formatCourtesyCredit(agentName, brokerName);
    const remarksSnippet =
      typeof h?.listingRemarks === "string" && h.listingRemarks.trim().length > 20
        ? h.listingRemarks.trim()
        : null;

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

    const heroPreview =
      dataSourceId && mlsId && photoKeys[0]
        ? `https://ssl.cdn-redfin.com/photo/${dataSourceId}/bigphoto/${mlsId.slice(
            -3
          )}/${photoKeys[0]}.jpg`
        : null;

    results.push({
      id: propertyId
        ? `rf-${propertyId}-${listingId}`
        : `rf-${normalizeAddrKey(fullAddress)}`,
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
      description: remarksSnippet,
      imageUrl: heroPreview,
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

function extractPhotoUrlsFromJson(obj: any): string[] {
  const raw = JSON.stringify(obj || {});
  const found = new Set<string>();
  const seenFrames = new Set<string>();

  const regex =
    /https:\/\/ssl\.cdn-redfin\.com\/(?:photo|system_files)\/[^\s"'<>\\]+\.(?:jpg|jpeg|webp)/gi;
  const matches = (raw.match(regex) || []).map((u) =>
    u.replace(/\\u002F/g, "/")
  );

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

function extractDeepListingMetadata(
  abovePayload: any,
  belowPayload: any,
  panelPayload: any
) {
  let agentName = "";
  let brokerName = "";
  let description = "";
  let mlsNumber = "";
  let dataSourceId = 0;

  const walk = (node: any, depth = 0) => {
    if (!node || typeof node !== "object" || depth > 8) return;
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
      const cand =
        node.agentName ||
        node.listingAgentName ||
        (node.listingAgent && typeof node.listingAgent.name === "string"
          ? node.listingAgent.name
          : "");
      const cleaned = cleanAttributionPart(cand);
      if (cleaned) agentName = cleaned;
    }

    if (!brokerName) {
      const cand =
        node.brokerName ||
        node.brokerageName ||
        node.listingBrokerName ||
        (node.listingBroker && typeof node.listingBroker.name === "string"
          ? node.listingBroker.name
          : "");
      const cleaned = cleanAttributionPart(cand);
      if (cleaned) brokerName = cleaned;
    }

    if (!mlsNumber) {
      const candMls = node.mlsId || node.listingMlsId;
      if (typeof candMls === "string" && /^[A-Z0-9-]{5,15}$/i.test(candMls)) {
        mlsNumber = candMls;
      }
    }

    if (!dataSourceId && Number(node.dataSourceId) > 0) {
      dataSourceId = Number(node.dataSourceId);
    }

    for (const key of Object.keys(node)) {
      walk(node[key], depth + 1);
    }
  };

  walk(panelPayload);
  walk(abovePayload);
  walk(belowPayload);

  return {
    courtesyOf: formatCourtesyCredit(agentName, brokerName),
    description: description || null,
    mlsNumber: mlsNumber || undefined,
    dataSourceId: dataSourceId || undefined,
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
  const photoKeys: string[] = Array.isArray(body.photoKeys)
    ? body.photoKeys
    : [];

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

  // Always check GIS tightly around the property if any IDs or brokerage hints are missing
  if ((!dataSourceId || !mlsNumber || !propertyId || !listingId) && fullAddress) {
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
            `https://www.redfin.com/stingray/api/gis?al=1&num_homes=10&sf=1,2,3,5,6,7&status=9&uipt=1,2,3,4,5,6&v=8&user_poly=${encodeURIComponent(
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
            gisAgentHint =
              matched?.listingAgent?.name ||
              matched?.attributionInfo?.listingAgentName ||
              "";
            gisBrokerHint =
              matched?.brokerageName ||
              matched?.attributionInfo?.brokerName ||
              (matched?.isRedfin ? "Redfin Corporation" : "");
          }
        }
      }
    } catch {}
  }

  const redfinPath = (() => {
    try {
      return /redfin\.com\//i.test(listingUrl)
        ? new URL(listingUrl).pathname
        : "/";
    } catch {
      return "/";
    }
  })();

  const [rdcResult, stingrayResult, cdnPhotos, webIdxResult] =
    await Promise.all([
      // Engine 1: Fixed Realtor.com GraphQL + HomeDetails
      fetchFromRealtorGraphQL({
        address: fullAddress,
        street,
        city,
        state,
        zipCode,
        mlsNumber,
      }),

      // Engine 2: Session-Cookie Stingray JSON
      (async () => {
        if (!propertyId) return null;
        const cookie = await getRedfinSessionCookie(redfinPath);
        const qs = `propertyId=${encodeURIComponent(propertyId)}${
          listingId ? `&listingId=${encodeURIComponent(listingId)}` : ""
        }&accessLevel=3`;
        const [above, below, panel] = await Promise.all([
          fetchStingrayJson(
            `https://www.redfin.com/stingray/api/home/details/aboveTheFold?${qs}`,
            cookie,
            4500
          ),
          fetchStingrayJson(
            `https://www.redfin.com/stingray/api/home/details/belowTheFold?${qs}`,
            cookie,
            4500
          ),
          fetchStingrayJson(
            `https://www.redfin.com/stingray/api/home/details/mainHouseInfoPanelInfo?${qs}`,
            cookie,
            4500
          ),
        ]);
        const photos = Array.from(
          new Set([
            ...extractPhotoUrlsFromJson(above?.payload),
            ...extractPhotoUrlsFromJson(below?.payload),
            ...extractPhotoUrlsFromJson(panel?.payload),
          ])
        );
        const meta = extractDeepListingMetadata(
          above?.payload,
          below?.payload,
          panel?.payload
        );
        return { photos, ...meta };
      })(),

      // Engine 3: Per-Frame Multi-Suffix Redfin CDN Photo Probe + system_files/media probe
      probeRedfinCdnPhotosDirectly({
        dataSourceId,
        mlsNumber,
        listingId,
        photoKeys,
      }),

      // Engine 4: Yahoo + Bing Public Search Snippet Extractor for Agent, Brokerage & Remarks
      fetchWebIdxAttributionAndRemarks({
        address: fullAddress,
        street,
        city,
        state,
        zipCode,
        mlsNumber,
      }),
    ]);

  // Pick the richest photo set across all engines
  let galleryPhotos: string[] = [];
  for (const candidateList of [
    stingrayResult?.photos || [],
    rdcResult.photos,
    cdnPhotos,
  ]) {
    if (candidateList.length > galleryPhotos.length) {
      galleryPhotos = candidateList;
    }
  }

  // Combine agent + brokerage cleanly (preferring credits that have BOTH "Agent, Brokerage")
  const creditCandidates = [
    rdcResult.courtesyOf,
    stingrayResult?.courtesyOf || "",
    webIdxResult.courtesyOf,
    formatCourtesyCredit(gisAgentHint, gisBrokerHint),
  ].filter(Boolean);

  const fullPairCredit = creditCandidates.find((c) => c.includes(","));
  const courtesyOf = fullPairCredit || creditCandidates[0] || "";

  // Pick the richest MLS description
  const descCandidates = [
    rdcResult.description,
    stingrayResult?.description || null,
    webIdxResult.description,
  ].filter((d): d is string => Boolean(d && d.trim().length > 20));
  descCandidates.sort((a, b) => b.length - a.length);
  const descText = descCandidates[0] || null;

  // Upload all real MLS photos into Supabase `property-photos`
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
      mlsNumber: mlsNumber || rdcResult.mlsNumber || undefined,
      yearBuilt: rdcResult.yearBuilt,
      lotSize: rdcResult.lotSize,
      price: rdcResult.price || 0,
      beds: rdcResult.beds || 0,
      baths: rdcResult.baths || 0,
      sqft: rdcResult.sqft || 0,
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