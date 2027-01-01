const PLACEHOLDER_BRAND_RE =
  /^(?:your\s+local\s+specialist|your\s+listing\s+specialist|operreach\s+real\s+estate|operreach\s+workspace|real\s+estate)$/i;

function isPlaceholderBrand(val?: string | null): boolean {
  const cleaned = String(val || "").trim();
  return !cleaned || PLACEHOLDER_BRAND_RE.test(cleaned);
}

function normalizeBrokerageKey(val?: string | null): string {
  return String(val || "")
    .toLowerCase()
    .replace(/listing\s+courtesy\s+of/gi, "")
    .replace(/\b(realty|real\s*estate|inc|llc|corp|co|company|group|team|the)\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

export function isSameBrokerage(
  candidate?: string | null,
  ownBrokerage?: string | null
): boolean {
  const a = normalizeBrokerageKey(candidate);
  const b = normalizeBrokerageKey(ownBrokerage);
  if (!a || !b || a.length < 4 || b.length < 4) return false;
  return a === b || a.includes(b) || b.includes(a);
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
  slogan?: string | null;
}): string {
  const agent = isPlaceholderBrand(params.agentName)
    ? ""
    : String(params.agentName || "").trim();
  const brokerage = isPlaceholderBrand(params.brokerageName)
    ? ""
    : String(params.brokerageName || "").trim();
  const dashed = formatDashedPhone(params.phone);
  const slogan = String(params.slogan || "").trim();

  const nameAndBrok = [agent, brokerage].filter(Boolean).join(" \u2022 ");
  const phoneBit = dashed ? `\uD83D\uDCDE ${dashed}` : "";
  const contactLine = [nameAndBrok, phoneBit].filter(Boolean).join(" \u2022 ");

  return [slogan, contactLine].filter(Boolean).join("\n");
}

export function sanitizeSocialCaption(
  raw?: string | null,
  ownBrokerage?: string | null
): string {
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
  text = text.replace(
    /[ \t]*(?:Listed\/Marketed|Marketed)\s+by\s*\.?(?=[ \t]*(?:\n|$))/gi,
    ""
  );

  // Strip accidental same-brokerage courtesy lines if present in raw caption
  if (ownBrokerage && !isPlaceholderBrand(ownBrokerage)) {
    text = text.replace(
      /^[ \t]*Listing courtesy of[ \t]+([^\n]+)$/gim,
      (fullMatch, capturedOffice) => {
        return isSameBrokerage(capturedOffice, ownBrokerage) ? "" : fullMatch;
      }
    );
  }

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

  const formatIfOutsideOffice = (rawCredit: string): string | null => {
    const cleaned = String(rawCredit || "")
      .replace(/^listing\s+courtesy\s+of\s+/i, "")
      .replace(/\.$/, "")
      .trim();
    if (!cleaned || isPlaceholderBrand(cleaned)) return null;
    // Never label listings from the agent's own brokerage office as courtesy listings
    if (isSameBrokerage(cleaned, ownBrokerage)) return null;
    return `Listing courtesy of ${cleaned}`;
  };

  // 1. Explicit courtesy columns on the listing row (highest priority)
  const explicitCandidates = [
    listing.courtesy_of,
    listing.listing_courtesy_of,
    listing.listing_courtesy,
    listing.courtesy_brokerage,
    listing.listing_office_name,
    listing.mls_office_name,
    listing.listing_brokerage,
    listing.listing_agent_brokerage,
    listing.office_name,
    listing.brokerage_name,
    listing.qualification_data?.courtesy_of,
    listing.qualification_data?.listing_brokerage,
    listing.qualification_data?.office_name,
  ];

  for (const cand of explicitCandidates) {
    const res = formatIfOutsideOffice(String(cand || ""));
    if (res) return res;
  }

  // 2. Explicit "Listing courtesy of ..." inside description/remarks/notes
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
      const res = formatIfOutsideOffice(match[1]);
      if (res) return res;
    }
  }

  // 3. Listing agent name fallback ONLY when marked courtesy AND not the agent's own office
  const isCourtesyFlag =
    Boolean(listing.is_courtesy) ||
    Boolean(listing.is_courtesy_listing) ||
    /\/courtesy_/i.test(String(listing.image_url || ""));

  if (isCourtesyFlag && listing.listing_agent_name) {
    const officePart = String(
      listing.listing_office_name || listing.listing_brokerage || ""
    ).trim();
    if (officePart && isSameBrokerage(officePart, ownBrokerage)) {
      return null;
    }
    const combined = [listing.listing_agent_name, officePart]
      .filter(Boolean)
      .join(", ");
    return formatIfOutsideOffice(combined);
  }

  return null;
}

