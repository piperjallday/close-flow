export interface ZipAreaEntry {
  town: string;
  zips: string[];
  aliases?: string[];
}

export const REGIONAL_TOWN_TO_ZIPS: ZipAreaEntry[] = [
  { town: "Palatka", zips: ["32177"], aliases: ["palatka", "francis", "frances"] },
  { town: "Interlachen", zips: ["32148"], aliases: ["interlachen", "interlochen"] },
  { town: "Keystone Heights", zips: ["32656"], aliases: ["keystone heights", "keystone"] },
  { town: "Bostwick", zips: ["32007"], aliases: ["bostwick"] },
  { town: "Orange Park", zips: ["32073", "32065"], aliases: ["orange park", "oakleaf"] },
  { town: "Middleburg", zips: ["32068"], aliases: ["middleburg"] },
  { town: "Green Cove Springs", zips: ["32043"], aliases: ["green cove springs", "green cove", "clay county"] },
  { town: "Fleming Island", zips: ["32003"], aliases: ["fleming island"] },
  { town: "Jacksonville", zips: ["32207", "32210", "32216", "32218", "32225", "32244", "32246", "32256", "32257", "32258"], aliases: ["jacksonville", "jax"] },
  { town: "Jacksonville Beach", zips: ["32250"], aliases: ["jax beach", "jacksonville beach", "neptune beach", "atlantic beach"] },
  { town: "Ponte Vedra", zips: ["32081", "32082"], aliases: ["ponte vedra", "nocatee", "ponte vedra beach"] },
  { town: "St. Augustine", zips: ["32080", "32084", "32086", "32092", "32095"], aliases: ["st augustine", "st. augustine", "saint augustine", "world golf"] },
  { town: "Palm Coast", zips: ["32137", "32164"], aliases: ["palm coast", "flagler beach", "bunnell"] },
  { town: "Yulee", zips: ["32097"], aliases: ["yulee", "callahan"] },
  { town: "Fernandina Beach", zips: ["32034"], aliases: ["fernandina", "amelia island"] },
  { town: "Macclenny", zips: ["32063"], aliases: ["macclenny", "glen st mary"] },
  { town: "Starke", zips: ["32091"], aliases: ["starke", "lawtey"] },
  { town: "Hawthorne", zips: ["32640"], aliases: ["hawthorne"] },
  { town: "Gainesville", zips: ["32605", "32607", "32608"], aliases: ["gainesville", "alachua", "newberry"] },
  { town: "Old Town", zips: ["32680"], aliases: ["old town", "chiefland", "fanning springs"] },
  { town: "Ocala", zips: ["34470", "34471", "34474", "34476"], aliases: ["ocala", "silver springs", "belleview"] },
  { town: "Daytona Beach", zips: ["32114", "32117", "32118", "32127"], aliases: ["daytona", "port orange", "ormond beach"] },
  { town: "Brooksville", zips: ["34601", "34602", "34604"], aliases: ["brooksville"] },
  { town: "Spring Hill", zips: ["34606", "34608", "34609"], aliases: ["springhill", "spring hill"] },
  { town: "Orlando", zips: ["32801", "32803", "32819", "32828"], aliases: ["orlando", "winter park", "kissimmee"] },
  { town: "Inwood", zips: ["25428"], aliases: ["inwood"] },
  { town: "Bunker Hill", zips: ["25413"], aliases: ["bunker hill"] },
];

export interface ParsedSmsLeadProfile {
  role: "Buyer" | "Seller" | "Investor" | "Buyer & Seller" | null;
  towns: string[];
  zipCodes: string[];
  maxPrice?: number;
  minBeds?: number;
  minBaths?: number;
  sortCheapest?: boolean;
  keywords: string[];
}

