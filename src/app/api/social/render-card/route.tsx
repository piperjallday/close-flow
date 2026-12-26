import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const runtime = "edge";

interface CardPalette {
  bgGradient: string;
  defaultBgImage: string;
  accent: string;
  pillBg: string;
  pillText: string;
  badgeLabel: string;
}

function getCardPalette(cardId: string, fallbackBrand: string): CardPalette {
  switch (cardId) {
    case "christmas":
      return {
        bgGradient: "linear-gradient(135deg, #06281E 0%, #0E4432 55%, #5C131B 100%)",
        defaultBgImage:
          "https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=1080&h=1080&q=85",
        accent: "#FBBF24",
        pillBg: "rgba(15, 23, 42, 0.72)",
        pillText: "#FDE68A",
        badgeLabel: "DECEMBER 25 • WARM HOLIDAY WISHES",
      };
    case "new_years":
      return {
        bgGradient: "linear-gradient(135deg, #090D16 0%, #162038 60%, #3B2A10 100%)",
        defaultBgImage:
          "https://images.unsplash.com/photo-1467810563316-b5476525c0f9?auto=format&fit=crop&w=1080&h=1080&q=85",
        accent: "#F59E0B",
        pillBg: "rgba(15, 23, 42, 0.72)",
        pillText: "#FDE68A",
        badgeLabel: "JANUARY 1 • HAPPY NEW YEAR",
      };
    case "independence_day":
    case "memorial_day":
    case "labor_day":
      return {
        bgGradient: "linear-gradient(135deg, #0B1938 0%, #1E3A8A 58%, #7F1D1D 100%)",
        defaultBgImage:
          "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=1080&h=1080&q=85",
        accent: "#F8FAFC",
        pillBg: "rgba(15, 23, 42, 0.72)",
        pillText: "#FFFFFF",
        badgeLabel: "COMMUNITY & HOME • HOLIDAY GREETINGS",
      };
    case "thanksgiving":
      return {
        bgGradient: "linear-gradient(135deg, #2B1408 0%, #5C280E 60%, #78350F 100%)",
        defaultBgImage:
          "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1080&h=1080&q=85",
        accent: "#FBBF24",
        pillBg: "rgba(15, 23, 42, 0.72)",
        pillText: "#FDE68A",
        badgeLabel: "GRATEFUL FOR OUR COMMUNITY",
      };
    default:
      return {
        bgGradient: `linear-gradient(135deg, #0B0F17 0%, #172033 65%, ${fallbackBrand} 145%)`,
        defaultBgImage:
          "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1080&h=1080&q=85",
        accent: "#34D399",
        pillBg: "rgba(15, 23, 42, 0.74)",
        pillText: "#A7F3D0",
        badgeLabel: "HOMEOWNER & MARKET INSIDER",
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
  const badgeOverride = sp.get("badge") || "";
  const agentName = sp.get("agentName") || "Licensed Real Estate Agent";
  const brokerage = sp.get("brokerage") || "Real Estate";
  const phone = sp.get("phone") || "";
  const brandColor = sp.get("brandColor") || "#22c55e";
  const rawHeadshot = sp.get("headshotUrl") || "";
  const headshotUrl = /^https?:\/\//i.test(rawHeadshot) ? rawHeadshot : "";

  const palette = getCardPalette(cardId, brandColor);
  const rawBgImage = sp.get("bgImage") || "";
  const bgImageUrl = /^https?:\/\//i.test(rawBgImage)
    ? rawBgImage
    : palette.defaultBgImage;

  const renderCard = (includeBg: boolean, includeHeadshot: boolean) =>
    new ImageResponse(
      (
        <div
          style={{
            width: "1080px",
            height: "1080px",
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "64px",
            background: palette.bgGradient,
            color: "#FFFFFF",
            fontFamily: "sans-serif",
            overflow: "hidden",
          }}
        >
          {/* Full-Bleed HD Background Photography */}
          {includeBg && bgImageUrl ? (
            <img
              src={bgImageUrl}
              alt=""
              width={1080}
              height={1080}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "1080px",
                height: "1080px",
                objectFit: "cover",
              }}
            />
          ) : null}

          {/* Editorial Scrim for Crisp Typography Over Bright Photos */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "1080px",
              height: "1080px",
              display: "flex",
              background:
                "linear-gradient(180deg, rgba(9, 13, 22, 0.42) 0%, rgba(9, 13, 22, 0.58) 45%, rgba(9, 13, 22, 0.90) 100%)",
            }}
          />

          {/* Top Category Pill */}
          <div
            style={{
              position: "relative",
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
                padding: "12px 26px",
                borderRadius: "999px",
                backgroundColor: palette.pillBg,
                border: `2px solid ${palette.accent}`,
                color: palette.pillText,
                fontSize: "21px",
                fontWeight: 700,
                letterSpacing: "2px",
              }}
            >
              {(badgeOverride || palette.badgeLabel).toUpperCase()}
            </div>
          </div>

          {/* Center Headline & Message */}
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              gap: "24px",
              marginTop: "auto",
              marginBottom: "44px",
            }}
          >
            <div
              style={{
                display: "flex",
                width: "92px",
                height: "6px",
                borderRadius: "99px",
                backgroundColor: palette.accent,
              }}
            />
            <div
              style={{
                display: "flex",
                fontSize: title.length > 42 ? "54px" : "66px",
                fontWeight: 800,
                lineHeight: 1.12,
                color: "#FFFFFF",
                textShadow: "0 4px 24px rgba(0,0,0,0.45)",
              }}
            >
              {title}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "29px",
                lineHeight: 1.45,
                color: "#F1F5F9",
                maxWidth: "920px",
                textShadow: "0 2px 14px rgba(0,0,0,0.45)",
              }}
            >
              {body.length > 220 ? `${body.slice(0, 217)}...` : body}
            </div>
          </div>

          {/* Bottom Agent Branding Card */}
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "26px 34px",
              borderRadius: "26px",
              backgroundColor: "rgba(10, 14, 23, 0.86)",
              border: "2px solid rgba(255, 255, 255, 0.2)",
              width: "100%",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "22px",
              }}
            >
              {includeHeadshot && headshotUrl ? (
                <img
                  src={headshotUrl}
                  alt={agentName}
                  width={92}
                  height={92}
                  style={{
                    width: "92px",
                    height: "92px",
                    borderRadius: "20px",
                    objectFit: "cover",
                    border: `3px solid ${palette.accent}`,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: "84px",
                    height: "84px",
                    borderRadius: "20px",
                    backgroundColor: brandColor,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "32px",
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
                    fontSize: "30px",
                    fontWeight: 800,
                    color: "#FFFFFF",
                  }}
                >
                  {agentName}
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: "23px",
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
                  fontSize: "25px",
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
    return renderCard(true, true);
  } catch {
    try {
      return renderCard(true, false);
    } catch {
      return renderCard(false, false);
    }
  }
}