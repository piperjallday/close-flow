import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const UPSTREAM_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function buildMediaHeaders(upstream: Response): Headers {
  const headers = new Headers();
  headers.set(
    "Content-Type",
    upstream.headers.get("Content-Type") || "video/mp4"
  );
  const len = upstream.headers.get("Content-Length");
  if (len) headers.set("Content-Length", len);
  const contentRange = upstream.headers.get("Content-Range");
  if (contentRange) headers.set("Content-Range", contentRange);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=3600");
  return headers;
}

export async function HEAD(request: NextRequest) {
  const src = request.nextUrl.searchParams.get("src");
  if (!src || !src.startsWith("https://")) {
    return new NextResponse(null, { status: 400 });
  }

  let upstream = await fetch(src, {
    method: "HEAD",
    headers: { "User-Agent": UPSTREAM_UA, Accept: "video/*,*/*;q=0.8" },
  }).catch(() => null);

  if (!upstream || !upstream.ok) {
    upstream = await fetch(src, {
      method: "GET",
      headers: {
        "User-Agent": UPSTREAM_UA,
        Range: "bytes=0-0",
        Accept: "video/*,*/*;q=0.8",
      },
    }).catch(() => null);
  }

  if (!upstream || (!upstream.ok && upstream.status !== 206)) {
    return new NextResponse(null, { status: 404 });
  }

  const headers = buildMediaHeaders(upstream);
  const cr = upstream.headers.get("Content-Range");
  if (cr && cr.includes("/")) {
    const total = cr.split("/")[1];
    if (total && total !== "*") headers.set("Content-Length", total);
  }
  return new NextResponse(null, { status: 200, headers });
}

export async function GET(request: NextRequest) {
  const src = request.nextUrl.searchParams.get("src");
  if (!src || !src.startsWith("https://")) {
    return new NextResponse("Invalid video source", { status: 400 });
  }

  const reqHeaders: Record<string, string> = {
    "User-Agent": UPSTREAM_UA,
    Accept: "video/*,*/*;q=0.8",
  };
  const range = request.headers.get("range");
  if (range) reqHeaders["Range"] = range;

  const upstream = await fetch(src, { headers: reqHeaders });
  if ((!upstream.ok && upstream.status !== 206) || !upstream.body) {
    return new NextResponse("Upstream video not found", { status: 404 });
  }

  const headers = buildMediaHeaders(upstream);
  return new NextResponse(upstream.body, {
    status: upstream.status === 206 ? 206 : 200,
    headers,
  });
}