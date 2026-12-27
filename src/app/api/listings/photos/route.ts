import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const SKIP_KEY_REGEX = /headshot|logo|avatar|agent_photo|qr_code|favicon/i;
const IMAGE_HINT_REGEX =
  /\.(?:jpe?g|png|webp|avif)(?:\?|$)|\/storage\/v1\/object\/public\/|unsplash\.com|cloudinary|amazonaws|mls|zillow|rdcpix|supabase\.co\/storage/i;

function collectImageUrlsDeep(val: any, urls: string[], parentKey = "") {
  if (!val || SKIP_KEY_REGEX.test(parentKey)) return;

  if (typeof val === "string") {
    const trimmed = val.trim();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        collectImageUrlsDeep(parsed, urls, parentKey);
        return;
      } catch {}
    }
    if (
      /^https?:\/\//i.test(trimmed) &&
      !/\.(?:mp4|webm|mov|pdf)(?:\?|$)/i.test(trimmed) &&
      (IMAGE_HINT_REGEX.test(trimmed) || /photo|image|gallery|media|pic|thumb|cover|url/i.test(parentKey))
    ) {
      urls.push(trimmed);
    }
    return;
  }

  if (Array.isArray(val)) {
    for (const item of val) collectImageUrlsDeep(item, urls, parentKey);
    return;
  }

  if (typeof val === "object") {
    for (const [k, v] of Object.entries(val)) {
      if (k === "id" || k === "tenant_id" || k === "slug") continue;
      collectImageUrlsDeep(v, urls, k);
    }
  }
}

export async function GET(req: NextRequest) {
  try {
    const listingId = (req.nextUrl.searchParams.get("listingId") || "").trim();
    if (!listingId) {
      return NextResponse.json({ error: "listingId required" }, { status: 400 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: listing } = await supabase
      .from("listings")
      .select("*")
      .eq("id", listingId)
      .maybeSingle();

    const found: string[] = [];
    if (listing) {
      // Put primary cover image first if present, then scan every column/JSONB field on the row
      if (typeof listing.image_url === "string" && /^https?:\/\//i.test(listing.image_url)) {
        found.push(listing.image_url.trim());
      }
      collectImageUrlsDeep(listing, found);
    }

    // Also probe common relational child photo tables in case gallery rows live outside `listings`
    const childTables = [
      "listing_photos",
      "property_photos",
      "listing_images",
      "listing_media",
    ];
    for (const tbl of childTables) {
      const { data: rows, error } = await supabase
        .from(tbl)
        .select("*")
        .eq("listing_id", listingId)
        .limit(150);
      if (!error && Array.isArray(rows) && rows.length > 0) {
        collectImageUrlsDeep(rows, found, "photo_url");
      }
    }

    const uniquePhotos = Array.from(new Set(found));
    return NextResponse.json({
      ok: true,
      count: uniquePhotos.length,
      photos: uniquePhotos,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Could not load listing photos", photos: [] },
      { status: 500 }
    );
  }
}