export function analyzeTextForLeadProfile(fullText: string): ParsedSmsLeadProfile {
  const text = String(fullText || "").trim();
  const lower = text.toLowerCase();

  // 1. Role Classification from natural SMS language
  const mentionsBoth =
    /\b(both|buy\s+and\s+sell|sell\s+and\s+buy|selling\s+then\s+buying|selling\s+and\s+buying|buying\s+and\s+selling|sell\s+her\s+house.*listing|already\s+own.*looking\s+to\s+buy)\b/i.test(
      text
    );
  const mentionsInvestor =
    /\b(investor|investing|investment\s+property|rental\s+property|cap\s+rate|fix\s+and\s+flip|brrrr|cash\s+flow|wholesale)\b/i.test(
      text
    );
  const mentionsSelling =
    /^\s*(?:sell|selling)\s*[.!]*$/i.test(text) ||
    /\b(sell\s+my\s+(?:home|house|property|place)|looking\s+to\s+sell|thinking\s+(?:of|about)\s+selling|list\s+my\s+(?:home|house)|what(?:'s|\s+is)\s+my\s+(?:home|house|property)\s+worth|home\s+value|home\s+valuation|sold\s+properties\s+in|recently\s+sold\s+properties)\b/i.test(
      text
    );
  const mentionsBuying =
    /^\s*(?:buy|buying|fresh\s+listings|homes|yes)\s*[.!]*$/i.test(text) ||
    /\b(looking\s+to\s+buy|want\s+to\s+buy|buy\s+for\s+myself|buying\s+a\s+(?:home|house)|homes\s+for\s+sale|fresh\s+listings|looking\s+at\s+properties|what\s+you\s+got|send\s+me\s+(?:pictures|photos|listings|homes)|fixer\s*[-]?\s*upper|cheapest\s+\d|pre-?approved|va\s+loan|new\s+construction\s+loan|need\s+a\s+lender|\b\d\s*[-/]\s*\d\+?\s*(?:bed|bath|with\s+no\s+hoa)?|\b\d+\s*(?:bed|beds|bedroom|bedrooms)\b|brick\s+1\s+level|rancher|half\s+acre|budget\s+for\s+the\s+land)\b/i.test(
      text
    );

  let role: ParsedSmsLeadProfile["role"] = null;
  if (mentionsBoth || (mentionsSelling && mentionsBuying)) role = "Buyer & Seller";
  else if (mentionsInvestor) role = "Investor";
  else if (mentionsBuying) role = "Buyer";
  else if (mentionsSelling) role = "Seller";

  // 2. Extract explicit 5-digit ZIP codes (ignore street numbers unless 5-digit FL/WV/US zip)
  const explicitZips = new Set<string>();
  const zipRegex = /\b(32\d{3}|33\d{3}|34\d{3}|254\d{2})\b/g;
  let zm: RegExpExecArray | null;
  while ((zm = zipRegex.exec(text)) !== null) {
    explicitZips.add(zm[1]);
  }

  // 3. Map mentioned towns/counties -> zip codes
  const matchedTowns: string[] = [];
  const mappedZips = new Set<string>(explicitZips);

  for (const entry of REGIONAL_TOWN_TO_ZIPS) {
    const names = [entry.town.toLowerCase(), ...(entry.aliases || [])];
    const hit = names.some((alias) => {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
    });
    if (hit) {
      // Check if they explicitly rejected an area (e.g., "Keystone is too far")
      const rejected = names.some((alias) => {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`\\b${escaped}\\s+is\\s+to+\\s+far`, "i").test(lower);
      });
      if (!rejected) {
        matchedTowns.push(entry.town);
        for (const z of entry.zips.slice(0, 3)) mappedZips.add(z);
      }
    }
  }

  // 4. Budget / Price Cap
  let maxPrice: number | undefined;
  const dotPrice = text.match(/\b(\d{2,3})[.,]000\s*(?:max)?\b/i);
  const kPrice = text.match(/\b(\d{2,3}(?:\.\d+)?)\s*k\b/i);
  const dollarPrice = text.match(/\$\s*(\d{2,3}(?:,\d{3})+|\d{5,7})\b/);
  if (dotPrice) {
    maxPrice = Number(dotPrice[1]) * 1000;
  } else if (kPrice) {
    maxPrice = Math.round(Number(kPrice[1]) * 1000);
  } else if (dollarPrice) {
    maxPrice = Number(dollarPrice[1].replace(/,/g, ""));
  }

  // 5. Beds / Baths / Feature Tags
  let minBeds: number | undefined;
  let minBaths: number | undefined;
  const slashSpec = text.match(/\b([2-6])\s*\/\s*([1-5])\+?\b/);
  const bedWord = text.match(/\b([1-6])(?:\s*-\s*[2-6])?\s*(?:bed|beds|bedroom|bedrooms|br)\b/i);
  const bathWord = text.match(/\b([1-5])\s*(?:bath|baths|ba)\b/i);

  if (slashSpec) {
    minBeds = Number(slashSpec[1]);
    minBaths = Number(slashSpec[2]);
  } else {
    if (bedWord) minBeds = Number(bedWord[1]);
    if (bathWord) minBaths = Number(bathWord[1]);
  }

  const sortCheapest = /\b(cheapest|lowest|bargain|under\s+150|fixer)\b/i.test(lower);
  const keywords: string[] = [];
  if (/\bfixer\s*[-]?\s*upper/i.test(lower)) keywords.push("Fixer-Upper");
  if (/\bno\s+hoa\b/i.test(lower)) keywords.push("No HOA");
  if (/\b(?:land|acre|acres|lot|barndo)\b/i.test(lower)) keywords.push("Land / Acreage");
  if (/\b(?:rancher|1\s+level|one\s+level|single\s+story)\b/i.test(lower)) keywords.push("1-Level Ranch");
  if (/\bbasement\b/i.test(lower)) keywords.push("Basement");
  if (/\bfireplace|wood\s*stove\b/i.test(lower)) keywords.push("Fireplace");
  if (/\bva\b|pre-?approved/i.test(lower)) keywords.push("Pre-Approved");

  return {
    role,
    towns: Array.from(new Set(matchedTowns)),
    zipCodes: Array.from(mappedZips).slice(0, 8),
    maxPrice: maxPrice && maxPrice >= 15000 ? maxPrice : undefined,
    minBeds,
    minBaths,
    sortCheapest,
    keywords,
  };
}

