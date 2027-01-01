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
  cityStateQueries: string[];
  maxPrice?: number;
  minBeds?: number;
  minBaths?: number;
  sortCheapest?: boolean;
  wantLand: boolean;
  keywords: string[];
  /** True when the text mentions intent, a place, a budget, beds/baths, or a property type. */
  hasSignal: boolean;
}

export const US_STATE_CODES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA","HI","ID","IL","IN","IA",
  "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM",
  "NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA",
  "WV","WI","WY",
] as const;

/** Area-code -> state hint, used only to disambiguate a city named without a state. */
const AREA_CODE_STATE: Record<string, string> = {
  "205":"AL","251":"AL","256":"AL","334":"AL","938":"AL","907":"AK","480":"AZ","520":"AZ","602":"AZ","623":"AZ","928":"AZ",
  "479":"AR","501":"AR","870":"AR","209":"CA","213":"CA","310":"CA","323":"CA","408":"CA","415":"CA","424":"CA","442":"CA",
  "510":"CA","530":"CA","559":"CA","562":"CA","619":"CA","626":"CA","650":"CA","657":"CA","661":"CA","669":"CA","707":"CA",
  "714":"CA","747":"CA","760":"CA","805":"CA","818":"CA","831":"CA","858":"CA","909":"CA","916":"CA","925":"CA","949":"CA","951":"CA",
  "303":"CO","719":"CO","720":"CO","970":"CO","203":"CT","475":"CT","860":"CT","959":"CT","302":"DE","202":"DC",
  "239":"FL","305":"FL","321":"FL","352":"FL","386":"FL","407":"FL","448":"FL","561":"FL","689":"FL","727":"FL","754":"FL",
  "772":"FL","786":"FL","813":"FL","850":"FL","863":"FL","904":"FL","941":"FL","954":"FL",
  "229":"GA","404":"GA","470":"GA","478":"GA","678":"GA","706":"GA","762":"GA","770":"GA","912":"GA","808":"HI",
  "208":"ID","986":"ID","217":"IL","224":"IL","309":"IL","312":"IL","331":"IL","618":"IL","630":"IL","708":"IL","773":"IL","779":"IL","815":"IL","847":"IL","872":"IL",
  "219":"IN","260":"IN","317":"IN","463":"IN","574":"IN","765":"IN","812":"IN","930":"IN","319":"IA","515":"IA","563":"IA","641":"IA","712":"IA",
  "316":"KS","620":"KS","785":"KS","913":"KS","270":"KY","364":"KY","502":"KY","606":"KY","859":"KY",
  "225":"LA","318":"LA","337":"LA","504":"LA","985":"LA","207":"ME","240":"MD","301":"MD","410":"MD","443":"MD","667":"MD",
  "339":"MA","351":"MA","413":"MA","508":"MA","617":"MA","774":"MA","781":"MA","857":"MA","978":"MA",
  "231":"MI","248":"MI","269":"MI","313":"MI","517":"MI","586":"MI","616":"MI","734":"MI","810":"MI","906":"MI","947":"MI","989":"MI",
  "218":"MN","320":"MN","507":"MN","612":"MN","651":"MN","763":"MN","952":"MN","228":"MS","601":"MS","662":"MS","769":"MS",
  "314":"MO","417":"MO","573":"MO","636":"MO","660":"MO","816":"MO","406":"MT","308":"NE","402":"NE","531":"NE",
  "702":"NV","725":"NV","775":"NV","603":"NH","201":"NJ","551":"NJ","609":"NJ","640":"NJ","732":"NJ","848":"NJ","856":"NJ","862":"NJ","908":"NJ","973":"NJ",
  "505":"NM","575":"NM","212":"NY","315":"NY","347":"NY","516":"NY","518":"NY","585":"NY","607":"NY","631":"NY","646":"NY","716":"NY","718":"NY","845":"NY","914":"NY","917":"NY","929":"NY","934":"NY",
  "252":"NC","336":"NC","704":"NC","743":"NC","828":"NC","910":"NC","919":"NC","980":"NC","984":"NC",
  "701":"ND","216":"OH","220":"OH","234":"OH","283":"OH","326":"OH","330":"OH","380":"OH","419":"OH","440":"OH","513":"OH","567":"OH","614":"OH","740":"OH","937":"OH",
  "405":"OK","539":"OK","580":"OK","918":"OK","458":"OR","503":"OR","541":"OR","971":"OR",
  "215":"PA","223":"PA","267":"PA","272":"PA","412":"PA","445":"PA","484":"PA","570":"PA","582":"PA","610":"PA","717":"PA","724":"PA","814":"PA","878":"PA",
  "401":"RI","803":"SC","839":"SC","843":"SC","854":"SC","864":"SC","605":"SD",
  "423":"TN","615":"TN","629":"TN","731":"TN","865":"TN","901":"TN","931":"TN",
  "210":"TX","214":"TX","254":"TX","281":"TX","325":"TX","346":"TX","361":"TX","409":"TX","430":"TX","432":"TX","469":"TX","512":"TX","682":"TX","713":"TX","726":"TX","737":"TX","806":"TX","817":"TX","830":"TX","832":"TX","903":"TX","915":"TX","936":"TX","940":"TX","956":"TX","972":"TX","979":"TX",
  "385":"UT","435":"UT","801":"UT","802":"VT","276":"VA","434":"VA","540":"VA","571":"VA","703":"VA","757":"VA","804":"VA",
  "206":"WA","253":"WA","360":"WA","425":"WA","509":"WA","564":"WA","304":"WV","681":"WV",
  "262":"WI","414":"WI","534":"WI","608":"WI","715":"WI","920":"WI","307":"WY",
};

