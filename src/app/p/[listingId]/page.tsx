import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import PropertySiteClient from "./PropertySiteClient";

export const dynamic = "force-dynamic";

export default async function SinglePropertyPage({
  params,
}: {
  params: Promise<{ listingId: string }>;
}) {
  const { listingId } = await params;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: listing } = await supabase
    .from("listings")
    .select("*")
    .eq("id", listingId)
    .maybeSingle();

  if (!listing) {
    notFound();
  }

  let tenant: any = null;
  if (listing.tenant_id) {
    const { data } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", listing.tenant_id)
      .maybeSingle();
    tenant = data;
  }

  return <PropertySiteClient listing={listing} tenant={tenant || {}} />;
}