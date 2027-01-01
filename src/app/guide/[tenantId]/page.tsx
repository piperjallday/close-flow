import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import GuideCaptureClient from "./GuideCaptureClient";

export const dynamic = "force-dynamic";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

const TOPIC_META: Record<string, { title: string; subtitle: string; badge: string }> = {
  seller_mistakes: {
    title: "5 Low-Cost Upgrades That Add Real Appraisal Value",
    subtitle: "Free local home seller prep & equity maximization guide.",
    badge: "HOME SELLER GUIDE",
  },
  what_money_buys: {
    title: "Local Neighborhood & Home Buyer Insider Guide",
    subtitle: "Compare neighborhood trends, HOA/CDD tips & buying power.",
    badge: "HOME BUYER GUIDE",
  },
  after_offer: {
    title: "The 4-Point Inspection & Closing Checklist",
    subtitle: "What every Florida buyer & seller should check before closing.",
    badge: "INSPECTION CHECKLIST",
  },
  credit_score: {
    title: "Smart Financing & Credit Score Homebuyer Guide",
    subtitle: "Flexible loan options and fast qualifying score strategies.",
    badge: "FINANCING GUIDE",
  },
  down_payment: {
    title: "Low Down-Payment & Closing Cost Programs Guide",
    subtitle: "Explore 3%–3.5% down options and local buyer assistance.",
    badge: "BUYER PROGRAMS",
  },
  default: {
    title: "Free Local Real Estate & Market Insider Guide",
    subtitle: "Step-by-step home buying, selling & equity insights.",
    badge: "LOCAL MARKET GUIDE",
  },
};

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<{ topic?: string; area?: string }>;
}): Promise<Metadata> {
  const { tenantId } = await params;
  const sp = await searchParams;
  const topicKey = String(sp?.topic || "default");
  const metaInfo = TOPIC_META[topicKey] || TOPIC_META.default;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: tenant } = await supabase
    .from("tenants")
    .select("name, brokerage, agent_name, agent_headshot_url, brand_color, mainline_phone_number, business_phone")
    .eq("id", tenantId)
    .maybeSingle();

  const agentName = tenant?.agent_name || "Local Real Estate Specialist";
  const brokerageName = tenant?.brokerage || tenant?.name || "Real Estate";
  const phone = tenant?.mainline_phone_number || tenant?.business_phone || "";

  const ogCard = new URL(`${SITE_URL}/api/social/render-card`);
  ogCard.searchParams.set("id", topicKey);
  ogCard.searchParams.set("title", metaInfo.title);
  ogCard.searchParams.set("body", metaInfo.subtitle);
  ogCard.searchParams.set("badge", metaInfo.badge);
  ogCard.searchParams.set("agentName", agentName);
  ogCard.searchParams.set("brokerage", brokerageName);
  ogCard.searchParams.set("phone", phone);
  ogCard.searchParams.set("brandColor", tenant?.brand_color || "#0EA5E9");
  if (tenant?.agent_headshot_url) {
    ogCard.searchParams.set("headshotUrl", tenant.agent_headshot_url);
  }

  const fullTitle = `${metaInfo.title} | ${agentName} • ${brokerageName}`;

  return {
    title: fullTitle,
    description: metaInfo.subtitle,
    openGraph: {
      title: fullTitle,
      description: metaInfo.subtitle,
      images: [{ url: ogCard.toString(), width: 1080, height: 1080 }],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: metaInfo.subtitle,
      images: [ogCard.toString()],
    },
  };
}

export default async function GuidePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<{ topic?: string; area?: string }>;
}) {
  const { tenantId } = await params;
  const sp = await searchParams;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: tenant } = await supabase
    .from("tenants")
    .select("name, brokerage, agent_name, agent_headshot_url, brand_color, booking_url")
    .eq("id", tenantId)
    .maybeSingle();

  const agentName = tenant?.agent_name || "Your Local Real Estate Specialist";
  const brokerageName = tenant?.brokerage || tenant?.name || "Real Estate Team";
  const brandColor = tenant?.brand_color || "#0EA5E9";

  return (
    <GuideCaptureClient
      tenantId={tenantId}
      agentName={agentName}
      brokerageName={brokerageName}
      agentHeadshotUrl={tenant?.agent_headshot_url || ""}
      brandColor={brandColor}
      topicKey={String(sp?.topic || "default")}
      defaultArea={String(sp?.area || "Jacksonville, FL")}
      bookingUrl={tenant?.booking_url || ""}
    />
  );
}