export interface DripPropertyMatch {
  id: string;
  mlsNumber: string;
  address: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  imageUrl: string;
  listingUrl: string;
  dataSourceId?: number;
  propertyType?: string;
  daysOnMarket?: number;
}

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

async function verifyRedfinCoverPhoto(
  mls: string,
  ds: number,
  initialUrl: string
): Promise<string> {
  const candidates: string[] = [];
  if (initialUrl) candidates.push(initialUrl);
  if (mls && mls.length >= 3) {
    const sub = mls.slice(-3);
    for (const suffix of ["_0.jpg", "_0_0.jpg", "_1_0.jpg", "_1.jpg"]) {
      const u = `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${sub}/${mls}${suffix}`;
      if (!candidates.includes(u)) candidates.push(u);
    }
  }
  for (const url of candidates) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1600);
      const r = await fetch(url, {
        method: "HEAD",
        signal: ctrl.signal,
        headers: { "User-Agent": MOBILE_UA },
      });
      clearTimeout(t);
      if (r.ok) return url;
    } catch {}
  }
  return "";
}

async function resolveRedfinRegionAndPoly(locQuery: string): Promise<{
  regionId?: string;
  regionType?: string;
  poly?: string;
} | null> {
  const clean = locQuery.trim();
  const isZip = /^\d{5}$/.test(clean);

  const [autoJson, zippoJson] = await Promise.all([
    fetch(
      `https://www.redfin.com/stingray/do/location-autocomplete?location=${encodeURIComponent(
        clean
      )}&start=0&count=10&v=2`,
      {
        headers: {
          "User-Agent": MOBILE_UA,
          Accept: "*/*",
          Referer: "https://www.redfin.com/",
        },
        cache: "no-store",
      }
    )
      .then(async (r) => {
        if (!r.ok) return null;
        const txt = (await r.text()).replace(/^\{\}&&/, "");
        return JSON.parse(txt);
      })
      .catch(() => null),
    isZip
      ? fetch(`https://api.zippopotam.us/us/${clean}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const allRows: any[] = [
    ...(autoJson?.payload?.exactMatch ? [autoJson.payload.exactMatch] : []),
    ...((autoJson?.payload?.sections || []).flatMap((s: any) => s?.rows || [])),
  ];

  const cityName = !isZip ? clean.split(",")[0]?.trim() || "" : "";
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
  }

  let poly: string | undefined;
  if (zippoJson?.places?.[0]) {
    const lat = Number(zippoJson.places[0].latitude);
    const lng = Number(zippoJson.places[0].longitude);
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
        }
      }
    } catch {}
  }

  if (!regionId && !poly) return null;
  return { regionId, regionType, poly };
}

async function fetchLiveLocationFromRedfinGis(
  locationQuery: string,
  wantLand = false
): Promise<DripPropertyMatch[]> {
  try {
    const cleanQuery = String(locationQuery || "").trim();
    if (!cleanQuery) return [];
    const isZip = /^\d{5}$/.test(cleanQuery);

    const resolved = await resolveRedfinRegionAndPoly(cleanQuery);
    if (!resolved) return [];

    // Exclude vacant land (uipt=5) unless the buyer specifically asked for land
    const uipt = wantLand ? "1,2,3,4,5,6" : "1,2,3,4,6";
    const urls: string[] = [];

    if (resolved.regionId) {
      urls.push(
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=120&ord=redfin-recommended-asc&page_number=1&region_id=${encodeURIComponent(
          resolved.regionId
        )}&region_type=${encodeURIComponent(
          resolved.regionType || (isZip ? "2" : "6")
        )}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8`
      );
    }
    if (resolved.poly) {
      urls.push(
        `https://www.redfin.com/stingray/api/gis?al=1&num_homes=120&ord=days-on-redfin-asc&page_number=1&user_poly=${encodeURIComponent(
          resolved.poly
        )}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8`
      );
    }

    const rawHomes: any[] = [];
    for (const gisUrl of urls) {
      const r = await fetch(gisUrl, {
        headers: {
          "User-Agent": MOBILE_UA,
          Accept: "*/*",
          Referer: "https://www.redfin.com/",
        },
        cache: "no-store",
      }).catch(() => null);
      if (!r || !r.ok) continue;
      const rawText = await r.text();
      try {
        const parsed = JSON.parse(rawText.replace(/^\{\}&&/, ""));
        const homes: any[] = parsed?.payload?.homes || [];
        rawHomes.push(...homes);
        if (rawHomes.length >= 20) break;
      } catch {}
    }

    const results: DripPropertyMatch[] = [];
    const seen = new Set<string>();

    for (const h of rawHomes) {
      const street = String(h?.streetLine?.value || h?.streetLine || "").trim();
      if (
        !street ||
        !/^\d+\s+/.test(street) ||
        /^0+\s+|\btbd\b|\bplan\b|\blot\s+\d/i.test(street)
      ) {
        continue;
      }

      const city = String(h?.city || "").trim();
      const state = String(h?.state || "").trim();
      const homeZip = String(h?.zip || (isZip ? cleanQuery : "")).trim();
      if (isZip && homeZip && homeZip !== cleanQuery) continue;

      const price = Number(h?.price?.value ?? h?.price ?? 0);
      if (!price || price < (wantLand ? 10000 : 25000)) continue;

      const beds = Number(h?.beds ?? 0);
      const baths = Number(h?.baths ?? 0);
      const sqft = Number(h?.sqFt?.value ?? h?.sqFt ?? 0);
      if (!wantLand && beds < 1) continue;

      const dedupeKey = `${street.toLowerCase()}|${homeZip}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const mls = String(h?.mlsId?.value || h?.mlsId || h?.listingId || "").trim();
      const ds = Number(h?.dataSourceId || 149);
      const propId = String(h?.propertyId || h?.listingId || mls || `${street}-${homeZip}`);

      const relUrl = String(h?.url || "").trim();
      const fullAddress = [street, city, [state, homeZip].filter(Boolean).join(" ")]
        .filter(Boolean)
        .join(", ");
      const listingUrl = relUrl
        ? relUrl.startsWith("http")
          ? relUrl
          : `https://www.redfin.com${relUrl}`
        : `https://www.google.com/search?q=${encodeURIComponent(fullAddress + " real estate")}`;

      let imageUrl = "";
      const photoKey = Array.isArray(h?.photos?.value)
        ? h.photos.value[0]
        : typeof h?.photos?.value === "string"
        ? h.photos.value.split(",")[0]
        : "";

      if (photoKey && photoKey.includes(":")) {
        const parts = photoKey.split(":");
        const sub = mls.slice(-3);
        imageUrl = `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${sub}/${mls}_${parts[0]}.jpg`;
      } else if (mls.length >= 3) {
        const sub = mls.slice(-3);
        imageUrl = `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${sub}/${mls}_0.jpg`;
      }

      results.push({
        id: propId,
        mlsNumber: mls,
        address: fullAddress,
        street,
        city,
        state,
        zipCode: homeZip,
        price,
        beds,
        baths,
        sqft,
        imageUrl,
        listingUrl,
        dataSourceId: ds,
        daysOnMarket: Number(h?.dom?.value ?? h?.timeOnRedfin?.value ?? 0) || undefined,
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function pullLiveMatchesForZipDrip(params: {
  supabase?: any;
  tenantId?: string;
  zipCodes?: string[];
  cityStateQueries?: string[];
  maxPrice?: number;
  minBeds?: number;
  minBaths?: number;
  sortCheapest?: boolean;
  wantLand?: boolean;
  limit?: number;
}): Promise<DripPropertyMatch[]> {
  const {
    supabase,
    tenantId,
    zipCodes = [],
    cityStateQueries = [],
    maxPrice = 0,
    minBeds = 0,
    minBaths = 0,
    sortCheapest = false,
    wantLand = false,
    limit = 16,
  } = params;

  const cleanZips = Array.from(
    new Set(zipCodes.map((z) => String(z || "").trim()).filter((z) => /^\d{5}$/.test(z)))
  ).slice(0, 6);

  const cleanCityStates = Array.from(
    new Set(cityStateQueries.map((c) => String(c || "").trim()).filter((c) => c.length >= 3))
  ).slice(0, 4);

  const searchTargets = cleanZips.length > 0 ? cleanZips : cleanCityStates;

  const combined: DripPropertyMatch[] = [];
  const seenAddr = new Set<string>();

  if (supabase && tenantId) {
    const { data: ownRows } = await supabase
      .from("listings")
      .select("*")
      .eq("tenant_id", tenantId)
      .limit(100);

    for (const row of ownRows || []) {
      if (/sold|closed|under contract|pending/i.test(String(row.status || ""))) continue;
      const addr = String(row.address || "");
      const matchesZip = cleanZips.length > 0 && cleanZips.some((z) => addr.includes(z));
      const matchesCity =
        cleanCityStates.length > 0 &&
        cleanCityStates.some((cs) => addr.toLowerCase().includes(cs.split(",")[0].trim().toLowerCase()));
      if (searchTargets.length > 0 && !matchesZip && !matchesCity) continue;

      const price = Number(row.price || 0);
      if (maxPrice > 0 && price > maxPrice) continue;
      if (minBeds > 0 && Number(row.beds || 0) < minBeds) continue;
      const key = addr.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (seenAddr.has(key)) continue;
      seenAddr.add(key);

      combined.push({
        id: String(row.id),
        mlsNumber: String(row.mls_number || ""),
        address: addr,
        street: addr.split(",")[0] || addr,
        city: String(row.city || ""),
        state: String(row.state || ""),
        zipCode: cleanZips.find((z) => addr.includes(z)) || "",
        price,
        beds: Number(row.beds || 0),
        baths: Number(row.baths || 0),
        sqft: Number(row.sqft || 0),
        imageUrl: String(row.image_url || row.photos?.[0] || ""),
        listingUrl: String(
          row.source_url ||
            row.listing_url ||
            row.zillow_url ||
            `https://www.google.com/search?q=${encodeURIComponent(addr)}`
        ),
      });
    }
  }

  // Pull live nationwide inventory across all target ZIPs or City, State queries
  const batches = await Promise.all(
    searchTargets.map((target) => fetchLiveLocationFromRedfinGis(target, wantLand))
  );
  for (const batch of batches) {
    for (const item of batch) {
      if (maxPrice > 0 && item.price > maxPrice) continue;
      if (!wantLand && minBeds > 0 && item.beds < minBeds) continue;
      if (!wantLand && minBaths > 0 && item.baths < minBaths) continue;

      const key = item.address.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (seenAddr.has(key)) continue;
      seenAddr.add(key);
      combined.push(item);
    }
  }

  if (sortCheapest) {
    combined.sort((a, b) => a.price - b.price);
  } else {
    combined.sort((a, b) => b.beds - a.beds || a.price - b.price);
  }

  const topSlice = combined.slice(0, limit);
  await Promise.all(
    topSlice.map(async (item) => {
      if (item.mlsNumber) {
        item.imageUrl = await verifyRedfinCoverPhoto(
          item.mlsNumber,
          item.dataSourceId || 149,
          item.imageUrl
        );
      }
    })
  );
  return topSlice;
}