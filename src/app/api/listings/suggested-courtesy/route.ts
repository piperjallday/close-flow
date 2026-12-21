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

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const BASE_HEADERS: Record<string, string> = {
  "User-Agent": USER_AGENT,
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://www.redfin.com/",
};

const INVALID_BROKER_WORDS =
  /^(active|for sale|new|coming soon|pending|contingent|under contract|sold|mls|unknown|none|null|undefined)$/i;

function cleanAttributionPart(val: any): string {
  if (!val) return "";
  const str = String(
    typeof val === "object" ? val.name ?? val.value ?? "" : val
  )
    .replace(/\s+/g, " ")
    .replace(/^MLS\s*#?[A-Z0-9-]+$/i, "")
    .trim();
  if (!str || INVALID_BROKER_WORDS.test(str)) return "";
  return str;
}

function formatCourtesyCredit(agentRaw: any, brokerRaw: any): string {
  const agent = cleanAttributionPart(agentRaw);
  let broker = cleanAttributionPart(brokerRaw);
  broker = broker.replace(/,\s*(active|for sale|new)$/i, "").trim();
  if (INVALID_BROKER_WORDS.test(broker)) broker = "";

  if (agent && broker) {
    if (broker.toLowerCase().includes(agent.toLowerCase())) return broker;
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

// Grabs a fresh Redfin session cookie so aboveTheFold / belowTheFold don't reject datacenter requests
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

// Queries Realtor.com's public Hulk/Vesta GraphQL API by Street + City + State + Zip for ALL high-res photos, Agent + Brokerage, and Full Description!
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
    [params.street, params.city, params.state, params.zipCode]
      .filter(Boolean)
      .join(", ") || params.address;

  const gqlQuery = `
    query ConsumerSearchQuery($query: HomeSearchCriteria!) {
      home_search(query: $query, limit: 5) {
        results {
          property_id
          listing_id
          list_price
          href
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
    const variables: Record<string, any> = {
      query: {
        status: ["for_sale"],
        ...(params.zipCode ? { postal_code: params.zipCode } : {}),
        ...(params.street
          ? { search_location: { location: searchLocation } }
          : { search_location: { location: searchLocation } }),
      },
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
          "rdc-client-name": "RDC_WEB_SRP_FS_PAGE",
          "rdc-client-version": "3.0.0",
        },
        body: JSON.stringify({
          operationName: "ConsumerSearchQuery",
          variables,
          query: gqlQuery,
        }),
      }
    );
    clearTimeout(timer);

    if (!res.ok) {
      return { photos: [], courtesyOf: "", description: null };
    }

    const json = await res.json();
    const results: any[] = json?.data?.home_search?.results || [];
    if (results.length === 0) {
      return { photos: [], courtesyOf: "", description: null };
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

    // Upgrade rdcpix thumbnails (s.jpg) to crisp 1024x768 HD webp/jpg
    const rawPhotos: string[] = [];
    if (matched.primary_photo?.href) rawPhotos.push(matched.primary_photo.href);
    if (Array.isArray(matched.photos)) {
      for (const p of matched.photos) {
        if (p?.href) rawPhotos.push(p.href);
      }
    }

    const upgradedPhotos = Array.from(
      new Set(
        rawPhotos.map((u) =>
          u.replace(/s\.jpg$/i, "od-w1024_h768_x2.webp")
        )
      )
    );

    const srcAgent = matched?.source?.agents?.[0];
    const adv = matched?.advertisers?.[0];
    const agentName = srcAgent?.agent_name || adv?.name || "";
    const officeName = srcAgent?.office_name || adv?.office?.name || "";
    const courtesyOf = formatCourtesyCredit(agentName, officeName);

    let fullText: string | null = matched?.description?.text || null;

    // If search query omitted full description.text, fetch home details by property_id
    if ((!fullText || upgradedPhotos.length <= 2) && matched.property_id) {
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
          if (Array.isArray(homeObj?.photos)) {
            for (const p of homeObj.photos) {
              if (p?.href) {
                upgradedPhotos.push(
                  p.href.replace(/s\.jpg$/i, "od-w1024_h768_x2.webp")
                );
              }
            }
          }
        }
      } catch {}
    }

    const lotSqft = Number(matched?.description?.lot_sqft || 0);
    return {
      photos: Array.from(new Set(upgradedPhotos)),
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

// Direct deterministic CDN photo harvester using Redfin's dataSourceId + mlsId (Never blocked by Cloudflare/bot-walls!)
async function probeRedfinCdnPhotosDirectly(params: {
  dataSourceId?: number;
  mlsNumber?: string;
  photoKeys?: string[];
}): Promise<string[]> {
  const ds = Number(params.dataSourceId || 0);
  const mls = String(params.mlsNumber || "").trim();
  if (!ds || !mls || mls.length < 3) return [];

  const subDir = mls.slice(-3);

  // If GIS gave us exact photo keys (e.g. ["2177986_0", "2177986_1_1"]), build them directly!
  if (Array.isArray(params.photoKeys) && params.photoKeys.length > 0) {
    return params.photoKeys.map(
      (k) => `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${k}.jpg`
    );
  }

  // Otherwise probe indices 0..29 in fast parallel HEAD requests against ssl.cdn-redfin.com
  // Redfin MLS photos use either {mls}_{idx}.jpg or {mls}_{idx}_0.jpg / _1.jpg / _2.jpg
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

  // Detect naming convention on photo #0 / #1 first so we probe 30 photos in <400ms
  const seedCandidates = [
    { suffix: "", test: `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_0.jpg` },
    { suffix: "_0", test: `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_1_0.jpg` },
    { suffix: "_1", test: `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_1_1.jpg` },
    { suffix: "_2", test: `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_1_2.jpg` },
    { suffix: "", test: `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_1.jpg` },
  ];

  const seedHits = await Promise.all(
    seedCandidates.map(async (c) => ({
      suffix: c.suffix,
      hit: await checkUrl(c.test),
    }))
  );

  const winning = seedHits.find((s) => Boolean(s.hit));
  if (!winning) return [];

  const ver = winning.suffix;
  const candidateUrls: string[] = [];

  // Index 0 often has no version suffix or the same version suffix
  candidateUrls.push(
    `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_0${ver}.jpg`
  );
  if (ver) {
    candidateUrls.push(
      `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_0.jpg`
    );
  }
  for (let i = 1; i <= 28; i++) {
    candidateUrls.push(
      `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_${i}${ver}.jpg`
    );
  }

  const checked = await Promise.all(candidateUrls.map((u) => checkUrl(u)));
  return Array.from(new Set(checked.filter((u): u is string => Boolean(u))));
}

// Public IDX / Web Snippet Fallback for Listing Agent, Brokerage & Description by MLS # + Street Address
async function fetchIdxAttributionAndRemarks(params: {
  address: string;
  mlsNumber?: string;
}): Promise<{ courtesyOf: string; description: string | null }> {
  try {
    const q = params.mlsNumber
      ? `"${params.address.split(",")[0]}" "${params.mlsNumber}"`
      : `"${params.address}" "Listed by"`;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3800);
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
      {
        signal: ctrl.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html",
        },
      }
    );
    clearTimeout(timer);
    if (!res.ok) return { courtesyOf: "", description: null };

    const html = await res.text();
    const cleanText = html
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x27;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ");

    // Look for "Listed by: AGENT NAME ... BROKERAGE" or "Listing courtesy of ..."
    const listedByMatch =
      cleanText.match(
        /(?:Listed by|Listing courtesy of|Courtesy of|Brokered by)\s*[:\-*]?\s*([A-Za-z .'-]{4,40}?)(?:\s+\d{3}[-.\s]\d{3}[-.\s]\d{4})?\s*[,•|*-]\s*([A-Za-z0-9 &.,'/-]{4,55}?)(?=\s+\d{3}[-.\s]\d{3}|\.|Bedrooms|MLS|Source|$)/i
      ) ||
      cleanText.match(
        /(?:Listed by|Listing courtesy of|Brokered by)\s*[:\-*]?\s*([A-Za-z0-9 &.,'/-]{5,65}?)(?=\.|MLS|Source|\d{3}[-.\s]\d{3}|$)/i
      );

    let courtesyOf = "";
    if (listedByMatch) {
      courtesyOf = listedByMatch[2]
        ? formatCourtesyCredit(listedByMatch[1], listedByMatch[2])
        : cleanAttributionPart(listedByMatch[1]);
    }

    // Extract longest marketing description sentence block from IDX snippet
    const remarksMatch = cleanText.match(
      /((?:Welcome home|Welcome to|Enjoy|This inviting|This beautiful|Stunning|Move-in ready|Gorgeous|Discover|Nestled| Charming)[^<>]{80,520}?\.)/i
    );

    return {
      courtesyOf,
      description: remarksMatch ? remarksMatch[1].trim() : null,
    };
  } catch {
    return { courtesyOf: "", description: null };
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

    // Extract any photo key list included in GIS (e.g. "0:0,1:0,2:0" -> ["2177986_0", "2177986_1_0", ...])
    const rawPhotoValue = String(h?.photos?.value || h?.photos || "").trim();
    const photoKeys: string[] = [];
    if (rawPhotoValue && mlsId && /^\d+:\d+/.test(rawPhotoValue)) {
      for (const token of rawPhotoValue.split(",").slice(0, 35)) {
        const [idxStr, verStr] = token.trim().split(":");
        if (idxStr !== undefined) {
          if (idxStr === "0" && (!verStr || verStr === "0")) {
            photoKeys.push(`${mlsId}_0`);
          } else {
            photoKeys.push(
              verStr !== undefined
                ? `${mlsId}_${idxStr}_${verStr}`
                : `${mlsId}_${idxStr}`
            );
          }
        }
      }
    }

    const agentName =
      h?.listingAgent?.name || h?.attributionInfo?.listingAgentName || "";
    const brokerName =
      h?.brokerageName ||
      h?.attributionInfo?.brokerName ||
      h?.attributionInfo?.listingBrokerName ||
      h?.listingBroker?.name ||
      "";

    // Never populate "MLS #..." into courtesyOf so it never pre-fills the agent input with an MLS number
    const courtesyOf = formatCourtesyCredit(agentName, brokerName);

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

// POST: Multi-layer native MLS extractor (1: Realtor GraphQL, 2: Cookie-authenticated Stingray JSON, 3: Direct Redfin CDN Photo Probe + IDX Attribution)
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

  // If dataSourceId/mlsNumber weren't passed (e.g., pasted URL), resolve them quickly via unblocked Redfin GIS around the address
  if ((!dataSourceId || !mlsNumber || !propertyId) && fullAddress) {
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
          }
        }
      }
    } catch {}
  }

  // Run all 3 independent extraction engines in parallel so even if one is blocked, the others fill in Photos + Broker + Description!
  const redfinPath = (() => {
    try {
      return /redfin\.com\//i.test(listingUrl)
        ? new URL(listingUrl).pathname
        : "/";
    } catch {
      return "/";
    }
  })();

  const [rdcResult, stingrayResult, cdnPhotos, idxFallback] = await Promise.all([
    // Engine 1: Realtor.com Public GraphQL (Photos + Agent/Office + Full Remarks)
    fetchFromRealtorGraphQL({
      address: fullAddress,
      street,
      city,
      state,
      zipCode,
      mlsNumber,
    }),

    // Engine 2: Session-Cookie Authenticated Stingray JSON (aboveTheFold + belowTheFold + mainHouseInfoPanelInfo with accessLevel=3)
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

    // Engine 3: Direct Unblocked CDN Photo Probe (ssl.cdn-redfin.com/photo/{dataSourceId}/bigphoto/...)
    probeRedfinCdnPhotosDirectly({
      dataSourceId,
      mlsNumber,
      photoKeys,
    }),

    // Engine 4: IDX Web Snippet Lookup for Agent + Brokerage + Remarks
    fetchIdxAttributionAndRemarks({
      address: fullAddress,
      mlsNumber,
    }),
  ]);

  // Choose the richest photo gallery discovered across our engines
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

  // Merge courtesy agent + brokerage (never falls back to "MLS #..." or "Active")
  const courtesyOf =
    rdcResult.courtesyOf ||
    stingrayResult?.courtesyOf ||
    idxFallback.courtesyOf ||
    "";

  // Merge full MLS description
  const descText =
    rdcResult.description ||
    stingrayResult?.description ||
    idxFallback.description ||
    null;

  // Upload all real MLS photos into your Supabase `property-photos` bucket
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
          ? `Automatically pulled & uploaded ${hostedPhotos.length} real MLS listing photos${
              courtesyOf ? ` + courtesy credit (${courtesyOf})` : ""
            }!`
          : "Could not reach external photo gallery for this property — click Add / Upload Photos below to add images.",
    },
  });
}