export function stateHintFromPhone(phone?: string | null): string | undefined {
  const digits = String(phone || "").replace(/\D/g, "");
  const ten = digits.length >= 10 ? digits.slice(-10) : "";
  return ten ? AREA_CODE_STATE[ten.slice(0, 3)] : undefined;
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
    /\b(looking\s+to\s+buy|want\s+to\s+buy|buy\s+for\s+myself|buying\s+a\s+(?:home|house|condo|townhome|lot|land)|homes\s+for\s+sale|fresh\s+listings|looking\s+at\s+properties|looking\s+for\s+(?:a\s+)?(?:home|house|condo|townhome|land|lot|acreage|property|rancher|fixer)|searching\s+for\s+(?:a\s+)?(?:home|house|land|lot|property)|in\s+the\s+market|house\s+hunt|what\s+you\s+got|send\s+me\s+(?:pictures|photos|listings|homes)|fixer\s*[-]?\s*upper|cheapest\s+\d|pre-?approved|va\s+loan|new\s+construction\s+loan|need\s+a\s+lender|schedule\s+a\s+(?:tour|showing)|\b\d\s*[-/]\s*\d\+?\s*(?:bed|bath|with\s+no\s+hoa)?|\b\d+\s*(?:bed|beds|bedroom|bedrooms|bath|baths)\b|brick\s+1\s+level|rancher|half\s+acre|acreage|barndo|budget)\b/i.test(
      text
    );

  let role: ParsedSmsLeadProfile["role"] = null;
  if (mentionsBoth || (mentionsSelling && mentionsBuying)) role = "Buyer & Seller";
  else if (mentionsInvestor) role = "Investor";
  else if (mentionsBuying) role = "Buyer";
  else if (mentionsSelling) role = "Seller";

  // 2. Extract explicit 5-digit ZIP codes (ignore street numbers unless 5-digit FL/WV/US zip)
  const explicitZips = new Set<string>();
  const zipRegex = /\b(\d{5})(?:-\d{4})?\b/g;
  let zm: RegExpExecArray | null;
  while ((zm = zipRegex.exec(text)) !== null) {
    // A bare 5-digit number in a price context ("under 30000", "$35000") is a budget, not a ZIP.
    const before = text.slice(Math.max(0, zm.index - 16), zm.index).toLowerCase().trimEnd();
    const after = text.slice(zm.index + zm[0].length, zm.index + zm[0].length + 10).toLowerCase();
    if (/(?:\$|under|below|budget|max|up to|around|about)\s*$/.test(before)) continue;
    if (/^\s*(?:dollars|k\b)/.test(after)) continue;
    explicitZips.add(zm[1]);
  }

  // Explicit "City, ST" anywhere in the US
  const cityStateQueries = new Set<string>();
  const cityStateRegex = new RegExp(
    `\\b([A-Z][a-zA-Z.'-]+(?:\\s+[A-Z][a-zA-Z.'-]+){0,3}),\\s*(${US_STATE_CODES.join("|")})\\b`,
    "g"
  );
  let cm: RegExpExecArray | null;
  while ((cm = cityStateRegex.exec(text)) !== null) {
    const city = cm[1].replace(/^(?:in|near|around|to|from)\s+/i, "").trim();
    if (city.length >= 2) cityStateQueries.add(`${city}, ${cm[2].toUpperCase()}`);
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
  if (/\bcondo\b/i.test(lower)) keywords.push("Condo");
  if (/\btownhome|townhouse\b/i.test(lower)) keywords.push("Townhome");
  if (/\bmanufactured|mobile\s+home\b/i.test(lower)) keywords.push("Manufactured");
  if (/\bduplex|multifamily|multi-family|triplex|fourplex\b/i.test(lower)) keywords.push("Multi-Family");
  if (/\bnew\s+construction\b/i.test(lower)) keywords.push("New Construction");
  if (/\bpool\b/i.test(lower)) keywords.push("Pool");
  if (/\bgarage\b/i.test(lower)) keywords.push("Garage");

  const wantLand = /\b(?:land|acreage|acres?|lot|lots|barndo|vacant)\b/i.test(lower);
  const resolvedMaxPrice = maxPrice && maxPrice >= 5000 ? maxPrice : undefined;
  const hasSignal = Boolean(
    role ||
      matchedTowns.length > 0 ||
      mappedZips.size > 0 ||
      cityStateQueries.size > 0 ||
      resolvedMaxPrice ||
      minBeds ||
      minBaths ||
      keywords.length > 0
  );

  return {
    role,
    towns: Array.from(new Set(matchedTowns)),
    zipCodes: Array.from(mappedZips).slice(0, 8),
    cityStateQueries: Array.from(cityStateQueries).slice(0, 4),
    maxPrice: resolvedMaxPrice,
    minBeds: wantLand ? undefined : minBeds,
    minBaths: wantLand ? undefined : minBaths,
    sortCheapest,
    wantLand,
    keywords,
    hasSignal,
  };
}


const PLACE_STOP_WORDS = new Set([
  "the","a","an","my","our","your","this","that","next","few","person","cash","va",
  "fha","good","great","new","price","range","market","town","area","county",
]);

function extractPlaceCandidates(text: string): string[] {
  const out: string[] = [];
  const re =
    /\b(?:in|near|around|moving to|relocating to|looking in|searching in|focused on|live in|living in)\s+([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,2})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const words = m[1].trim().split(/\s+/).filter((w) => !PLACE_STOP_WORDS.has(w.toLowerCase()));
    // Drop trailing state code / filler words captured after the city name.
    while (words.length > 1 && /^(?:FL|Florida|area|county)$/i.test(words[words.length - 1])) words.pop();
    const city = words.join(" ").trim();
    if (city.length >= 3 && !/^(?:person|the|a few|no rush)$/i.test(city)) out.push(city);
  }
  return Array.from(new Set(out)).slice(0, 3);
}

