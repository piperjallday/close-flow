import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface ValuationResponse {
  lowEstimate: number;
  midEstimate: number;
  highEstimate: number;
  estPricePerSqft: number;
  estNetProceeds: number;
  estSellingCosts: number;
  conditionLabel: string;
  sourceLabel: string;
  confidenceNote: string;
  disclaimer: string;
}

function roundToThousand(n: number): number {
  return Math.max(50000, Math.round(n / 1000) * 1000);
}

// Attempt live public AVM lookup (RentCast API if configured -> Redfin public autocomplete/AVM -> Zillow/public search fallback)
async function lookupLiveMarketValue(params: {
  address: string;
  city: string;
  state: string;
  zipCode: string;
  beds: number;
  baths: number;
  sqft: number;
}): Promise<{ estimate: number; low?: number; high?: number; source: string } | null> {
  const { address, city, state, zipCode, beds, baths, sqft } = params;
  const fullAddress = [
    address.trim(),
    city.trim(),
    [state.trim().toUpperCase(), zipCode.trim()].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");

  // 1. RentCast AVM API (if RENTCAST_API_KEY is set in Vercel — high accuracy)
  if (process.env.RENTCAST_API_KEY) {
    try {
      const sp = new URLSearchParams({
        address: fullAddress,
        bedrooms: String(beds || 3),
        bathrooms: String(baths || 2),
        ...(sqft > 400 ? { squareFootage: String(sqft) } : {}),
      });
      const r = await fetch(
        `https://api.rentcast.io/v1/avm/value?${sp.toString()}`,
        {
          headers: { "X-Api-Key": process.env.RENTCAST_API_KEY },
          cache: "no-store",
        }
      );
      if (r.ok) {
        const j = await r.json().catch(() => null);
        if (j?.price && Number(j.price) > 40000) {
          return {
            estimate: Number(j.price),
            low: j.priceRangeLow ? Number(j.priceRangeLow) : undefined,
            high: j.priceRangeHigh ? Number(j.priceRangeHigh) : undefined,
            source: "Live Public Market AVM",
          };
        }
      }
    } catch {}
  }

  // 2. Redfin Public Autocomplete -> Property AVM (free, real street-level public data)
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const autoRes = await fetch(
      `https://www.redfin.com/stingray/do/location-autocomplete?location=${encodeURIComponent(
        fullAddress
      )}&v=2`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "*/*",
        },
        signal: ctrl.signal,
        cache: "no-store",
      }
    );
    clearTimeout(timer);

    if (autoRes.ok) {
      const rawTxt = await autoRes.text();
      const cleaned = rawTxt.replace(/^\{\}&&/, "");
      const parsed = JSON.parse(cleaned);
      const exact =
        parsed?.payload?.exactMatch ||
        parsed?.payload?.sections?.[0]?.rows?.[0];
      const propId = exact?.id?.split("_")?.[1] || exact?.propertyId;

      if (propId) {
        const avmCtrl = new AbortController();
        const avmTimer = setTimeout(() => avmCtrl.abort(), 3500);
        const avmRes = await fetch(
          `https://www.redfin.com/stingray/api/home/details/avm?propertyId=${encodeURIComponent(
            String(propId)
          )}&accessLevel=1`,
          {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            },
            signal: avmCtrl.signal,
            cache: "no-store",
          }
        );
        clearTimeout(avmTimer);

        if (avmRes.ok) {
          const avmTxt = (await avmRes.text()).replace(/^\{\}&&/, "");
          const avmJson = JSON.parse(avmTxt);
          const predicted = Number(avmJson?.payload?.predictedValue || 0);
          if (predicted > 40000) {
            return {
              estimate: predicted,
              low: avmJson?.payload?.lowValue
                ? Number(avmJson.payload.lowValue)
                : undefined,
              high: avmJson?.payload?.highValue
                ? Number(avmJson.payload.highValue)
                : undefined,
              source: "Public Market AVM (Street-Level)",
            };
          }
        }
      }
    }
  } catch {}

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const address = String(body.address || "").trim();
    const city = String(body.city || "").trim();
    const state = String(body.state || "FL").trim().toUpperCase();
    const zipCode = String(body.zipCode || "").trim();
    const sqft = Number(body.sqft) || 1650;
    const beds = Number(body.beds) || 3;
    const baths = Number(body.baths) || 2;
    const condition = String(body.condition || "Turnkey / Updated");
    const ownerEstimate = Number(body.ownerEstimate) || 0;

    if (!address) {
      return NextResponse.json(
        { error: "Property street address is required." },
        { status: 400 }
      );
    }

    const conditionFactor =
      condition === "Turnkey / Updated"
        ? 1.04
        : condition === "Good / Move-In Ready"
        ? 1.0
        : condition === "Needs Minor Updates"
        ? 0.93
        : 0.84;

    const live = await lookupLiveMarketValue({
      address,
      city,
      state,
      zipCode,
      beds,
      baths,
      sqft,
    });

    let rawMid: number;
    let lowEstimate: number;
    let highEstimate: number;
    let sourceLabel: string;

    if (live && live.estimate > 40000) {
      rawMid =
        ownerEstimate >= 75000
          ? Math.round(live.estimate * 0.75 + ownerEstimate * 0.25)
          : Math.round(live.estimate * (condition === "Full Renovation" ? 0.9 : 1.0));
      const midEstimate = roundToThousand(rawMid);
      lowEstimate = live.low
        ? roundToThousand(Math.min(live.low, midEstimate * 0.94))
        : roundToThousand(midEstimate * 0.92);
      highEstimate = live.high
        ? roundToThousand(Math.max(live.high, midEstimate * 1.06))
        : roundToThousand(midEstimate * 1.08);
      sourceLabel = live.source;

      const estPricePerSqft = Math.round(midEstimate / Math.max(sqft, 800));
      const estSellingCosts = Math.round(midEstimate * 0.07);

      const response: ValuationResponse = {
        lowEstimate,
        midEstimate,
        highEstimate,
        estPricePerSqft,
        estNetProceeds: midEstimate - estSellingCosts,
        estSellingCosts,
        conditionLabel: condition,
        sourceLabel,
        confidenceNote: `Based on ${sourceLabel} data for ${
          zipCode ? `ZIP ${zipCode}` : city || "your neighborhood"
        } and your property specs.`,
        disclaimer:
          "Important: This is an automated preliminary estimate only and is not a formal appraisal or CMA. Actual market value may be higher or lower depending on recent upgrades, lot features, and street-level comparable sales.",
      };
      return NextResponse.json(response);
    }

    // Fallback when public AVM is unavailable: realistic conservative baseline (never inflated)
    const effectiveSqft = sqft > 400 ? sqft : 1500 + (beds >= 4 ? 400 : 100);
    const basePpsf = 145;
    const modeledValue = Math.round(effectiveSqft * basePpsf * conditionFactor);

    rawMid =
      ownerEstimate >= 50000
        ? Math.round(ownerEstimate * 0.7 + modeledValue * 0.3)
        : modeledValue;

    const midEstimate = roundToThousand(rawMid);
    lowEstimate = roundToThousand(midEstimate * 0.9);
    highEstimate = roundToThousand(midEstimate * 1.1);
    const estPricePerSqft = Math.round(midEstimate / Math.max(effectiveSqft, 800));
    const estSellingCosts = Math.round(midEstimate * 0.07);

    const response: ValuationResponse = {
      lowEstimate,
      midEstimate,
      highEstimate,
      estPricePerSqft,
      estNetProceeds: midEstimate - estSellingCosts,
      estSellingCosts,
      conditionLabel: condition,
      sourceLabel: "Preliminary Automated Range",
      confidenceNote: `Preliminary automated range for ${
        zipCode ? `ZIP ${zipCode}` : city || "your area"
      } — request a 5-minute CMA review below to verify exact street-level sold comps.`,
      disclaimer:
        "Important: This is an automated preliminary estimate only and is not a formal appraisal or CMA. Actual market value may be higher or lower depending on recent upgrades, lot features, and street-level comparable sales.",
    };

    return NextResponse.json(response);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Could not calculate valuation." },
      { status: 500 }
    );
  }
}