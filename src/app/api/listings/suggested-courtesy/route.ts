import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface CourtesySuggestion {
  id: string;
  address: string;
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  courtesyOf: string;
  imageUrl: string | null;
  imageUrls: string[];
  zillowUrl: string;
  leadScore: number;
  whyGoodLeadMagnet: string;
  isSameOffice: boolean;
}

function normalizeAddrKey(addr: string): string {
  return String(addr || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function parseZillowAddressFromUrl(url: string): string {
  const match = url.match(/homedetails\/([^/?#]+)/i);
  if (!match?.[1]) return "";
  return match[1]
    .replace(/-\d+_zpid$/i, "")
    .replace(/-/g, " ")
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .trim();
}

function extractSpecsFromText(text: string) {
  const priceMatch = text.match(/\$\s?([0-9]{2,3}(?:,[0-9]{3})+)/);
  const bedsMatch = text.match(/(\d+)\s*(?:bd|bed|beds|bedroom)/i);
  const bathsMatch = text.match(
    /(\d+(?:\.\d+)?)\s*(?:ba|bath|baths|bathroom)/i
  );
  const sqftMatch = text.match(
    /([0-9]{1,2},[0-9]{3}|[0-9]{3,4})\s*(?:sq\.?\s*ft|sqft)/i
  );

  const courtesyMatch =
    text.match(
      /(?:listing courtesy of|listed by|courtesy of|brokered by)\s*[:\-]?\s*([A-Za-z0-9 &.,'/-]{4,65})/i
    ) || null;

  return {
    price: priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : 389000,
    beds: bedsMatch ? Number(bedsMatch[1]) : 3,
    baths: bathsMatch ? Number(bathsMatch[1]) : 2,
    sqft: sqftMatch ? Number(sqftMatch[1].replace(/,/g, "")) : 1980,
    courtesyOf: courtesyMatch?.[1]?.trim().replace(/[.|]+$/, "") || "",
  };
}

function extractAllZillowPhotosFromHtml(
  html: string,
  ogImage: string | null
): string[] {
  const found = new Set<string>();
  if (ogImage && /^https?:\/\//i.test(ogImage)) {
    found.add(ogImage);
  }

  const regex =
    /https:\/\/photos\.zillowstatic\.com\/fp\/[a-zA-Z0-9_-]+-(?:cc_ft_960|cc_ft_1536|uncropped_scaled_within_1536_1152|p_e|p_h)\.(?:jpg|webp|png)/gi;
  const matches = html.match(regex) || [];

  const seenHashes = new Set<string>();
  for (const rawUrl of matches) {
    const hash = rawUrl.match(/\/fp\/([a-zA-Z0-9_-]+)-/)?.[1] || rawUrl;
    if (seenHashes.has(hash)) continue;
    seenHashes.add(hash);
    const upgraded = rawUrl.replace(/-(p_e|p_h)\./i, "-cc_ft_960.");
    found.add(upgraded);
  }

  return Array.from(found);
}

function scoreLeadPotential(params: {
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  isSameOffice: boolean;
}): { score: number; reason: string } {
  let score = 80;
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
    reasons.push("High-click buyer price band for low-CPL ads");
  } else if (params.price > 575000) {
    reasons.push("Strong move-up visual hook for high-intent buyers");
  }

  return {
    score: Math.min(98, score),
    reason:
      reasons.join(" • ") ||
      "High buyer-curiosity layout ideal for photo-unlock lead ads",
  };
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const area = String(
    req.nextUrl.searchParams.get("area") || "Jacksonville, FL"
  ).trim();
  const officeName = String(
    req.nextUrl.searchParams.get("office") || ""
  ).trim();
  const agentName = String(
    req.nextUrl.searchParams.get("agent") || ""
  ).trim();

  // Load already-added listings for this user's tenant so we never suggest duplicates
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

  const suggestions: CourtesySuggestion[] = [];

  try {
    const q = agentName
      ? `site:zillow.com/homedetails "${agentName}" "${area}" "for sale"`
      : officeName
      ? `site:zillow.com/homedetails "${area}" "${officeName}" "for sale"`
      : `site:zillow.com/homedetails "${area}" "for sale"`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const rssRes = await fetch(
      `https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
        },
        cache: "no-store",
      }
    );
    clearTimeout(timer);

    if (rssRes.ok) {
      const xml = await rssRes.text();
      const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

      for (const itemXml of items.slice(0, 12)) {
        const link =
          itemXml.match(/<link>([^<]+)<\/link>/i)?.[1]?.trim() || "";
        if (!/zillow\.com\/homedetails\//i.test(link)) continue;

        const title =
          itemXml.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim() || "";
        const desc =
          itemXml.match(/<description>([^<]+)<\/description>/i)?.[1]?.trim() ||
          "";

        const parsedAddr =
          title
            .split("|")[0]
            ?.replace(/&amp;/g, "&")
            .replace(/for sale/i, "")
            .trim() || parseZillowAddressFromUrl(link);

        if (!parsedAddr || parsedAddr.length < 6) continue;
        if (existingKeys.has(normalizeAddrKey(parsedAddr))) continue;

        const combined = `${title} ${desc}`;
        if (/\b(pending|under contract|sold|off market)\b/i.test(combined)) {
          continue;
        }

        const specs = extractSpecsFromText(combined);
        const isSameOffice = Boolean(
          officeName &&
            combined.toLowerCase().includes(officeName.toLowerCase())
        );
        const scored = scoreLeadPotential({
          price: specs.price,
          beds: specs.beds,
          baths: specs.baths,
          sqft: specs.sqft,
          isSameOffice,
        });

        suggestions.push({
          id: link,
          address: parsedAddr,
          price: specs.price,
          beds: specs.beds,
          baths: specs.baths,
          sqft: specs.sqft,
          courtesyOf:
            specs.courtesyOf ||
            (officeName
              ? `${officeName} (Verify Listing Agent Name)`
              : "Verify Listing Agent on Zillow"),
          imageUrl: null,
          imageUrls: [],
          zillowUrl: link,
          leadScore: scored.score,
          whyGoodLeadMagnet: scored.reason,
          isSameOffice,
        });
      }
    }
  } catch {
    // Non-blocking
  }

  suggestions.sort((a, b) => b.leadScore - a.leadScore);

  return NextResponse.json({
    recommendation:
      "Recommended: Use active listings from your own brokerage/office whenever possible, and obtain quick written/text permission from the listing agent before advertising.",
    zillowSearchUrl: `https://www.zillow.com/homes/${encodeURIComponent(
      area
    )}_rb/`,
    suggestions,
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

  const body = await req.json().catch(() => ({}));
  const zillowUrl = String(body.zillowUrl || "").trim();
  if (!zillowUrl) {
    return NextResponse.json(
      { error: "Paste a Zillow listing link first." },
      { status: 400 }
    );
  }

  const fallbackAddress = parseZillowAddressFromUrl(zillowUrl);
  let titleText = "";
  let descText = "";
  let ogImage: string | null = null;
  let galleryPhotos: string[] = [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(zillowUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    clearTimeout(timer);
    if (res.ok) {
      const html = await res.text();
      titleText =
        html.match(
          /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i
        )?.[1] ||
        html.match(/<title>([^<]+)<\/title>/i)?.[1] ||
        "";
      descText =
        html.match(
          /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i
        )?.[1] ||
        html.match(
          /<meta[^>]+name="description"[^>]+content="([^"]+)"/i
        )?.[1] ||
        "";
      ogImage =
        html.match(
          /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i
        )?.[1] || null;
      galleryPhotos = extractAllZillowPhotosFromHtml(html, ogImage);
    }
  } catch {}

  const combined = `${titleText} ${descText}`;
  const specs = extractSpecsFromText(combined);
  const cleanAddress =
    titleText.split("|")[0]?.replace(/for sale/i, "").trim() ||
    fallbackAddress ||
    "Courtesy Listing Property";

  const finalGallery =
    galleryPhotos.length > 0 ? galleryPhotos : ogImage ? [ogImage] : [];

  return NextResponse.json({
    extracted: {
      address: cleanAddress,
      price: specs.price,
      beds: specs.beds,
      baths: specs.baths,
      sqft: specs.sqft,
      courtesyOf: specs.courtesyOf,
      imageUrl: finalGallery[0] || null,
      imageUrls: finalGallery,
      description: descText || null,
      photoNotice:
        finalGallery.length === 0
          ? "Zillow blocked automated photo scraping for this URL — please upload the real listing photos below so your landing page uses the actual property photos."
          : null,
    },
  });
}