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
  zillowUrl: string;
  leadScore: number;
  whyGoodLeadMagnet: string;
  isSameOffice: boolean;
}

function parseZillowAddressFromUrl(url: string): string {
  const match = url.match(/homedetails\/([^/]+)\//i);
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
  const bathsMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:ba|bath|baths|bathroom)/i);
  const sqftMatch = text.match(/([0-9]{1,2},[0-9]{3}|[0-9]{3,4})\s*(?:sq\.?\s*ft|sqft)/i);

  const courtesyMatch =
    text.match(
      /(?:listing courtesy of|listed by|courtesy of|brokered by)\s*[:\-]?\s*([A-Za-z0-9 &.,'/-]{4,65})/i
    ) || null;

  return {
    price: priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : 365000,
    beds: bedsMatch ? Number(bedsMatch[1]) : 3,
    baths: bathsMatch ? Number(bathsMatch[1]) : 2,
    sqft: sqftMatch ? Number(sqftMatch[1].replace(/,/g, "")) : 1950,
    courtesyOf: courtesyMatch?.[1]?.trim().replace(/[.|]+$/, "") || "",
  };
}

function scoreLeadPotential(params: {
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  isSameOffice: boolean;
}): { score: number; reason: string } {
  let score = 78;
  const reasons: string[] = [];

  if (params.isSameOffice) {
    score += 12;
    reasons.push("Matches your brokerage office");
  }
  if (params.beds >= 3 && params.beds <= 4) {
    score += 6;
    reasons.push(`${params.beds}-bed layout hits peak buyer search demand`);
  }
  if (params.price >= 220000 && params.price <= 575000) {
    score += 5;
    reasons.push("Sweet-spot price band for low-CPL Facebook & IG clicks");
  } else if (params.price > 575000) {
    reasons.push("Move-up / luxury visual hook for high-intent buyers");
  }
  if (params.sqft >= 1600) {
    score += 2;
  }

  return {
    score: Math.min(99, score),
    reason:
      reasons.join(" • ") ||
      "Strong single-family buyer appeal for photo-unlock ads",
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

  const suggestions: CourtesySuggestion[] = [];

  // Query DuckDuckGo HTML search for public Zillow homedetails listings in the target area
  try {
    const query = officeName
      ? `site:zillow.com/homedetails "${area}" "${officeName}" "for sale"`
      : `site:zillow.com/homedetails "${area}" "for sale" 3 bed OR 4 bed`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const ddgRes = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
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

    if (ddgRes.ok) {
      const html = await ddgRes.text();
      const urlRegex =
        /https?:\/\/(?:www\.)?zillow\.com\/homedetails\/[^\s"'<>\\&]+/gi;
      const rawMatches = Array.from(
        new Set(
          (html.match(urlRegex) || []).map((u) => decodeURIComponent(u))
        )
      ).slice(0, 8);

      for (const zUrl of rawMatches) {
        const parsedAddr = parseZillowAddressFromUrl(zUrl);
        if (!parsedAddr || parsedAddr.length < 8) continue;

        const idx = html.indexOf(zUrl.slice(0, 45));
        const windowSnippet =
          idx !== -1
            ? html
                .slice(Math.max(0, idx - 250), Math.min(html.length, idx + 650))
                .replace(/<[^>]+>/g, " ")
            : "";

        const specs = extractSpecsFromText(windowSnippet);
        const isSameOffice = Boolean(
          officeName &&
            (windowSnippet.toLowerCase().includes(officeName.toLowerCase()) ||
              specs.courtesyOf.toLowerCase().includes(officeName.toLowerCase()))
        );

        const resolvedCourtesy =
          specs.courtesyOf ||
          (officeName
            ? `${officeName} (Verify Listing Agent Name)`
            : "Verify Listing Agent on Zillow");

        const scored = scoreLeadPotential({
          price: specs.price,
          beds: specs.beds,
          baths: specs.baths,
          sqft: specs.sqft,
          isSameOffice,
        });

        suggestions.push({
          id: zUrl,
          address: parsedAddr,
          price: specs.price,
          beds: specs.beds,
          baths: specs.baths,
          sqft: specs.sqft,
          courtesyOf: resolvedCourtesy,
          imageUrl: null,
          zillowUrl: zUrl,
          leadScore: scored.score,
          whyGoodLeadMagnet: scored.reason,
          isSameOffice,
        });
      }
    }
  } catch {
    // Fall back cleanly if search is rate-limited
  }

  // If office-filtered query returned nothing, run a second broader area pass
  if (suggestions.length === 0 && officeName) {
    try {
      const broadQuery = `site:zillow.com/homedetails "${area}" "for sale"`;
      const res2 = await fetch(
        `https://html.duckduckgo.com/html/?q=${encodeURIComponent(broadQuery)}`,
        {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
          },
          cache: "no-store",
        }
      );
      if (res2.ok) {
        const html = await res2.text();
        const urlRegex =
          /https?:\/\/(?:www\.)?zillow\.com\/homedetails\/[^\s"'<>\\&]+/gi;
        const rawMatches = Array.from(
          new Set(
            (html.match(urlRegex) || []).map((u) => decodeURIComponent(u))
          )
        ).slice(0, 6);

        for (const zUrl of rawMatches) {
          const parsedAddr = parseZillowAddressFromUrl(zUrl);
          if (!parsedAddr || parsedAddr.length < 8) continue;
          const idx = html.indexOf(zUrl.slice(0, 45));
          const windowSnippet =
            idx !== -1
              ? html
                  .slice(
                    Math.max(0, idx - 250),
                    Math.min(html.length, idx + 650)
                  )
                  .replace(/<[^>]+>/g, " ")
              : "";
          const specs = extractSpecsFromText(windowSnippet);
          const scored = scoreLeadPotential({
            price: specs.price,
            beds: specs.beds,
            baths: specs.baths,
            sqft: specs.sqft,
            isSameOffice: false,
          });
          suggestions.push({
            id: zUrl,
            address: parsedAddr,
            price: specs.price,
            beds: specs.beds,
            baths: specs.baths,
            sqft: specs.sqft,
            courtesyOf:
              specs.courtesyOf || "Verify Listing Agent Name Before Saving",
            imageUrl: null,
            zillowUrl: zUrl,
            leadScore: scored.score,
            whyGoodLeadMagnet: scored.reason,
            isSameOffice: false,
          });
        }
      }
    } catch {}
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

// POST: Paste a Zillow URL -> auto-extract address, specs, hero image & courtesy agent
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

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(zillowUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
      },
    });
    clearTimeout(timer);
    if (res.ok) {
      const html = await res.text();
      titleText =
        html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1] ||
        html.match(/<title>([^<]+)<\/title>/i)?.[1] ||
        "";
      descText =
        html.match(
          /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i
        )?.[1] ||
        html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i)?.[1] ||
        "";
      ogImage =
        html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)?.[1] ||
        null;
    }
  } catch {}

  const combined = `${titleText} ${descText}`;
  const specs = extractSpecsFromText(combined);
  const cleanAddress =
    titleText.split("|")[0]?.replace(/for sale/i, "").trim() ||
    fallbackAddress ||
    "Courtesy Listing Property";

  return NextResponse.json({
    extracted: {
      address: cleanAddress,
      price: specs.price,
      beds: specs.beds,
      baths: specs.baths,
      sqft: specs.sqft,
      courtesyOf: specs.courtesyOf,
      imageUrl: ogImage,
      description: descText || null,
    },
  });
}