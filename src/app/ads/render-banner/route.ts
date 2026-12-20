New-Item -ItemType Directory -Force -Path "src\app\api\ads\render-banner" | Out-Null

$routeCode = @'
import React from "react";
import { NextRequest, NextResponse } from "next/server";
import { ImageResponse } from "next/og";

export const runtime = "nodejs";

type BannerTemplateId =
  | "classic_ribbon"
  | "floating_card"
  | "luxury_editorial"
  | "split_badge"
  | "minimal_bar"
  | "none";

const h = React.createElement;

function normalizeHex(raw: string | null, fallback = "#dc2626"): string {
  const clean = String(raw || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean[1];
    const g = clean[2];
    const b = clean[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHex(hex).replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

async function fetchAsDataUrl(url: string | null): Promise<string | null> {
  if (!url || !/^https?:\/\//i.test(url.trim())) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url.trim(), {
      signal: controller.signal,
      headers: {
        Accept: "image/png,image/jpeg,image/*;q=0.8",
      },
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    let contentType = (res.headers.get("content-type") || "image/jpeg")
      .split(";")[0]
      .trim()
      .toLowerCase();

    if (contentType === "image/jpg") contentType = "image/jpeg";

    if (
      !["image/png", "image/jpeg", "image/gif", "image/svg+xml"].includes(
        contentType
      )
    ) {
      return null;
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > 4 * 1024 * 1024) {
      return null;
    }

    const base64 = Buffer.from(buf).toString("base64");
    return `data:${contentType};base64,${base64}`;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;

    const template = (sp.get("template") || "classic_ribbon") as BannerTemplateId;
    const rawImageUrl = sp.get("imageUrl");

    if (template === "none" && rawImageUrl && /^https?:\/\//i.test(rawImageUrl)) {
      return NextResponse.redirect(rawImageUrl);
    }

    const transition = (sp.get("transition") || "JUST LISTED").toUpperCase();
    const title = (
      sp.get("title") || "JUST LISTED — TAP FOR PHOTOS & PRICE!"
    ).slice(0, 70);
    const subtitle = (
      sp.get("subtitle") || "CLICK BELOW FOR INSTANT DETAILS & TOUR TIMES!"
    ).slice(0, 90);
    const agentName = (sp.get("agentName") || "Licensed Realtor").slice(0, 50);
    const brokerage = (sp.get("brokerage") || "").slice(0, 50);
    const phone = (sp.get("phone") || "").slice(0, 30);
    const email = (sp.get("email") || "").slice(0, 55);
    const color = normalizeHex(sp.get("color"), "#dc2626");

    const [bgSrc, headshotSrc, logoSrc] = await Promise.all([
      fetchAsDataUrl(rawImageUrl),
      template === "none"
        ? Promise.resolve(null)
        : fetchAsDataUrl(sp.get("headshotUrl")),
      template === "minimal_bar"
        ? fetchAsDataUrl(sp.get("logoUrl"))
        : Promise.resolve(null),
    ]);

    const contactLine = [phone, email].filter(Boolean).join("   •   ");
    const agentIdentityLine = [agentName, brokerage, phone]
      .filter(Boolean)
      .join("  ·  ");

    const backgroundNode = bgSrc
      ? h("img", {
          src: bgSrc,
          alt: "Property",
          width: 1200,
          height: 628,
          style: {
            width: "1200px",
            height: "628px",
            objectFit: "cover",
          },
        })
      : h(
          "div",
          {
            style: {
              width: "1200px",
              height: "628px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#1e293b",
              color: "#94a3b8",
              fontSize: "34px",
              fontWeight: 700,
            },
          },
          title
        );

    let overlayNode: React.ReactNode = null;

    if (template === "classic_ribbon") {
      const ribbonChildren = [
        h(
          "div",
          {
            key: "title",
            style: {
              fontSize: "36px",
              fontWeight: 800,
              textTransform: "uppercase",
              lineHeight: 1.15,
            },
          },
          title
        ),
        h(
          "div",
          {
            key: "sub",
            style: {
              fontSize: "20px",
              fontWeight: 700,
              textTransform: "uppercase",
              marginTop: "6px",
            },
          },
          subtitle
        ),
        contactLine
          ? h(
              "div",
              {
                key: "contact",
                style: {
                  fontSize: "18px",
                  fontWeight: 600,
                  marginTop: "6px",
                },
              },
              contactLine
            )
          : null,
      ].filter(Boolean);

      const wrapperChildren = [
        h(
          "div",
          {
            key: "bar",
            style: {
              width: "1200px",
              backgroundColor: hexToRgba(color, 0.93),
              padding: "22px 230px 22px 42px",
              display: "flex",
              flexDirection: "column",
              color: "#ffffff",
            },
          },
          ...ribbonChildren
        ),
        headshotSrc
          ? h(
              "div",
              {
                key: "headshot",
                style: {
                  position: "absolute",
                  right: "38px",
                  bottom: "-6px",
                  width: "170px",
                  height: "170px",
                  borderRadius: "85px",
                  overflow: "hidden",
                  border: "6px solid #ffffff",
                  backgroundColor: "#e2e8f0",
                  display: "flex",
                },
              },
              h("img", {
                src: headshotSrc,
                alt: agentName,
                width: 170,
                height: 170,
                style: {
                  width: "170px",
                  height: "170px",
                  objectFit: "cover",
                },
              })
            )
          : null,
      ].filter(Boolean);

      overlayNode = h(
        "div",
        {
          style: {
            position: "absolute",
            left: "0px",
            right: "0px",
            bottom: "22px",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
          },
        },
        ...wrapperChildren
      );
    } else if (template === "floating_card") {
      const cardChildren = [
        headshotSrc
          ? h(
              "div",
              {
                key: "headshot",
                style: {
                  width: "124px",
                  height: "124px",
                  borderRadius: "20px",
                  overflow: "hidden",
                  border: `4px solid ${color}`,
                  marginRight: "26px",
                  backgroundColor: "#1e293b",
                  display: "flex",
                },
              },
              h("img", {
                src: headshotSrc,
                alt: agentName,
                width: 124,
                height: 124,
                style: {
                  width: "124px",
                  height: "124px",
                  objectFit: "cover",
                },
              })
            )
          : null,
        h(
          "div",
          {
            key: "text",
            style: {
              display: "flex",
              flexDirection: "column",
              color: "#ffffff",
              flex: 1,
            },
          },
          h(
            "div",
            { style: { display: "flex", marginBottom: "8px" } },
            h(
              "div",
              {
                style: {
                  backgroundColor: color,
                  color: "#ffffff",
                  fontSize: "15px",
                  fontWeight: 800,
                  padding: "5px 14px",
                  borderRadius: "8px",
                  textTransform: "uppercase",
                  display: "flex",
                },
              },
              transition
            )
          ),
          h(
            "div",
            {
              style: {
                fontSize: "30px",
                fontWeight: 800,
                textTransform: "uppercase",
                lineHeight: 1.15,
              },
            },
            title
          ),
          h(
            "div",
            {
              style: {
                fontSize: "19px",
                color: "#cbd5e1",
                marginTop: "6px",
                fontWeight: 600,
              },
            },
            agentIdentityLine
          )
        ),
      ].filter(Boolean);

      overlayNode = h(
        "div",
        {
          style: {
            position: "absolute",
            left: "36px",
            right: "36px",
            bottom: "28px",
            backgroundColor: "rgba(10, 15, 28, 0.90)",
            border: "2px solid rgba(255,255,255,0.22)",
            borderRadius: "26px",
            padding: "20px 28px",
            display: "flex",
            alignItems: "center",
          },
        },
        ...cardChildren
      );
    } else if (template === "luxury_editorial") {
      const bottomChildren = [
        h(
          "div",
          {
            key: "text",
            style: {
              display: "flex",
              flexDirection: "column",
              maxWidth: headshotSrc ? "930px" : "1120px",
            },
          },
          h(
            "div",
            {
              style: {
                fontSize: "33px",
                fontWeight: 800,
                color: "#fcd34d",
                textTransform: "uppercase",
              },
            },
            title
          ),
          h(
            "div",
            {
              style: {
                fontSize: "20px",
                color: "#f1f5f9",
                marginTop: "6px",
                fontWeight: 600,
              },
            },
            subtitle
          ),
          h(
            "div",
            {
              style: {
                fontSize: "18px",
                color: "#94a3b8",
                marginTop: "6px",
              },
            },
            agentIdentityLine
          )
        ),
        headshotSrc
          ? h(
              "div",
              {
                key: "headshot",
                style: {
                  width: "134px",
                  height: "134px",
                  borderRadius: "67px",
                  overflow: "hidden",
                  border: "4px solid #fbbf24",
                  backgroundColor: "#1e293b",
                  display: "flex",
                },
              },
              h("img", {
                src: headshotSrc,
                alt: agentName,
                width: 134,
                height: 134,
                style: {
                  width: "134px",
                  height: "134px",
                  objectFit: "cover",
                },
              })
            )
          : null,
      ].filter(Boolean);

      overlayNode = h(
        "div",
        {
          style: {
            position: "absolute",
            top: "0px",
            left: "0px",
            right: "0px",
            bottom: "0px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          },
        },
        h(
          "div",
          { style: { display: "flex", padding: "30px 36px" } },
          h(
            "div",
            {
              style: {
                backgroundColor: "rgba(0, 0, 0, 0.86)",
                border: "2px solid #fbbf24",
                color: "#fde68a",
                padding: "8px 20px",
                borderRadius: "6px",
                fontSize: "18px",
                fontWeight: 800,
                textTransform: "uppercase",
                display: "flex",
              },
            },
            transition
          )
        ),
        h(
          "div",
          {
            style: {
              width: "1200px",
              backgroundImage:
                "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.88) 40%, rgba(0,0,0,0.96) 100%)",
              padding: "56px 40px 28px 40px",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
            },
          },
          ...bottomChildren
        )
      );
    } else if (template === "split_badge") {
      const bottomChildren = [
        h(
          "div",
          {
            key: "text",
            style: {
              display: "flex",
              flexDirection: "column",
              maxWidth: "950px",
            },
          },
          h(
            "div",
            {
              style: {
                fontSize: "21px",
                fontWeight: 800,
                color: "#fcd34d",
                textTransform: "uppercase",
              },
            },
            subtitle
          ),
          h(
            "div",
            {
              style: {
                fontSize: "18px",
                color: "#e2e8f0",
                marginTop: "4px",
                fontWeight: 600,
              },
            },
            agentIdentityLine
          )
        ),
        headshotSrc
          ? h(
              "div",
              {
                key: "headshot",
                style: {
                  width: "110px",
                  height: "110px",
                  borderRadius: "55px",
                  overflow: "hidden",
                  border: "4px solid #ffffff",
                  backgroundColor: "#1e293b",
                  display: "flex",
                },
              },
              h("img", {
                src: headshotSrc,
                alt: agentName,
                width: 110,
                height: 110,
                style: {
                  width: "110px",
                  height: "110px",
                  objectFit: "cover",
                },
              })
            )
          : null,
      ].filter(Boolean);

      overlayNode = h(
        "div",
        {
          style: {
            position: "absolute",
            top: "0px",
            left: "0px",
            right: "0px",
            bottom: "0px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          },
        },
        h(
          "div",
          { style: { display: "flex", paddingTop: "28px" } },
          h(
            "div",
            {
              style: {
                backgroundColor: color,
                color: "#ffffff",
                padding: "14px 38px 14px 32px",
                borderTopRightRadius: "40px",
                borderBottomRightRadius: "40px",
                fontSize: "25px",
                fontWeight: 800,
                textTransform: "uppercase",
                display: "flex",
              },
            },
            title
          )
        ),
        h(
          "div",
          {
            style: {
              width: "1200px",
              backgroundColor: "rgba(10, 15, 28, 0.92)",
              borderTop: "3px solid rgba(255,255,255,0.22)",
              padding: "18px 38px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            },
          },
          ...bottomChildren
        )
      );
    } else if (template === "minimal_bar") {
      const leftChildren = [
        headshotSrc
          ? h(
              "div",
              {
                key: "headshot",
                style: {
                  width: "72px",
                  height: "72px",
                  borderRadius: "36px",
                  overflow: "hidden",
                  border: "3px solid #ffffff",
                  marginRight: "18px",
                  display: "flex",
                },
              },
              h("img", {
                src: headshotSrc,
                alt: agentName,
                width: 72,
                height: 72,
                style: {
                  width: "72px",
                  height: "72px",
                  objectFit: "cover",
                },
              })
            )
          : null,
        h(
          "div",
          {
            key: "identity",
            style: { fontSize: "21px", fontWeight: 700, display: "flex" },
          },
          agentIdentityLine
        ),
      ].filter(Boolean);

      const barChildren = [
        h(
          "div",
          { key: "left", style: { display: "flex", alignItems: "center" } },
          ...leftChildren
        ),
        logoSrc
          ? h("img", {
              key: "logo",
              src: logoSrc,
              alt: brokerage || "Brokerage",
              width: 140,
              height: 48,
              style: {
                width: "140px",
                height: "48px",
                objectFit: "contain",
              },
            })
          : null,
      ].filter(Boolean);

      overlayNode = h(
        "div",
        {
          style: {
            position: "absolute",
            top: "0px",
            left: "0px",
            right: "0px",
            bottom: "0px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          },
        },
        h(
          "div",
          { style: { display: "flex", padding: "28px 32px" } },
          h(
            "div",
            {
              style: {
                backgroundColor: color,
                color: "#ffffff",
                padding: "10px 22px",
                borderRadius: "12px",
                fontSize: "21px",
                fontWeight: 800,
                textTransform: "uppercase",
                display: "flex",
              },
            },
            transition
          )
        ),
        h(
          "div",
          {
            style: {
              width: "1200px",
              backgroundColor: "rgba(0, 0, 0, 0.82)",
              padding: "14px 34px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              color: "#ffffff",
            },
          },
          ...barChildren
        )
      );
    }

    const rootChildren = [backgroundNode, overlayNode].filter(Boolean);

    return new ImageResponse(
      h(
        "div",
        {
          style: {
            width: "1200px",
            height: "628px",
            display: "flex",
            position: "relative",
            backgroundColor: "#0f172a",
            overflow: "hidden",
            fontFamily: "sans-serif",
          },
        },
        ...rootChildren
      ),
      {
        width: 1200,
        height: 628,
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to render banner image." },
      { status: 500 }
    );
  }
}
'@

$fullPath = Join-Path (Get-Location) "src\app\api\ads\render-banner\route.ts"
[System.IO.File]::WriteAllText($fullPath, $routeCode, (New-Object System.Text.UTF8Encoding($false)))

Get-Content $fullPath -TotalCount 3
npm run build
git add -A
git commit -m "Re-add clean BOM-free render-banner route"
git push