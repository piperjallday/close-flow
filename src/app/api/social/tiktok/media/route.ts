import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const src = searchParams.get("src");

  if (!src || !src.startsWith("https://")) {
    return new NextResponse("Invalid video source", { status: 400 });
  }

  const upstream = await fetch(src);
  if (!upstream.ok || !upstream.body) {
    return new NextResponse("Upstream video not found", { status: 404 });
  }

  const headers = new Headers();
  headers.set(
    "Content-Type",
    upstream.headers.get("Content-Type") || "video/mp4"
  );
  const len = upstream.headers.get("Content-Length");
  if (len) headers.set("Content-Length", len);
  headers.set("Cache-Control", "public, max-age=3600");

  return new NextResponse(upstream.body, { status: 200, headers });
}