export function buildContextualHashtags(params: {
  category: "listing" | "tip" | "holiday" | "video";
  cityOrArea?: string | null;
  topicKey?: string | null;
  statusBadge?: string | null;
  isShortVideo?: boolean;
}): string {
  const rawCity = String(params.cityOrArea || "Jacksonville")
    .split(",")[0]
    .replace(/[^A-Za-z0-9]/g, "")
    .trim();
  const city = rawCity || "NortheastFlorida";

  const tags: string[] = [];
  const add = (...items: string[]) => {
    for (const t of items) {
      const clean = t.startsWith("#") ? t : `#${t}`;
      if (
        /^#[A-Za-z0-9_]+$/.test(clean) &&
        !tags.some((x) => x.toLowerCase() === clean.toLowerCase())
      ) {
        tags.push(clean);
      }
    }
  };

  if (params.category === "listing") {
    const st = String(params.statusBadge || "For Sale").toLowerCase();
    if (st.includes("under contract") || st.includes("pending")) {
      add("#UnderContract", "#PendingSale");
    } else if (st.includes("sold")) {
      add("#JustSold", "#ClosedDeal");
    } else if (st.includes("coming soon")) {
      add("#ComingSoon", "#SneakPeek");
    } else {
      add("#ForSale", "#JustListed");
    }
    add(
      `#${city}RealEstate`,
      `#${city}Homes`,
      `#${city}FL`,
      "#HomesForSale",
      "#FloridaRealEstate",
      "#DreamHome",
      "#HouseHunting",
      "#HomeTour",
      "#MoveToFlorida"
    );
  } else if (params.category === "holiday") {
    add(
      `#${city}Community`,
      `#${city}RealEstate`,
      "#HappyHolidays",
      "#CommunityFirst",
      "#HomeSweetHome",
      "#FloridaLiving",
      "#LocalRealtor",
      "#RealEstateLife"
    );
  } else {
    const tk = String(params.topicKey || "").toLowerCase();
    if (tk.includes("seller")) {
      add(
        "#HomeSellingTips",
        "#SellYourHome",
        "#HomeEquity",
        "#ListingPrep",
        "#HomeValue"
      );
    } else if (tk.includes("credit") || tk.includes("down_payment")) {
      add(
        "#FirstTimeHomeBuyer",
        "#HomeFinancing",
        "#MortgageTips",
        "#BuyerTips",
        "#HomeOwnership"
      );
    } else {
      add(
        "#RealEstateTips",
        "#HomeBuyingTips",
        "#SmartHomeBuyer",
        "#MarketUpdate",
        "#HomeOwnership"
      );
    }
    add(
      `#${city}RealEstate`,
      `#${city}Homes`,
      "#FloridaRealEstate",
      "#RealtorAdvice",
      "#RealEstateGoals"
    );
  }

  if (params.isShortVideo) {
    add("#Shorts", "#RealEstateReels", "#PropertyTour");
  }

  return tags.slice(0, 11).join(" ");
}

export function extractEngagingListingSnippet(
  listing: any,
  maxChars = 135
): string {
  const raw = String(
    listing?.description || listing?.public_remarks || listing?.remarks || ""
  )
    .replace(/Listing courtesy of[^\n]+/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!raw || raw.length < 15) {
    return "Bright open living spaces, standout curb appeal, and an inviting layout ready for your private tour.";
  }
  if (raw.length <= maxChars) return raw;

  const clipped = raw.slice(0, maxChars);
  const sentenceEnd = Math.max(
    clipped.lastIndexOf(". "),
    clipped.lastIndexOf("! ")
  );
  if (sentenceEnd > 55) {
    return clipped.slice(0, sentenceEnd + 1).trim();
  }
  const lastSpace = clipped.lastIndexOf(" ");
  return `${(lastSpace > 50 ? clipped.slice(0, lastSpace) : clipped).trim()}...`;
}

