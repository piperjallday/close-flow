import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const runtime = "edge";

interface CardPalette {
  bgGradient: string;
  accent: string;
  pillBg: string;
  pillText: string;
  badgeLabel: string;
  motif: string;
}

function getCardPalette(cardId: string, fallbackBrand: string): CardPalette {
  switch (cardId) {
    case "christmas":
      return {
        bgGradient: "linear-gradient(135deg, #06281E 0%, #0E4432 55%, #5C131B 100%)",
        accent: "#FBBF24",
        pillBg: "rgba(251, 191, 36, 0.18)",
        pillText: "#FDE68A",
        badgeLabel: "DECEMBER 25 • WARM HOLIDAY WISHES",
        motif: "❄ ✦ 🎄 ✦ ❄",
      };
    case "new_years":
      return {
        bgGradient: "linear-gradient(135deg, #090D16 0%, #162038 60%, #3B2A10 100%)",
        accent: "#F59E0B",
        pillBg: "rgba(245, 158, 11, 0.2)",
        pillText: "#FDE68A",
        badgeLabel: "JANUARY 1 • HAPPY NEW YEAR",
        motif: "✦ ★ 🥂 ★ ✦",
      };
    case "independence_day":
    case "memorial_day":
    case "labor_day":
      return {
        bgGradient: "linear-gradient(135deg, #0B1938 0%, #1E3A8A 58%, #7F1D1D 100%)",
        accent: "#F8FAFC",
        pillBg: "rgba(255, 255, 255, 0.16)",
        pillText: "#FFFFFF",
        badgeLabel: "COMMUNITY & HOME • HOLIDAY GREETINGS",
        motif: "★ ★ ★ ★ ★",
      };
    case "thanksgiving":
      return {
        bgGradient: "linear-gradient(135deg, #2B1408 0%, #5C280E 60%, #78350F 100%)",
        accent: "#FBBF24",
        pillBg: "rgba(251, 191, 36, 0.18)",
        pillText: "#FDE68A",
        badgeLabel: "GRATEFUL FOR OUR COMMUNITY",
        motif: "🍂 ✦ 🏡 ✦ 🍂",
      };
    default:
      return {
        bgGradient: `linear-gradient(135deg, #0B0F17 0%, #172033 65%, ${fallbackBrand} 145%)`,
        accent: "#34D399",
        pillBg: "rgba(52, 211, 153, 0.16)",
        pillText: "#A7F3D0",
        badgeLabel: "REAL ESTATE INSIDER GUIDE",
        motif: "🏡 • LOCAL MARKET INSIGHT",
      };
  }
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const cardId = sp.get("id") || "christmas";
  const title = sp.get("title") || "Merry Christmas & Happy Holidays";
  const body =
    sp.get("body") ||
    "Wishing you and your loved ones peace, joy, and wonderful memories at home this holiday season.";
  const agentName = sp.get("agentName") || "Licensed Real Estate Agent";
  const brokerage = sp.get("brokerage") || "Real Estate";
  const phone = sp.get("phone") || "";
  const brandColor = sp.get("brandColor") || "#dc2626";
  const rawHeadshot = sp.get("headshotUrl") || "";
  const headshotUrl = /^https?:\/\//i.test(rawHeadshot) ? rawHeadshot : "";

  const palette = getCardPalette(cardId, brandColor);

  const renderCard = (includeHeadshot: boolean) =>
    new ImageResponse(
      (
        <div
          style={{
            width: "1080px",
            height: "1080px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "72px",
            background: palette.bgGradient,
            color: "#FFFFFF",
            fontFamily: "sans-serif",
          }}
        >
          {/* Top Decorative Frame & Badge */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "12px 24px",
                borderRadius: "999px",
                backgroundColor: palette.pillBg,
                border: `2px solid ${palette.accent}`,
                color: palette.pillText,
                fontSize: "22px",
                fontWeight: 700,
                letterSpacing: "2px",
              }}
            >
              {palette.badgeLabel}
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "30px",
                color: palette.accent,
              }}
            >
              {palette.motif}
            </div>
          </div>

          {/* Center Headline & Message */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "28px",
              marginTop: "20px",
              marginBottom: "20px",
            }}
          >
            <div
              style={{
                display: "flex",
                width: "96px",
                height: "6px",
                borderRadius: "99px",
                backgroundColor: palette.accent,
              }}
            />
            <div
              style={{
                display: "flex",
                fontSize: title.length > 42 ? "58px" : "68px",
                fontWeight: 800,
                lineHeight: 1.12,
                color: "#FFFFFF",
              }}
            >
              {title}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "31px",
                lineHeight: 1.48,
                color: "#E2E8F0",
                maxWidth: "900px",
              }}
            >
              {body.length > 260 ? `${body.slice(0, 257)}...` : body}
            </div>
          </div>

          {/* Bottom Agent Branding Card */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "28px 36px",
              borderRadius: "28px",
              backgroundColor: "rgba(10, 14, 23, 0.72)",
              border: "2px solid rgba(255, 255, 255, 0.16)",
              width: "100%",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "24px",
              }}
            >
              {includeHeadshot && headshotUrl ? (
                <img
                  src={headshotUrl}
                  alt={agentName}
                  width={96}
                  height={96}
                  style={{
                    width: "96px",
                    height: "96px",
                    borderRadius: "22px",
                    objectFit: "cover",
                    border: `3px solid ${palette.accent}`,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: "88px",
                    height: "88px",
                    borderRadius: "22px",
                    backgroundColor: brandColor,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "34px",
                    fontWeight: 800,
                    color: "#FFFFFF",
                  }}
                >
                  {agentName.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    fontSize: "32px",
                    fontWeight: 800,
                    color: "#FFFFFF",
                  }}
                >
                  {agentName}
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: "24px",
                    fontWeight: 700,
                    color: palette.accent,
                  }}
                >
                  {brokerage}
                </div>
              </div>
            </div>

            {phone ? (
              <div
                style={{
                  display: "flex",
                  padding: "14px 26px",
                  borderRadius: "16px",
                  backgroundColor: brandColor,
                  color: "#FFFFFF",
                  fontSize: "26px",
                  fontWeight: 800,
                }}
              >
                {phone}
              </div>
            ) : null}
          </div>
        </div>
      ),
      { width: 1080, height: 1080 }
    );

  try {
    return renderCard(true);
  } catch {
    return renderCard(false);
  }
}