const PLACEHOLDER_BRAND_RE =
  /^(?:your\s+local\s+specialist|your\s+listing\s+specialist|operreach\s+real\s+estate|real\s+estate)$/i;

function isPlaceholderBrand(val?: string | null): boolean {
  const cleaned = String(val || "").trim();
  return !cleaned || PLACEHOLDER_BRAND_RE.test(cleaned);
}

export function formatDashedPhone(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    return `${digits.slice(1, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return String(raw || "").trim();
}

export function formatAgentBrandFooter(params: {
  agentName?: string | null;
  brokerageName?: string | null;
  phone?: string | null;
}): string {
  const agent = isPlaceholderBrand(params.agentName)
    ? ""
    : String(params.agentName || "").trim();
  const brokerage = isPlaceholderBrand(params.brokerageName)
    ? ""
    : String(params.brokerageName || "").trim();
  const dashed = formatDashedPhone(params.phone);
  const nameAndBrok = [agent, brokerage].filter(Boolean).join(" \u2022 ");
  const phoneBit = dashed ? `\uD83D\uDCDE ${dashed}` : "";
  return [nameAndBrok, phoneBit].filter(Boolean).join(" \u2022 ");
}

export function sanitizeSocialCaption(raw?: string | null): string {
  let text = String(raw || "");

  // Strip leaked placeholder branding lines
  text = text
    .replace(
      /\s*(?:Listed\/Marketed|Marketed|Listed)\s+by\s+Your\s+Local\s+Specialist(?:\s*[\u2022\-\|,]+\s*OperReach\s+Real\s+Estate)?\.?/gi,
      ""
    )
    .replace(
      /\s*Your\s+Local\s+Specialist(?:\s*[\u2022\-\|,]+\s*OperReach\s+Real\s+Estate)?\.?/gi,
      ""
    )
    .replace(/\s*[\u2022\-\|,]?\s*OperReach\s+Real\s+Estate\.?/gi, "");
  text = text.replace(/[ \t]*(?:Listed\/Marketed|Marketed)\s+by\s*\.?(?=[ \t]*(?:\n|$))/gi, "");

  // Remove trailing punctuation glued onto URLs so links stay clickable
  text = text.replace(/(https?:\/\/[^\s"'<>]+?)[.,;:!?]+(?=\s|$)/gi, "$1");

  // Break inline CTA phrases + links out onto their own spaced line
  text = text.replace(
    /[ \t]+(Explore more here:|Tap for all photos[^:\n]*:|See full details here:|View all photos[^:\n]*:|Check it out here:)\s*(https?:\/\/\S+)/gi,
    "\n\n\uD83D\uDC49 $1\n$2"
  );

  // Clean up excessive spacing
  text = text
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

export function extractListingCourtesyLine(
  listing: any,
  ownBrokerage?: string | null
): string | null {
  if (!listing) return null;

  // 1. Explicit courtesy text inside description/remarks/notes
  const textFields = [
    listing.courtesy_text,
    listing.mls_attribution,
    listing.description,
    listing.remarks,
    listing.public_remarks,
    listing.notes,
  ];
  for (const tf of textFields) {
    const str = String(tf || "");
    const match = str.match(
      /Listing courtesy of\s+([^\n.]+(?:\.\s*(?:Inc|LLC|Co|Corp))?)/i
    );
    if (match?.[1]?.trim()) {
      const cleaned = match[1].trim().replace(/\.$/, "");
      if (!isPlaceholderBrand(cleaned)) {
        return `Listing courtesy of ${cleaned}`;
      }
    }
  }

  // 2. Explicit courtesy columns on the listing row
  const explicitCourtesy = String(
    listing.courtesy_of ||
      listing.listing_courtesy_of ||
      listing.listing_courtesy ||
      listing.courtesy_brokerage ||
      listing.listing_office_name ||
      listing.mls_office_name ||
      listing.listing_brokerage ||
      listing.qualification_data?.courtesy_of ||
      ""
  ).trim();

  if (explicitCourtesy && !isPlaceholderBrand(explicitCourtesy)) {
    if (/^listing courtesy of/i.test(explicitCourtesy)) {
      return explicitCourtesy.replace(/\.$/, "");
    }
    return `Listing courtesy of ${explicitCourtesy.replace(/\.$/, "")}`;
  }

  // 3. Boolean courtesy flag or courtesy_ uploaded photo filename
  const isCourtesyFlag =
    Boolean(listing.is_courtesy) ||
    Boolean(listing.is_courtesy_listing) ||
    /\/courtesy_/i.test(String(listing.image_url || ""));

  if (isCourtesyFlag) {
    const safeOwn = isPlaceholderBrand(ownBrokerage) ? "" : ownBrokerage;
    const listingAgentOrOffice = String(
      listing.listing_agent_brokerage ||
        listing.brokerage_name ||
        listing.office_name ||
        safeOwn ||
        ""
    ).trim();
    if (listingAgentOrOffice && !isPlaceholderBrand(listingAgentOrOffice)) {
      return `Listing courtesy of ${listingAgentOrOffice}`;
    }
  }

  return null;
}

export function extractEngagingListingSnippet(
  listing: any,
  maxChars = 190
): string {
  const raw = String(
    listing?.description || listing?.public_remarks || listing?.remarks || ""
  )
    .replace(/Listing courtesy of[^\n]+/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!raw || raw.length < 15) {
    return "Bright open living spaces, standout curb appeal, and a layout built for effortless everyday living.";
  }
  if (raw.length <= maxChars) return raw;

  const clipped = raw.slice(0, maxChars);
  const sentenceEnd = Math.max(
    clipped.lastIndexOf(". "),
    clipped.lastIndexOf("! ")
  );
  if (sentenceEnd > 70) {
    return clipped.slice(0, sentenceEnd + 1).trim();
  }
  const lastSpace = clipped.lastIndexOf(" ");
  return `${(lastSpace > 60 ? clipped.slice(0, lastSpace) : clipped).trim()}...`;
}

export function buildEngagingAutoListingCaption(params: {
  listing: any;
  captureUrl: string;
  agentName?: string | null;
  brokerageName?: string | null;
  phone?: string | null;
}): string {
  const { listing, captureUrl, agentName, brokerageName, phone } = params;
  const address = String(listing?.address || "Featured Local Home").trim();
  const priceStr = listing?.price
    ? `$${Number(listing.price).toLocaleString()}`
    : "";
  const specs = [
    listing?.beds ? `\uD83D\uDECF\uFE0F ${listing.beds} Beds` : "",
    listing?.baths ? `\uD83D\uDEC1 ${listing.baths} Baths` : "",
    listing?.sqft
      ? `\uD83D\uDCD0 ${Number(listing.sqft).toLocaleString()} SqFt`
      : "",
  ]
    .filter(Boolean)
    .join("  \u2022  ");

  const snippet = extractEngagingListingSnippet(listing, 195);
  const brandLine = formatAgentBrandFooter({ agentName, brokerageName, phone });
  const courtesyLine = extractListingCourtesyLine(listing, brokerageName);

  const cityMatch = address.match(/,\s*([^,]+),\s*[A-Z]{2}/);
  const cityClean = cityMatch?.[1]?.replace(/[^A-Za-z0-9]/g, "") || "Local";

  return [
    `\uD83C\uDFE1\u2728 Take a look inside ${address}${
      priceStr ? ` \u2014 Offered at ${priceStr}!` : "!"
    }`,
    specs ? `${specs}` : "",
    "",
    `${snippet}`,
    "",
    `\uD83D\uDC49 Tap for all photos, full details & private tour times:`,
    `${captureUrl}`,
    "",
    brandLine ? `${brandLine}` : "",
    courtesyLine ? `${courtesyLine}` : "",
    `#RealEstate #${cityClean}Homes #HomeTour #JustListed #HouseHunting`,
  ]
    .filter((line, idx, arr) => {
      if (line !== "") return true;
      return arr[idx - 1] !== "" && idx > 0 && idx < arr.length - 1;
    })
    .join("\n");
}