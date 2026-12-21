import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = String(req.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 2) {
    return NextResponse.json({ cities: [] });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=us&limit=6&q=${encodeURIComponent(
      q
    )}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "OperReach-AdStudio/1.0" },
      cache: "no-store",
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json({ cities: [] });
    }

    const raw = await res.json();
    const seen = new Set<string>();
    const cities: string[] = [];

    for (const item of Array.isArray(raw) ? raw : []) {
      const addr = item.address || {};
      const city =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.county ||
        "";
      const state = addr.state || "";
      if (!city || !state) continue;

      const label = `${city}, ${state}, United States`;
      if (!seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        cities.push(label);
      }
    }

    return NextResponse.json({ cities });
  } catch {
    return NextResponse.json({ cities: [] });
  }
}