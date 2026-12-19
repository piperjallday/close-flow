import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantID: string }>;
}): Promise<Metadata> {
  const { tenantID } = await params;

  let brokerage = "Local Real Estate Team";
  if (
    tenantID &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    (process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    const { data: tenant } = await supabase
      .from("tenants")
      .select("name, brokerage")
      .eq("id", tenantID)
      .maybeSingle();

    brokerage = tenant?.brokerage?.trim() || tenant?.name?.trim() || brokerage;
  }

  return {
    title: `Free Home Value Estimate | ${brokerage}`,
    description: `See your estimated home value, recent neighborhood comparable sales, and net-proceeds breakdown from ${brokerage}.`,
    openGraph: {
      title: `Free Home Value Estimate | ${brokerage}`,
      description: `Request a custom comparable sales & home equity breakdown from ${brokerage}.`,
      type: "website",
    },
  };
}

export default function ValuationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}