async function zippopotamCityZips(city: string, state: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://api.zippopotam.us/us/${state.toLowerCase()}/${encodeURIComponent(city)}`,
      { cache: "no-store" }
    );
    if (!res.ok) return [];
    const json = await res.json().catch(() => null);
    const zips = (json?.places || [])
      .map((pl: any) => String(pl?.["post code"] || "").trim())
      .filter((z: string) => /^\d{5}$/.test(z));
    return Array.from(new Set<string>(zips)).slice(0, 4);
  } catch {
    return [];
  }
}

async function nominatimCity(
  city: string,
  stateHint?: string
): Promise<{ city: string; state?: string; zip?: string } | null> {
  try {
    const q = stateHint ? `${city}, ${stateHint}` : city;
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&addressdetails=1&q=${encodeURIComponent(q)}`,
      { headers: { "User-Agent": "OperReach-CRM/1.0" }, cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = await res.json().catch(() => []);
    const hit = Array.isArray(json) ? json[0] : null;
    if (!hit) return null;
    const addr = hit.address || {};
    const resolvedCity = String(addr.city || addr.town || addr.village || addr.hamlet || city).trim();
    const stateCode = String(addr["ISO3166-2-lvl4"] || "").split("-")[1]?.toUpperCase();
    const zip = String(addr.postcode || "").trim();
    return {
      city: resolvedCity,
      state: stateCode && (US_STATE_CODES as readonly string[]).includes(stateCode) ? stateCode : stateHint,
      zip: /^\d{5}$/.test(zip) ? zip : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Nationwide enrichment: resolves any US city/town the local cache does not know
 * via zippopotam.us (city+state) or OpenStreetMap Nominatim (countrycodes=us),
 * using the lead/workspace area code as the state hint when no state was given.
 */
export async function enrichLeadProfile(
  fullText: string,
  opts: { stateHint?: string; phone?: string | null } = {}
): Promise<ParsedSmsLeadProfile> {
  const profile = analyzeTextForLeadProfile(fullText);
  const stateHint = (opts.stateHint || stateHintFromPhone(opts.phone) || "").toUpperCase() || undefined;
  const towns = new Set(profile.towns);
  const zips = new Set(profile.zipCodes);
  const cityStates = new Set(profile.cityStateQueries);

  // Resolve explicit "City, ST" queries to ZIPs too (city matching still applies).
  for (const cs of Array.from(cityStates)) {
    const [city, st] = cs.split(",").map((x) => x.trim());
    if (city && st && !towns.has(city)) {
      const found = await zippopotamCityZips(city, st);
      found.forEach((z) => zips.add(z));
      towns.add(city);
    }
  }

  // Resolve bare place mentions ("looking in Boise") not in the local cache.
  const knownLower = new Set(Array.from(towns).map((t) => t.toLowerCase()));
  for (const candidate of extractPlaceCandidates(String(fullText || ""))) {
    if (knownLower.has(candidate.toLowerCase())) continue;
    if (Array.from(cityStates).some((cs) => cs.toLowerCase().startsWith(candidate.toLowerCase()))) continue;
    let resolved: { city: string; state?: string; zip?: string } | null = null;
    if (stateHint) {
      const found = await zippopotamCityZips(candidate, stateHint);
      if (found.length > 0) {
        found.forEach((z) => zips.add(z));
        resolved = { city: candidate, state: stateHint };
      }
    }
    if (!resolved) {
      resolved = await nominatimCity(candidate, stateHint);
      if (resolved?.zip) zips.add(resolved.zip);
      if (resolved?.state && resolved.city) {
        const found = await zippopotamCityZips(resolved.city, resolved.state);
        found.forEach((z) => zips.add(z));
      }
    }
    if (resolved) {
      towns.add(resolved.city);
      if (resolved.state) cityStates.add(`${resolved.city}, ${resolved.state}`);
    }
  }

  const zipCodes = Array.from(zips).slice(0, 8);
  const cityStateQueries = Array.from(cityStates).slice(0, 4);
  return {
    ...profile,
    towns: Array.from(towns),
    zipCodes,
    cityStateQueries,
    hasSignal:
      profile.hasSignal || zipCodes.length > 0 || cityStateQueries.length > 0 || towns.size > 0,
  };
}

/** Role to store: never leave a lead Unclassified when they mentioned intent/place/budget/type. */
export function resolveLeadRole(
  profile: ParsedSmsLeadProfile,
  existingRole?: string | null
): string | null {
  if (profile.role) return profile.role;
  if (existingRole && existingRole !== "Unclassified") return existingRole;
  return profile.hasSignal ? "Buyer" : null;
}

export function isLandDrip(zd: Record<string, any> | null | undefined): boolean {
  if (!zd) return false;
  if (typeof zd.wantLand === "boolean") return zd.wantLand;
  return (Array.isArray(zd.keywords) ? zd.keywords : []).some((k: string) =>
    /land|acreage|lot|barndo/i.test(String(k))
  );
}

/** Merge a parsed profile into qualification_data.zip_drip (auto-enrollment). */
export function mergeZipDripEnrollment(
  existing: Record<string, any> | null | undefined,
  profile: ParsedSmsLeadProfile
): Record<string, any> {
  const prev = existing || {};
  const union = (a: any, b: string[], cap: number) =>
    Array.from(new Set([...(Array.isArray(a) ? a.map(String) : []), ...b])).slice(0, cap);
  const keywords = union(prev.keywords, profile.keywords, 12);
  const wantLand = profile.wantLand || isLandDrip(prev);
  if (wantLand && !keywords.some((k) => /land/i.test(k))) keywords.push("Land / Acreage");
  return {
    ...prev,
    enabled: true,
    confirmed: Boolean(prev.confirmed),
    towns: union(prev.towns, profile.towns, 8),
    zipCodes: union(prev.zipCodes, profile.zipCodes, 8),
    cityStateQueries: union(prev.cityStateQueries, profile.cityStateQueries, 4),
    maxPrice: profile.maxPrice || prev.maxPrice || null,
    minBeds: wantLand ? null : profile.minBeds || prev.minBeds || null,
    minBaths: wantLand ? null : profile.minBaths || prev.minBaths || null,
    sortCheapest: Boolean(profile.sortCheapest || prev.sortCheapest),
    wantLand,
    keywords,
    updatedAt: new Date().toISOString(),
  };
}

/** Plain-language reason a lead has 0 matches, naming the binding constraint. */
export function zeroMatchDiagnostic(zd: Record<string, any> | null | undefined): string {
  const drip = zd || {};
  const wantLand = isLandDrip(drip);
  const areas = [
    ...(Array.isArray(drip.zipCodes) ? drip.zipCodes : []),
    ...(Array.isArray(drip.cityStateQueries) ? drip.cityStateQueries : []),
  ].filter(Boolean);
  const areaText = areas.length > 0 ? areas.slice(0, 4).join(", ") : "the target area";
  const priceText = drip.maxPrice
    ? ` under $${Number(drip.maxPrice).toLocaleString()}`
    : "";
  const bedText =
    !wantLand && drip.minBeds ? ` with ${drip.minBeds}+ beds` : "";
  const kind = wantLand ? "land/lots" : "homes";
  const fix = wantLand
    ? "try toggling to Homes, raising the max price, or widening the area"
    : "try toggling Land / Lots, raising the max price, or widening the area";
  return `0 active ${kind}${priceText}${bedText} in ${areaText} — ${fix}.`;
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

async function resolveLocationPoly(locQuery: string, spanOverride?: number): Promise<string | null> {
  const clean = locQuery.trim();
  const isZip = /^\d{5}$/.test(clean);

  const makeBox = (lat: number, lng: number, span: number) => {
    const south = lat - span;
    const north = lat + span;
    const west = lng - span * 1.15;
    const east = lng + span * 1.15;
    return `${west.toFixed(5)} ${north.toFixed(5)},${east.toFixed(
      5
    )} ${north.toFixed(5)},${east.toFixed(5)} ${south.toFixed(
      5
    )},${west.toFixed(5)} ${south.toFixed(5)},${west.toFixed(
      5
    )} ${north.toFixed(5)}`;
  };

  if (isZip) {
    const zRes = await fetch(`https://api.zippopotam.us/us/${clean}`, {
      cache: "no-store",
    }).catch(() => null);
    if (zRes?.ok) {
      const zJson = await zRes.json().catch(() => null);
      const place = zJson?.places?.[0];
      if (place?.latitude && place?.longitude) {
        return makeBox(Number(place.latitude), Number(place.longitude), spanOverride ?? 0.045);
      }
    }
  } else {
    // Support "City, ST" anywhere in the US via Zippopotam first
    const parts = clean.split(",").map((s) => s.trim());
    if (parts.length >= 2 && /^[A-Za-z]{2}$/.test(parts[1])) {
      const citySlug = encodeURIComponent(parts[0]);
      const st = parts[1].toLowerCase();
      const zRes = await fetch(
        `https://api.zippopotam.us/us/${st}/${citySlug}`,
        { cache: "no-store" }
      ).catch(() => null);
      if (zRes?.ok) {
        const zJson = await zRes.json().catch(() => null);
        const place = zJson?.places?.[0];
        if (place?.latitude && place?.longitude) {
          return makeBox(Number(place.latitude), Number(place.longitude), spanOverride ?? 0.09);
        }
      }
    }

    // Fallback to OpenStreetMap Nominatim for unincorporated towns/neighborhoods
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(
        clean
      )}`,
      { headers: { "User-Agent": "OperReach-CRM/1.0" }, cache: "no-store" }
    ).catch(() => null);
    if (nomRes?.ok) {
      const nom = await nomRes.json().catch(() => []);
      if (nom?.[0]?.lat && nom?.[0]?.lon) {
        return makeBox(Number(nom[0].lat), Number(nom[0].lon), spanOverride ?? 0.09);
      }
    }
  }

  return null;
}

function buildRedfinPhotoUrl(mls: string, ds: number, photosVal: unknown): string {
  if (!mls || mls.length < 3) return "";
  const sub = mls.slice(-3);
  const rawValue =
    photosVal && typeof photosVal === "object" && !Array.isArray(photosVal)
      ? (photosVal as any).value ?? ""
      : photosVal;
  const raw = Array.isArray(rawValue)
    ? String(rawValue[0] || "")
    : String(rawValue || "").split(",")[0];

  // Redfin format is often "0-36:0" (range 0..36, version 0) -> use index 0
  if (raw && raw.includes(":")) {
    const [idxPart, verPart] = raw.split(":");
    const firstIdx = idxPart.split("-")[0]?.trim() || "0";
    const ver = verPart?.trim();
    if (ver && ver !== "0") {
      return `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${sub}/${mls}_${firstIdx}_${ver}.jpg`;
    }
    return `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${sub}/${mls}_${firstIdx}.jpg`;
  }
  return `https://ssl.cdn-redfin.com/photo/${ds}/bigphoto/${sub}/${mls}_0.jpg`;
}

