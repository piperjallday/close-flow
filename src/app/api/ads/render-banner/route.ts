import React from "react";
import { NextRequest, NextResponse } from "next/server";
import { ImageResponse } from "next/og";

export const runtime = "nodejs";

type BannerTemplateId =
  | "classic_ribbon"
  | "photo_collage"
  | "framed_showcase"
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
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url.trim(), {
      signal: controller.signal,
      headers: {
        Accept: "image/png,image/jpeg,image/webp,image/*;q=0.8",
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
    if (buf.byteLength === 0 || buf.byteLength > 8 * 1024 * 1024) {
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
    const rawImageUrl2 = sp.get("imageUrl2");
    const rawImageUrl3 = sp.get("imageUrl3");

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

    const [bgSrc, bgSrc2, bgSrc3, headshotSrc, logoSrc] = await Promise.all([
      fetchAsDataUrl(rawImageUrl),
      template === "photo_collage"
        ? fetchAsDataUrl(rawImageUrl2)
        : Promise.resolve(null),
      template === "photo_collage"
        ? fetchAsDataUrl(rawImageUrl3)
        : Promise.resolve(null),
      template === "none"
        ? Promise.resolve(null)
        : fetchAsDataUrl(sp.get("headshotUrl")),
      template === "minimal_bar" ||
      template === "photo_collage" ||
      template === "framed_showcase"
        ? fetchAsDataUrl(sp.get("logoUrl"))
        : Promise.resolve(null),
    ]);

    const contactLine = [phone, email].filter(Boolean).join("   •   ");
    const agentIdentityLine = [agentName, brokerage, phone]
      .filter(Boolean)
      .join("  ·  ");

    // SPECIAL FULL-CANVAS LAYOUT: Multi-Photo Collage + Clean Agent Footer
    if (template === "photo_collage") {
      const tile2 = bgSrc2 || bgSrc;
      const tile3 = bgSrc3 || bgSrc;

      return new ImageResponse(
        h(
          "div",
          {
            style: {
              width: "1200px",
              height: "628px",
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#ffffff",
              fontFamily: "sans-serif",
            },
          },
          // Top Photo Grid (516px tall)
          h(
            "div",
            {
              style: {
                width: "1200px",
                height: "516px",
                display: "flex",
                position: "relative",
                backgroundColor: "#0f172a",
              },
            },
            // Main Left Photo (760px)
            h(
              "div",
              {
                style: {
                  width: "760px",
                  height: "516px",
                  display: "flex",
                  overflow: "hidden",
                  borderRight: "6px solid #ffffff",
                },
              },
              bgSrc
                ? h("img", {
                    src: bgSrc,
                    alt: "Main Photo",
                    width: 760,
                    height: 516,
                    style: {
                      width: "760px",
                      height: "516px",
                      objectFit: "cover",
                    },
                  })
                : h(
                    "div",
                    {
                      style: {
                        width: "760px",
                        height: "516px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#94a3b8",
                        fontSize: "28px",
                      },
                    },
                    title
                  )
            ),
            // Right Stacked 2 Photos (440px)
            h(
              "div",
              {
                style: {
                  width: "440px",
                  height: "516px",
                  display: "flex",
                  flexDirection: "column",
                },
              },
              h(
                "div",
                {
                  style: {
                    width: "440px",
                    height: "258px",
                    display: "flex",
                    overflow: "hidden",
                    borderBottom: "6px solid #ffffff",
                  },
                },
                tile2
                  ? h("img", {
                      src: tile2,
                      alt: "Photo 2",
                      width: 440,
                      height: 258,
                      style: {
                        width: "440px",
                        height: "258px",
                        objectFit: "cover",
                      },
                    })
                  : null
              ),
              h(
                "div",
                {
                  style: {
                    width: "440px",
                    height: "258px",
                    display: "flex",
                    overflow: "hidden",
                  },
                },
                tile3
                  ? h("img", {
                      src: tile3,
                      alt: "Photo 3",
                      width: 440,
                      height: 258,
                      style: {
                        width: "440px",
                        height: "258px",
                        objectFit: "cover",
                      },
                    })
                  : null
              )
            ),
            // Top-left status ribbon
            h(
              "div",
              {
                style: {
                  position: "absolute",
                  top: "24px",
                  left: "24px",
                  backgroundColor: color,
                  color: "#ffffff",
                  padding: "10px 24px",
                  borderRadius: "8px",
                  fontSize: "22px",
                  fontWeight: 800,
                  textTransform: "uppercase",
                  display: "flex",
                },
              },
              title
            )
          ),
          // Crisp White Bottom Agent Strip (112px tall)
          h(
            "div",
            {
              style: {
                width: "1200px",
                height: "112px",
                backgroundColor: "#ffffff",
                borderTop: `6px solid ${color}`,
                padding: "0px 36px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              },
            },
            h(
              "div",
              { style: { display: "flex", alignItems: "center" } },
              headshotSrc
                ? h(
                    "div",
                    {
                      style: {
                        width: "82px",
                        height: "82px",
                        borderRadius: "41px",
                        overflow: "hidden",
                        border: `3px solid ${color}`,
                        marginRight: "20px",
                        display: "flex",
                      },
                    },
                    h("img", {
                      src: headshotSrc,
                      alt: agentName,
                      width: 82,
                      height: 82,
                      style: {
                        width: "82px",
                        height: "82px",
                        objectFit: "cover",
                        objectPosition: "top center",
                      },
                    })
                  )
                : null,
              h(
                "div",
                { style: { display: "flex", flexDirection: "column" } },
                h(
                  "div",
                  {
                    style: {
                      fontSize: "24px",
                      fontWeight: 800,
                      color: "#0f172a",
                    },
                  },
                  agentName
                ),
                h(
                  "div",
                  {
                    style: {
                      fontSize: "17px",
                      fontWeight: 600,
                      color: "#475569",
                      marginTop: "2px",
                    },
                  },
                  [brokerage, phone, email].filter(Boolean).join("  •  ")
                )
              )
            ),
            logoSrc
              ? h("img", {
                  src: logoSrc,
                  alt: brokerage || "Brokerage",
                  width: 150,
                  height: 60,
                  style: {
                    width: "150px",
                    height: "60px",
                    objectFit: "contain",
                  },
                })
              : h(
                  "div",
                  {
                    style: {
                      backgroundColor: color,
                      color: "#ffffff",
                      padding: "10px 20px",
                      borderRadius: "8px",
                      fontSize: "16px",
                      fontWeight: 800,
                      textTransform: "uppercase",
                      display: "flex",
                    },
                  },
                  transition
                )
          )
        ),
        { width: 1200, height: 628 }
      );
    }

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

    if (template === "framed_showcase") {
      overlayNode = h(
        "div",
        {
          style: {
            position: "absolute",
            top: "18px",
            left: "18px",
            right: "18px",
            bottom: "18px",
            border: "5px solid rgba(255,255,255,0.92)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          },
        },
        h(
          "div",
          {
            style: {
              display: "flex",
              justifyContent: "center",
              paddingTop: "18px",
            },
          },
          h(
            "div",
            {
              style: {
                backgroundColor: color,
                color: "#ffffff",
                padding: "10px 28px",
                borderRadius: "999px",
                fontSize: "20px",
                fontWeight: 800,
                textTransform: "uppercase",
                border: "3px solid #ffffff",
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
              width: "100%",
              backgroundColor: "rgba(15, 23, 42, 0.92)",
              padding: "20px 34px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              color: "#ffffff",
            },
          },
          h(
            "div",
            { style: { display: "flex", flexDirection: "column", maxWidth: "880px" } },
            h(
              "div",
              {
                style: {
                  fontSize: "30px",
                  fontWeight: 800,
                  textTransform: "uppercase",
                },
              },
              title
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
              [subtitle, phone].filter(Boolean).join("  •  ")
            )
          ),
          headshotSrc
            ? h(
                "div",
                {
                  style: {
                    width: "110px",
                    height: "110px",
                    borderRadius: "55px",
                    overflow: "hidden",
                    border: `4px solid ${color}`,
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
                    objectPosition: "top center",
                  },
                })
              )
            : null
        )
      );
    } else if (template === "classic_ribbon") {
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
                  objectPosition: "top center",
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
                  objectPosition: "top center",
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
                  objectPosition: "top center",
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
                  objectPosition: "top center",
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
                  objectPosition: "top center",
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