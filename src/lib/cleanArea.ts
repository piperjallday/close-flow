const NE_FL_CITIES =
  /\b(jacksonville|st\.?\s*augustine|palatka|daytona|gainesville|starke|orange\s*park|palm\s*coast|middleburg|fleming\s*island|ponte\s*vedra|fernandina|yulee|green\s*cove|macclenny|lake\s*city|ocala)\b/i;

export function cleanHumanAreaName(raw: unknown, fallback = ""): string {
  const str = typeof raw === "string" ? raw.trim() : "";
  if (!str || /^(your area|your neighborhood|local area|null|undefined)$/i.test(str)) {
    return fallback;
  }

  // Split multi-location targeting strings (•, |, ;, or repeated "United States")
  const parts = str
    .split(/\s*(?:•|\||;|\/|\n)\s*|\s*,\s*United States\s*,?\s*/i)
    .map((segment) =>
      segment
        .replace(/,?\s*United States\b/gi, "")
        .replace(/,?\s*USA\b/gi, "")
        .replace(/,?\s*(?:Florida|FL|Georgia|GA)\b/gi, "")
        .replace(/\bSt\s+Augustine\b/gi, "St. Augustine")
        .replace(/\s+/g, " ")
        .replace(/^[,\s-]+|[,\s-]+$/g, "")
        .trim()
    )
    .filter((s) => s.length > 1 && !/^(fl|florida|usa|united states)$/i.test(s));

  const unique = Array.from(new Set(parts));
  if (unique.length === 0) return fallback;
  if (unique.length === 1) return unique[0].slice(0, 48);
  if (unique.length === 2) return `${unique[0]} & ${unique[1]}`;

  if (unique.some((c) => NE_FL_CITIES.test(c))) {
    return "Northeast Florida";
  }
  return `the ${unique[0]} & ${unique[1]} area`;
}