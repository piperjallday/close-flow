import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ listingId: string }>;
}): Promise<Metadata> {
  const { listingId } = await params;

  let title = "Property Photos & Private Tour";
  let description = "View full property photos, details, and private showing availability.";
  let image: string | undefined;

  if (
    listingId &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    (process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    const { data: listing } = await supabase
      .from("listings")
      .select("address, price, beds, baths, image_url, tenants(name, brokerage)")
      .eq("id", listingId)
      .maybeSingle();

    if (listing) {
      const t = Array.isArray(listing.tenants) ? listing.tenants[0] : listing.tenants;
      const brokerage = t?.brokerage || t?.name || "Real Estate";
      const priceStr = listing.price ? `$${Number(listing.price).toLocaleString()}` : "";
      title = `${listing.address}${priceStr ? ` — ${priceStr}` : ""} | ${brokerage}`;
      description = `${listing.beds ? `${listing.beds} Beds • ` : ""}${
        listing.baths ? `${listing.baths} Baths • ` : ""
      }Unlock full photos and private tour times with ${brokerage}.`;
      image = listing.image_url || undefined;
    }
  }

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      ...(image ? { images: [{ url: image }] } : {}),
    },
  };
}

export default function PropertyListingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}