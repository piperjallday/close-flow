import type { Metadata } from "next";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import PitchPreviewClient from "./PitchPreviewClient";

export const dynamic = "force-dynamic";

function formatPriceRangeDisplay(raw: string): string {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  // Format bare numbers like "875000-915000" or "900000" into "$875,000 – $915,000"
  const parts = clean.split(/\s*(?:-|–|—|to)\s*/i).filter(Boolean);
  const formatted = parts.map((p) => {
    const digits = p.replace(/[^0-9]/g, "");
    if (digits.length >= 5 && !/[kKmM]/.test(p)) {
      return `$${Number(digits).toLocaleString("en-US")}`;
    }
    return p.startsWith("$") ? p : `$${p}`;
  });
  return formatted.join(" – ");
}

function formatPhoneDisplay(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length === 10) {
    return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  }
  return String(raw || "").trim();
}

async function loadPitchData(leadId: string) {
  const admin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const { data: lead } = await admin
    .from("leads")
    .select("*")
    .eq("id", leadId)
    .maybeSingle();

  const wl = lead?.qualification_data?.win_listing;
  if (!lead || !wl?.propertyAddress) return null;

  const { data: tenant } = await admin
    .from("tenants")
    .select("*")
    .eq("id", lead.tenant_id)
    .maybeSingle();

  return { lead, wl, tenant };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ leadId: string }>;
}): Promise<Metadata> {
  const { leadId } = await params;
  const data = await loadPitchData(leadId);
  if (!data) {
    return {
      title: "Private Marketing Preview",
      description: "Custom property launch strategy and marketing preview.",
    };
  }

  const { lead, wl, tenant } = data;
  const streetShort = String(wl.streetShort || wl.propertyAddress).trim();
  const agentName = String(tenant?.agent_name || tenant?.name || "Your Agent").trim();
  const brokerage = String(tenant?.brokerage || "").trim();
  const sellerFirst = String(lead.full_name || "Homeowner").trim().split(/\s+/)[0] || "Homeowner";
  const priceDisplay = formatPriceRangeDisplay(wl.priceRange || "");

  const title = `${streetShort} — Private Marketing Preview | ${agentName}${brokerage ? ` • ${brokerage}` : ""}`;
  const description = `Custom launch blueprint prepared exclusively for ${sellerFirst}${priceDisplay ? ` • Target Positioning: ${priceDisplay}` : ""}.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      images: wl.frontPhotoUrl ? [{ url: wl.frontPhotoUrl, alt: streetShort }] : [],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: wl.frontPhotoUrl ? [wl.frontPhotoUrl] : [],
    },
  };
}

export default async function PitchPreviewPage({
  params,
}: {
  params: Promise<{ leadId: string }>;
}) {
  const { leadId } = await params;
  const data = await loadPitchData(leadId);

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-2">
          <h1 className="text-xl font-bold">Marketing Preview Not Found</h1>
          <p className="text-sm text-slate-500">
            This private listing preview link is no longer active or hasn&apos;t been published yet.
          </p>
        </div>
      </div>
    );
  }

  const { lead, wl, tenant } = data;
  const sellerFirstName = String(lead.full_name || "Homeowner").trim().split(/\s+/)[0] || "Homeowner";
  const agentName = String(tenant?.agent_name || tenant?.name || "Your Agent").trim();
  const brokerage = String(tenant?.brokerage || "").trim();
  const rawPhone = String(tenant?.agent_alert_phone || tenant?.mainline_phone_number || "").trim();
  const agentHeadshotUrl = String(
    tenant?.agent_headshot_url || tenant?.agent_photo_url || ""
  ).trim();
  const brokerageLogoUrl = String(
    tenant?.brokerage_logo_url || tenant?.logo_url || ""
  ).trim();
  const brandColor = String(tenant?.brand_color || "#1E3A8A").trim();

  return (
    <PitchPreviewClient
      leadId={lead.id}
      sellerFirstName={sellerFirstName}
      propertyAddress={wl.propertyAddress}
      streetShort={wl.streetShort || wl.propertyAddress}
      priceRange={formatPriceRangeDisplay(wl.priceRange || "")}
      frontPhotoUrl={wl.frontPhotoUrl || ""}
      highlights={Array.isArray(wl.highlights) ? wl.highlights : []}
      decisionDayLabel={wl.decisionDayLabel || "your follow-up"}
      agentName={agentName}
      brokerage={brokerage}
      agentPhoneRaw={rawPhone}
      agentPhoneDisplay={formatPhoneDisplay(rawPhone)}
      agentHeadshotUrl={agentHeadshotUrl}
      brokerageLogoUrl={brokerageLogoUrl}
      brandColor={brandColor}
    />
  );
}