import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const {
      tenantId,
      listingId = null,
      caption = "",
      imageUrl = null,
      videoUrl = null,
      platforms = [],
      repostCount = 1,
    } = body;

    if (!tenantId) {
      return NextResponse.json(
        { error: "Missing tenantId." },
        { status: 400 }
      );
    }

    const selectedPlatforms: string[] = Array.isArray(platforms)
      ? platforms.filter((p) => typeof p === "string" && p.trim())
      : [];

    if (selectedPlatforms.length === 0) {
      return NextResponse.json(
        { error: "Select at least one social platform to publish." },
        { status: 400 }
      );
    }

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      req.nextUrl.origin;
    const mediaUrl = videoUrl || imageUrl || null;
    const captureUrl = listingId
      ? `${origin}/p/${listingId}`
      : `${origin}/valuation/${tenantId}`;

    const results = await Promise.all(
      selectedPlatforms.map(async (rawPlatform) => {
        const platform =
          rawPlatform === "youtube" ? "youtube_shorts" : rawPlatform;
        try {
          const pubRes = await fetch(`${origin}/api/social/publish`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              cookie: req.headers.get("cookie") || "",
            },
            body: JSON.stringify({
              tenantId,
              listingId,
              platform,
              caption,
              captureUrl,
              mediaUrl,
              repostCount: Number(repostCount) || 1,
            }),
          });

          const pubData = await pubRes.json().catch(() => ({}));
          if (!pubRes.ok || pubData?.error) {
            return {
              platform: rawPlatform,
              ok: false,
              error:
                pubData?.error ||
                `Publish failed with status ${pubRes.status}`,
            };
          }

          return {
            platform: rawPlatform,
            ok: true,
            data: pubData,
          };
        } catch (err: any) {
          return {
            platform: rawPlatform,
            ok: false,
            error: err?.message || "Network error while publishing.",
          };
        }
      })
    );

    const succeeded = results.filter((r) => r.ok);
    const failed = results.filter((r) => !r.ok);

    if (succeeded.length === 0) {
      const errorSummary = failed
        .map((f) => `${f.platform}: ${f.error}`)
        .join(" | ");
      return NextResponse.json(
        {
          error:
            errorSummary || "Could not publish to any selected social account.",
          results,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      publishedCount: succeeded.length,
      failedCount: failed.length,
      results,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Social publish failed." },
      { status: 500 }
    );
  }
}