export function buildEngagingAutoListingCaption(params: {
  listing: any;
  captureUrl: string;
  agentName?: string | null;
  brokerageName?: string | null;
  phone?: string | null;
  slogan?: string | null;
}): string {
  const { listing, captureUrl, agentName, brokerageName, phone, slogan } = params;
  const fullAddress = String(listing?.address || "Featured Local Home").trim();
  const addressParts = fullAddress.split(",").map((s) => s.trim());
  const streetOnly = addressParts[0] || fullAddress;
  const cityName =
    listing?.city ||
    (addressParts.length >= 2 ? addressParts[1] : "Northeast Florida");

  const statusRaw = String(listing?.status || "For Sale").trim();
  const statusHeadline = /under contract|pending/i.test(statusRaw)
    ? "UNDER CONTRACT"
    : /coming soon/i.test(statusRaw)
    ? "COMING SOON"
    : /new/i.test(statusRaw)
    ? "JUST LISTED"
    : "FOR SALE";

  const priceStr = listing?.price
    ? `$${Number(listing.price).toLocaleString()}`
    : "";

  const specs = [
    listing?.beds ? `${listing.beds} Beds` : "",
    listing?.baths ? `${listing.baths} Baths` : "",
    listing?.sqft ? `${Number(listing.sqft).toLocaleString()} SqFt` : "",
  ]
    .filter(Boolean)
    .join("  |  ");

  const snippet = extractEngagingListingSnippet(listing, 135);
  const galleryUrl = /\/p\/[^/]+$/i.test(captureUrl)
    ? `${captureUrl}/photos`
    : captureUrl;

  const brandBlock = formatAgentBrandFooter({
    agentName,
    brokerageName,
    phone,
    slogan,
  });
  const courtesyLine = extractListingCourtesyLine(listing, brokerageName);
  const hashtags = buildContextualHashtags({
    category: "listing",
    cityOrArea: cityName,
    statusBadge: statusRaw,
  });

  return [
    `\uD83C\uDFE1 ${statusHeadline} in ${cityName}!${priceStr ? ` \u2022 ${priceStr}` : ""}`,
    `\uD83D\uDCCD ${streetOnly}${specs ? `  \u2014  ${specs}` : ""}`,
    "",
    snippet,
    "",
    `\uD83D\uDCF8 For instant photos, price details & tour times:`,
    galleryUrl,
    "",
    brandBlock,
    courtesyLine || "",
    "",
    hashtags,
  ]
    .filter((line, idx, arr) => {
      if (line !== "") return true;
      return arr[idx - 1] !== "" && idx > 0 && idx < arr.length - 1;
    })
    .join("\n");
}

export function buildCleanTipOrHolidayCaption(params: {
  title: string;
  body: string;
  isHoliday?: boolean;
  topicKey?: string;
  captureUrl: string;
  agentName?: string | null;
  brokerageName?: string | null;
  phone?: string | null;
  slogan?: string | null;
  cityOrArea?: string | null;
}): string {
  const brandBlock = formatAgentBrandFooter({
    agentName: params.agentName,
    brokerageName: params.brokerageName,
    phone: params.phone,
    slogan: params.slogan,
  });

  const hashtags = buildContextualHashtags({
    category: params.isHoliday ? "holiday" : "tip",
    cityOrArea: params.cityOrArea || "Jacksonville",
    topicKey: params.topicKey,
  });

  if (params.isHoliday) {
    return [
      `\u2728 ${params.title}!`,
      "",
      params.body.trim(),
      "",
      brandBlock,
      "",
      hashtags,
    ]
      .filter((line, idx, arr) => {
        if (line !== "") return true;
        return arr[idx - 1] !== "" && idx > 0 && idx < arr.length - 1;
      })
      .join("\n");
  }

  return [
    `\uD83D\uDCA1 ${params.title}`,
    "",
    params.body.trim(),
    "",
    `\uD83D\uDC49 See the full local breakdown & free guide:`,
    params.captureUrl,
    "",
    brandBlock,
    "",
    hashtags,
  ]
    .filter((line, idx, arr) => {
      if (line !== "") return true;
      return arr[idx - 1] !== "" && idx > 0 && idx < arr.length - 1;
    })
    .join("\n");
}