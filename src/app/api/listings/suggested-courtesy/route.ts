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
  /^(active|for sale|new|coming soon|pending|contingent|under contract|sold|mls|unknown|none|null|undefined|hide|report|source|zillow|trulia|homes\.com|realtor\.com|realty\.com|contact agent)$/i;

const JUNK_DESCRIPTION_PATTERNS =
  /\b(wikipedia|encyclopedia|plumber|burst pipe|emergency plumbing|history's summaries|famous births|major events|anniversaries|cookie policy|terms of use|all rights reserved|javascript is disabled|verify you are human|captcha)\b/i;

function toTitleCaseName(str: string): string {
  if (str === str.toUpperCase() && str.length > 3) {
    return str
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\b(Llc|Inc|Pa|Plc|Re\/max|Exp|Jpar|Kw|Mtg)\b/gi, (m) => {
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
    .replace(/^[,.\-:|•\s]+|[,.\-:|•\s]+$/g, "")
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

  // Guard against out-of-market spam snippets mentioning unrelated major cities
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

// Engine 1: Direct Public IDX Portal Scraper (Realty.com + RealMLS + ColdwellBanker + Movoto)
// Realty.com uses a deterministic URL slug (`/homedetails/{street}-{city}-{state}-{zip}`) and renders Agent, "Courtesy of BROKERAGE", and full MLS remarks in server HTML!
async function fetchDirectPublicIdxPortals(params: {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  mlsNumber?: string;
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

  const slugShort = slugify(
    `${streetAbbrev}-${params.city}-${params.state}-${params.zipCode}`
  );
  const slugFull = slugify(
    `${params.street}-${params.city}-${params.state}-${params.zipCode}`
  );

  const candidateUrls = Array.from(
    new Set([
      `https://www.realty.com/homedetails/${slugShort}`,
      `https://www.realty.com/homedetails/${slugFull}`,
    ])
  );

  let foundAgent = "";
  let foundBroker = "";
  let foundDesc: string | null = null;
  const foundPhotos: string[] = [];

  const streetNum = params.street.trim().split(/\s+/)[0] || "";

  for (const url of candidateUrls) {
    const html = await fetchHtmlWithTimeout(url, 4500);
    if (!html || !streetNum || !html.includes(streetNum)) continue;

    // 1. Check JSON-LD / Next.js hydration JSON blobs if present
    const nextDataMatch = html.match(
      /<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i
    );
    if (nextDataMatch?.[1]) {
      try {
        const nd = JSON.parse(nextDataMatch[1]);
        const rawJson = JSON.stringify(nd);
        const agM = rawJson.match(
          /"(?:listingAgentName|agentName|agent_name)"\s*:\s*"([^"]{3,50})"/i
        );
        const brM = rawJson.match(
          /"(?:listingOfficeName|brokerageName|office_name|brokerName)"\s*:\s*"([^"]{3,65})"/i
        );
        const descM = rawJson.match(
          /"(?:remarks|publicRemarks|marketingRemark|description)"\s*:\s*"([^"]{60,1800})"/i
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

    // 2. Parse rendered Realty.com HTML text:
    // Format: "About this 4 bedroom 4 bath house ... [Full Remarks] * MARY WALTRIP. Courtesy of NEXTHOME ENDLESS SUMMER."
    const text = htmlToCleanText(html);

    const realtyCourtesyMatch =
      text.match(
        /([A-Z][A-Za-z .'-]{3,38}?)\s*[.·•,]?\s*Courtesy\s+of\s+([A-Z][A-Za-z0-9 &.'/-]{3,60}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\s+realMLS|\s+NEFMLS|\s+MLS|\.)/i
      ) ||
      text.match(
        /Courtesy\s+of\s+([A-Z][A-Za-z0-9 &.'/-]{3,60}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\s+realMLS|\s+MLS|\.)/i
      );

    if (realtyCourtesyMatch) {
      if (realtyCourtesyMatch[2]) {
        if (!foundAgent)
          foundAgent = cleanAttributionPart(realtyCourtesyMatch[1]);
        if (!foundBroker)
          foundBroker = cleanAttributionPart(realtyCourtesyMatch[2]);
      } else if (!foundBroker) {
        foundBroker = cleanAttributionPart(realtyCourtesyMatch[1]);
      }
    }

    if (!foundDesc) {
      const aboutMatch = text.match(
        /About\s+this\s+\d+\s+bedroom[^.]*?(?:house|home|condo|townhouse|property)\s*\.?\s*([A-Z][\s\S]{60,1400}?)(?=\s+[A-Z][A-Za-z .'-]{2,35}\s+Courtesy\s+of|\s+Courtesy\s+of|\s+Interior\s+features|\s+Show\s+more)/i
      );
      if (
        aboutMatch?.[1] &&
        isValidPropertyDescription(aboutMatch[1], params.city)
      ) {
        foundDesc = aboutMatch[1].trim();
      }
    }

    // Meta description fallback if valid & address-matched
    if (!foundDesc) {
      const metaDesc =
        html.match(
          /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i
        )?.[1] ||
        html.match(
          /<meta[^>]+name="description"[^>]+content="([^"]+)"/i
        )?.[1];
      if (metaDesc && isValidPropertyDescription(metaDesc, params.city)) {
        foundDesc = metaDesc.trim();
      }
    }

    if (foundAgent && foundBroker && foundDesc) break;
  }

  return {
    courtesyOf: formatCourtesyCredit(foundAgent, foundBroker),
    description: foundDesc,
    photos: foundPhotos,
  };
}

// Engine 2: Strict Address-Verified Multi-Search + Direct IDX Link Follower (RealMLS, Coldwell Banker, eXp, Realty.com, Zillow Snippets)
// NEVER parses unrelated cards — every candidate block MUST contain the exact street number + street name word!
async function fetchVerifiedWebIdxAttribution(params: {
  address: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  mlsNumber?: string;
}): Promise<{ courtesyOf: string; description: string | null }> {
  const streetParts = params.street.trim().split(/\s+/);
  const houseNum = streetParts[0] || "";
  const streetWord = (streetParts[1] || "").toLowerCase();
  if (!houseNum || !streetWord) {
    return { courtesyOf: "", description: null };
  }

  const queries = [
    `"${params.street}" "${params.zipCode || params.city}"`,
    ...(params.mlsNumber
      ? [`"${params.mlsNumber}" "${houseNum}" "${params.city || "FL"}"`]
      : [`"${houseNum} ${streetParts[1]}" "${params.zipCode}" MLS`]),
  ];

  const searchHtmls = await Promise.all([
    fetchHtmlWithTimeout(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(queries[0])}`,
      4000
    ),
    fetchHtmlWithTimeout(
      `https://search.yahoo.com/search?p=${encodeURIComponent(queries[0])}`,
      4000
    ),
    fetchHtmlWithTimeout(
      `https://www.bing.com/search?q=${encodeURIComponent(queries[0])}`,
      4000
    ),
    ...(queries[1]
      ? [
          fetchHtmlWithTimeout(
            `https://search.yahoo.com/search?p=${encodeURIComponent(
              queries[1]
            )}`,
            4000
          ),
        ]
      : []),
  ]);

  // Extract direct IDX URLs discovered in search HTML (realmls.com, coldwellbanker.com, realty.com, remax.com, homes.com, etc.)
  const rawJoined = searchHtmls.join("\n");
  const decodedLinks: string[] = [];

  // Unwrap Yahoo / DuckDuckGo redirect URLs (`uddg=https%3A...` or `RU=https%3A...`) + direct URLs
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

  // Fetch the top 3 matching local IDX / MLS detail pages directly!
  const idxPagesHtml =
    goodIdxUrls.length > 0
      ? await Promise.all(
          goodIdxUrls.map((u) => fetchHtmlWithTimeout(u, 4200))
        )
      : [];

  let foundAgent = "";
  let foundBroker = "";
  let foundDesc: string | null = null;

  const inspectAddressVerifiedBlocks = (blocks: string[]) => {
    for (const block of blocks) {
      const low = block.toLowerCase();
      // STRICT GATE: Block MUST mention BOTH the exact house number AND street keyword!
      if (!low.includes(houseNum.toLowerCase()) || !low.includes(streetWord)) {
        continue;
      }
      if (JUNK_DESCRIPTION_PATTERNS.test(block)) continue;

      // Pattern 1: Zillow / MLS pair -> "Listed by: BENNIEL VICTOR BROWN 904-333-4663, EXP REALTY LLC 888-883-8509"
      const pairM = block.match(
        /(?:Listed\s+by|Listing\s+Courtesy\s+of|Courtesy\s+of|Presented\s+by|Brokered\s+by)\s*[:\-–]?\s*([A-Z][A-Za-z .'-]{3,42}?)(?:\s+\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4})?\s*[,•|]\s*([A-Z][A-Za-z0-9 &.'/-]{3,60}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\.|;|Source|MLS|Hide|$)/i
      );
      if (pairM) {
        if (!foundAgent) foundAgent = cleanAttributionPart(pairM[1]);
        if (!foundBroker) foundBroker = cleanAttributionPart(pairM[2]);
      }

      // Pattern 2: RealMLS.com format -> "Listed by Listing agent Francisca Bruno KELLER WILLIAMS FIRST COAST REALTY (904) 729-7538"
      if (!foundAgent || !foundBroker) {
        const realMlsM = block.match(
          /Listing\s+agent\s*[:.]?\s*([A-Z][a-zA-Z .'-]{3,38}?)\s+([A-Z][A-Z0-9 &.'/-]{4,60}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\s+About\s+Zip|\.)/
        );
        if (realMlsM) {
          if (!foundAgent) foundAgent = cleanAttributionPart(realMlsM[1]);
          if (!foundBroker) foundBroker = cleanAttributionPart(realMlsM[2]);
        }
      }

      // Pattern 3: Realty.com / Coldwell Banker format -> "MARY WALTRIP. Courtesy of NEXTHOME ENDLESS SUMMER" or "Active. Benniel Victor Brown. eXp Realty LLC. 888-883-8509"
      if (!foundAgent || !foundBroker) {
        const courtesyOfM = block.match(
          /([A-Z][A-Za-z .'-]{3,36}?)\s*[.·•]?\s*Courtesy\s+of\s+([A-Z][A-Za-z0-9 &.'/-]{3,60}?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\.|realMLS|MLS|$)/i
        );
        if (courtesyOfM) {
          if (!foundAgent) foundAgent = cleanAttributionPart(courtesyOfM[1]);
          if (!foundBroker) foundBroker = cleanAttributionPart(courtesyOfM[2]);
        }
      }

      if (!foundAgent || !foundBroker) {
        const cbActiveM = block.match(
          /\bActive\s*[.·•]?\s*([A-Z][a-z]+(?:\s+[A-Z][a-z.]+){1,3})\s*[.·•]?\s*([A-Za-z0-9 &.'/-]+?(?:Realty|Real Estate|Brokerage|Properties|Group|Associates|Homes|Compass|Redfin|Keller Williams|RE\/MAX|Coldwell Banker|NextHome)(?:\s+LLC|\s+Inc\.?)?)(?=\s+\(?\d{3}\)?[-.\s]\d{3}|\.|\s+\d{6,})/i
        );
        if (cbActiveM) {
          if (!foundAgent) foundAgent = cleanAttributionPart(cbActiveM[1]);
          if (!foundBroker) foundBroker = cleanAttributionPart(cbActiveM[2]);
        }
      }

      // Extract description ONLY from this address-verified block
      if (!foundDesc) {
        const descM =
          block.match(
            /(?:What's\s+special[^.]*\.\s*|Est\.\s*:\s*\$[\d,]+\/mo\.?\s*)([A-Z][^<>]{65,900}?)(?=\s+Hide\.|\s+Listed\s+by|\s+\+\s*View\s+More)/i
          ) ||
          block.match(
            /((?:Coming\s+Soon\s+listing|Welcome\s+to\s+this|Welcome\s+home|Discover\s+nearly|Discover\s+this|Newly\s+renovated|Enjoy\s+beautiful|Step\s+inside|This\s+spacious|This\s+beautiful|This\s+stunning|Move-in\s+ready|Built\s+in\s+20\d\d)[^<>]{65,950}?\.)/i
          );

        if (
          descM?.[1] &&
          isValidPropertyDescription(descM[1], params.city)
        ) {
          foundDesc = descM[1]
            .replace(/\s+Hide\..*$/i, "")
            .replace(/\s+\+\s*View\s+More.*$/i, "")
            .trim();
        }
      }
    }
  };

  // 1. Inspect full fetched IDX detail pages first (highest accuracy & complete remarks)
  if (idxPagesHtml.length > 0) {
    inspectAddressVerifiedBlocks(idxPagesHtml.map(htmlToCleanText));
  }

  // 2. Inspect individual search result snippets (split per result card so unrelated cards can NEVER bleed across!)
  if (!foundAgent || !foundBroker || !foundDesc) {
    const individualCards: string[] = [];
    for (const sh of searchHtmls) {
      const chunks = sh.split(
        /<div[^>]+class="[^"]*(?:algo|b_algo|result|web-result)[^"]*"[^>]*>|<li[^>]+class="[^"]*b_algo[^"]*"[^>]*>/i
      );
      for (const ch of chunks.slice(1)) {
        individualCards.push(htmlToCleanText(ch.slice(0, 4500)));
      }
    }
    inspectAddressVerifiedBlocks(individualCards);
  }

  return {
    courtesyOf: formatCourtesyCredit(foundAgent, foundBroker),
    description: foundDesc,
  };
}

// Engine 3: Realtor.com AWS moveaws mpr_id resolver -> HomeDetails
async function fetchFromRealtorByMpr(params: {
  address: string;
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
  const upgradeRdcPhoto = (u: string) =>
    u.replace(/s\.jpg$/i, "od-w1024_h768_x2.webp");

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    const sugRes = await fetch(
      `https://parser-external.geo.moveaws.com/suggest?input=${encodeURIComponent(
        params.address
      )}&client_id=rdc-home&limit=5&area_types=address`,
      {
        signal: ctrl.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          Origin: "https://www.realtor.com",
          Referer: "https://www.realtor.com/",
        },
      }
    );
    clearTimeout(t);
    if (!sugRes.ok) return { photos: [], courtesyOf: "", description: null };

    const sugJson = await sugRes.json();
    const list: any[] = sugJson?.autocomplete || [];
    const hit = list.find((item) => item?.mpr_id) || list[0];
    const mprId = hit?.mpr_id ? String(hit.mpr_id) : null;
    if (!mprId) return { photos: [], courtesyOf: "", description: null };

    const detailQuery = `
      query HomeDetails($propertyId: ID!) {
        home(property_id: $propertyId) {
          property_id
          list_price
          description { beds baths sqft lot_sqft year_built text }
          source { id name agents { agent_name office_name } }
          advertisers { name office { name } }
          primary_photo { href }
          photos { href }
        }
      }
    `;

    for (const endpoint of [
      "https://www.realtor.com/frontdoor/graphql",
      "https://www.realtor.com/api/v1/hulk?client_id=rdc-x&schema=vesta",
    ]) {
      try {
        const dCtrl = new AbortController();
        const dt = setTimeout(() => dCtrl.abort(), 4000);
        const dRes = await fetch(endpoint, {
          method: "POST",
          signal: dCtrl.signal,
          headers: {
            "User-Agent": USER_AGENT,
            "Content-Type": "application/json",
            Accept: "application/json",
            Origin: "https://www.realtor.com",
            Referer: "https://www.realtor.com/",
          },
          body: JSON.stringify({
            operationName: "HomeDetails",
            variables: { propertyId: mprId },
            query: detailQuery,
          }),
        });
        clearTimeout(dt);

        if (dRes.ok) {
          const dJson = await dRes.json();
          const homeObj = dJson?.data?.home;
          if (homeObj) {
            const rawPhotos: string[] = [];
            if (homeObj.primary_photo?.href) {
              rawPhotos.push(homeObj.primary_photo.href);
            }
            if (Array.isArray(homeObj.photos)) {
              for (const p of homeObj.photos) {
                if (p?.href) rawPhotos.push(p.href);
              }
            }

            const srcAgent = homeObj?.source?.agents?.[0] || {};
            const adv =
              (homeObj?.advertisers || []).find(
                (a: any) => a?.name || a?.office?.name
              ) || {};

            const courtesyOf = formatCourtesyCredit(
              srcAgent?.agent_name || adv?.name || "",
              srcAgent?.office_name || adv?.office?.name || ""
            );

            const lotSqft = Number(homeObj?.description?.lot_sqft || 0);
            return {
              photos: Array.from(new Set(rawPhotos.map(upgradeRdcPhoto))),
              courtesyOf,
              description: isValidPropertyDescription(
                homeObj?.description?.text
              )
                ? homeObj.description.text
                : null,
              price: Number(homeObj?.list_price || 0) || undefined,
              beds: Number(homeObj?.description?.beds || 0) || undefined,
              baths: Number(homeObj?.description?.baths || 0) || undefined,
              sqft: Number(homeObj?.description?.sqft || 0) || undefined,
              yearBuilt:
                Number(homeObj?.description?.year_built || 0) || undefined,
              lotSize:
                lotSqft > 0
                  ? lotSqft >= 43560
                    ? `${(lotSqft / 43560).toFixed(2)} acres`
                    : `${lotSqft.toLocaleString()} sqft`
                  : undefined,
              mlsNumber: homeObj?.source?.id
                ? String(homeObj.source.id)
                : undefined,
            };
          }
        }
      } catch {}
    }
  } catch {}

  return { photos: [], courtesyOf: "", description: null };
}

// Engine 4: Full 60-Photo Per-Frame Redfin CDN Harvester (Deduplicates Frame #0 & Pulls All 45-60+ Photos!)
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

  // Deduplicate by frame index so `{mls}_0.jpg` and `{mls}_0_0.jpg` never produce duplicate Photo #1 thumbnails!
  const deduplicateByFrameIndex = (urls: string[]): string[] => {
    const seenFrameIdx = new Set<string>();
    const unique: string[] = [];
    for (const u of urls) {
      const file = u.split("/").pop() || u;
      // Extract `{mls}_{frameIdx}` ignoring trailing `_{version}.jpg`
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
    params.photoKeys.length >= 4
  ) {
    const subDir = mls.slice(-3);
    const directUrls = params.photoKeys.map(
      (k) => `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${k}.jpg`
    );
    const verified = await Promise.all(directUrls.map((u) => checkUrl(u)));
    const valid = deduplicateByFrameIndex(
      verified.filter((u): u is string => Boolean(u))
    );
    // If GIS only passed a partial list, continue probing higher indices if valid hit the end of photoKeys
    if (valid.length >= 4 && params.photoKeys.length < 35) {
      return valid;
    }
  }

  const discovered: string[] = [];

  // Probe up to 60 photos (4 waves of 15 indices: 0..59) so 47-photo listings pull every single photo!
  if (ds && mls.length >= 3) {
    const subDir = mls.slice(-3);
    const suffixes = ["", "_0", "_1", "_2", "_3", "_4"];

    const probeSingleIndex = async (idx: number): Promise<string | null> => {
      const urls = suffixes.map(
        (sfx) =>
          `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${subDir}/${mls}_${idx}${sfx}.jpg`
      );
      const results = await Promise.all(urls.map((u) => checkUrl(u)));
      // Return ONLY the first matching revision for this frame index (eliminates duplicate Photo #0!)
      return results.find(Boolean) || null;
    };

    for (const waveStart of [0, 15, 30, 45]) {
      const indices = Array.from({ length: 15 }, (_, k) => waveStart + k);
      const waveHits = await Promise.all(
        indices.map((i) => probeSingleIndex(i))
      );
      let missesInWave = 0;
      for (const hit of waveHits) {
        if (hit) {
          discovered.push(hit);
        } else {
          missesInWave++;
        }
      }
      // Stop early once we hit the end of the listing's photo sequence
      if (missesInWave >= 14) break;
    }
  }

  // Also check Redfin system_files/media/{listingId}_JPG/ for Redfin-hosted / Coming Soon galleries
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

    const rawPhotoValue = String(h?.photos?.value || h?.photos || "").trim();
    const photoKeys: string[] = [];
    if (rawPhotoValue && mlsId && /\d+:\d+/.test(rawPhotoValue)) {
      const tokens = rawPhotoValue.split(/[,;|]+/).slice(0, 60);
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
    const remarksSnippet = isValidPropertyDescription(h?.listingRemarks, city)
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
      .replace(/^([A-Za-z0-9-]+?_\d+)(?:_\d+)?\.(jpg|jpeg|webp)$/i, "$1.$2");

    if (seenFrames.has(normalizedFrame.toLowerCase())) continue;
    seenFrames.add(normalizedFrame.toLowerCase());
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
      isValidPropertyDescription(node.marketingRemark)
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

// Uploads up to 60 full-res MLS photos per listing in fast parallel waves of 12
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
  let gisPrice = 0;
  let gisBeds = 0;
  let gisBaths = 0;
  let gisSqft = 0;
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

  // Resolve Redfin GIS metadata whenever user pasted a Zillow/Realtor link or any IDs were missing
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

  const [directPortalResult, webIdxResult, rdcResult, stingrayResult, cdnPhotos] =
    await Promise.all([
      // Engine 1: Direct Public IDX Portal Fetcher (Realty.com deterministic slug — returns exact Agent + "Courtesy of BROKERAGE" + full remarks!)
      fetchDirectPublicIdxPortals({
        street,
        city,
        state,
        zipCode,
        mlsNumber,
      }),

      // Engine 2: Strict Address-Gated Multi-Search + Direct Local IDX Follower (RealMLS, ColdwellBanker, eXp — zero Wikipedia/Portland bleed!)
      fetchVerifiedWebIdxAttribution({
        address: fullAddress,
        street,
        city,
        state,
        zipCode,
        mlsNumber,
      }),

      // Engine 3: AWS moveaws mpr_id -> Realtor HomeDetails
      fetchFromRealtorByMpr({ address: fullAddress }),

      // Engine 4: Session-Cookie Stingray JSON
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

      // Engine 5: Full 60-Photo Per-Frame Redfin CDN Probe (with Frame #0 Deduplication!)
      probeRedfinCdnPhotosDirectly({
        dataSourceId,
        mlsNumber,
        listingId,
        photoKeys,
      }),
    ]);

  // Pick the largest real photo gallery discovered (all up to 60 photos!)
  let galleryPhotos: string[] = [];
  for (const candidateList of [
    stingrayResult?.photos || [],
    rdcResult.photos,
    cdnPhotos,
    directPortalResult.photos,
  ]) {
    if (candidateList.length > galleryPhotos.length) {
      galleryPhotos = candidateList;
    }
  }

  // Prefer full "Agent Name, Brokerage Name" credits across our engines
  const creditCandidates = [
    directPortalResult.courtesyOf,
    webIdxResult.courtesyOf,
    rdcResult.courtesyOf,
    stingrayResult?.courtesyOf || "",
    formatCourtesyCredit(gisAgentHint, gisBrokerHint),
  ].filter(Boolean);

  const fullPairCredit = creditCandidates.find((c) => c.includes(","));
  const courtesyOf = fullPairCredit || creditCandidates[0] || "";

  // Pick the longest verified property description (guaranteed free of Wikipedia/Portland junk!)
  const descCandidates = [
    directPortalResult.description,
    rdcResult.description,
    stingrayResult?.description || null,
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
      mlsNumber: mlsNumber || rdcResult.mlsNumber || undefined,
      yearBuilt: rdcResult.yearBuilt,
      lotSize: rdcResult.lotSize,
      price: rdcResult.price || gisPrice || 0,
      beds: rdcResult.beds || gisBeds || 0,
      baths: rdcResult.baths || gisBaths || 0,
      sqft: rdcResult.sqft || gisSqft || 0,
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