async function fetchLiveLocationFromRedfinGis(
  locationQuery: string,
  opts: {
    wantLand?: boolean;
    maxPrice?: number;
    minBeds?: number;
    minBaths?: number;
    sortCheapest?: boolean;
  } = {}
): Promise<DripPropertyMatch[]> {
  try {
    const cleanQuery = String(locationQuery || "").trim();
    if (!cleanQuery) return [];
    const isZip = /^\d{5}$/.test(cleanQuery);

    // Very tight box first for a single ZIP: GIS snaps a small polygon to
    // that ZIP's region, while a larger box can snap to a neighboring region
    // and crowd the target ZIP out of the result cap entirely. Widen only if
    // the tight box returns nothing in the target area (rural ZIPs).
    const spans = isZip ? [0.012, 0.045, 0.09] : [0.045, 0.09, 0.14];
    for (const span of spans) {
      const results = await fetchRedfinGisBox(cleanQuery, isZip, span, opts);
      if (results.length > 0) return results;
    }
    return [];
  } catch {
    return [];
  }
}

async function fetchRedfinGisBox(
  cleanQuery: string,
  isZip: boolean,
  span: number,
  opts: {
    wantLand?: boolean;
    maxPrice?: number;
    minBeds?: number;
    minBaths?: number;
    sortCheapest?: boolean;
  }
): Promise<DripPropertyMatch[]> {
  try {
    const poly = await resolveLocationPoly(cleanQuery, span);
    if (!poly) return [];

    // Land buyers search land only (uipt=5); homes exclude land.
    const uipt = opts.wantLand ? "5" : "1,2,3,4,6";
    // Cheapest-first for land/budget searches so tight-budget matches are not
    // crowded out by newer, pricier listings (GIS ignores max_price/uipt here,
    // so price and property type are also filtered client-side below).
    const ord =
      opts.sortCheapest || opts.wantLand || (opts.maxPrice && opts.maxPrice > 0)
        ? "price-asc"
        : "days-on-redfin-asc";
    const filterParams = `${
      opts.maxPrice && opts.maxPrice > 0 ? `&max_price=${Math.round(opts.maxPrice)}` : ""
    }${
      !opts.wantLand && opts.minBeds && opts.minBeds > 0
        ? `&min_num_beds=${opts.minBeds}`
        : ""
    }${
      !opts.wantLand && opts.minBaths && opts.minBaths > 0
        ? `&min_num_baths=${opts.minBaths}`
        : ""
    }`;

    const gisUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=350&ord=${ord}&page_number=1&user_poly=${encodeURIComponent(
      poly
    )}&sf=1,2,3,5,6,7&status=9&uipt=${uipt}&v=8${filterParams}`;

    const r = await fetch(gisUrl, {
      headers: {
        "User-Agent": MOBILE_UA,
        Accept: "*/*",
        Referer: "https://www.redfin.com/",
      },
      cache: "no-store",
    }).catch(() => null);

    if (!r || !r.ok) return [];
    const rawText = await r.text();
    const parsed = JSON.parse(rawText.replace(/^\{\}&&/, ""));
    const homes: any[] = parsed?.payload?.homes || [];

    const exactZipResults: DripPropertyMatch[] = [];
    const nearbyResults: DripPropertyMatch[] = [];
    const seen = new Set<string>();

    for (const h of homes) {
      const street = String(h?.streetLine?.value || h?.streetLine || "").trim();
      if (opts.wantLand) {
        // Land is often listed as "0 County Rd", "Lot 5 ..." or with no street
        // number at all — only reject true placeholders with no location.
        if (/^tbd$/i.test(street) || (!street && !h?.city && !h?.zip)) continue;
      } else if (
        !street ||
        !/^\d+\s+/.test(street) ||
        /^0+\s+|\btbd\b|\bplan\b|\blot\s+\d/i.test(street)
      ) {
        continue;
      }

      const city = String(h?.city || "").trim();
      const state = String(h?.state || "").trim();
      const homeZip = String(h?.zip || (isZip ? cleanQuery : "")).trim();
      const price = Number(h?.price?.value ?? h?.price ?? 0);
      if (!price || price < (opts.wantLand ? 5000 : 25000)) continue;

      const beds = Number(h?.beds ?? 0);
      const baths = Number(h?.baths ?? 0);
      const sqft = Number(h?.sqFt?.value ?? h?.sqFt ?? 0);
      const propertyType = Number(h?.propertyType ?? 0);
      if (opts.wantLand) {
        // GIS ignores uipt on polygon searches: land is propertyType 8.
        if (propertyType !== 8 && beds > 0) continue;
      } else {
        if (beds < 1 || propertyType === 8) continue;
      }

      const dedupeKey = `${street.toLowerCase()}|${homeZip}|${String(
        h?.mlsId?.value || h?.mlsId || h?.listingId || h?.propertyId || ""
      )}`;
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

      const imageUrl = buildRedfinPhotoUrl(mls, ds, h?.photos?.value);

      const item: DripPropertyMatch = {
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
        propertyType: opts.wantLand ? "Land" : undefined,
        daysOnMarket: Number(h?.dom?.value ?? h?.timeOnRedfin?.value ?? 0) || undefined,
      };

      if (isZip) {
        if (homeZip === cleanQuery) exactZipResults.push(item);
        else nearbyResults.push(item);
      } else {
        // City/state query: match by city (and state when given), not strict ZIP,
        // so results in the named city are kept and neighboring towns are not.
        const [qCityRaw, qStateRaw] = cleanQuery.split(",").map((x) => x.trim());
        const norm = (v: string) =>
          v.toLowerCase().replace(/\bst\.?\b/g, "saint").replace(/[^a-z0-9]/g, "");
        const cityOk = !qCityRaw || norm(city) === norm(qCityRaw);
        const stateOk =
          !qStateRaw || !state || state.toUpperCase() === qStateRaw.toUpperCase();
        if (cityOk && stateOk) exactZipResults.push(item);
        else nearbyResults.push(item);
      }
    }

    // Strictly return only homes inside the requested ZIP code (never bleed neighboring ZIPs)
    return exactZipResults;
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
  const fallbackTargets = cleanZips.length > 0 ? cleanCityStates : [];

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

  let batches = await Promise.all(
    searchTargets.map((target) =>
      fetchLiveLocationFromRedfinGis(target, {
        wantLand,
        maxPrice,
        minBeds,
        minBaths,
        sortCheapest,
      })
    )
  );

  // ZIPs found nothing (rural/small ZIP): fall back to city/state matching.
  if (batches.every((b) => b.length === 0) && fallbackTargets.length > 0) {
    batches = await Promise.all(
      fallbackTargets.map((target) =>
        fetchLiveLocationFromRedfinGis(target, {
          wantLand,
          maxPrice,
          minBeds,
          minBaths,
          sortCheapest,
        })
      )
    );
  }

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

  return combined.slice(0, limit);
}