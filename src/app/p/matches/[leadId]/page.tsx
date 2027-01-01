import { createClient as createAdminClient } from "@supabase/supabase-js";
import { pullLiveMatchesForZipDrip } from "@/lib/zipDripEngine";
import MatchGalleryClient from "./MatchGalleryClient";

export const dynamic = "force-dynamic";

export default async function LeadMatchesPage({
  params,
}: {
  params: Promise<{ leadId: string }>;
}) {
  const { leadId } = await params;

  const supabase = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: lead } = await supabase
    .from("leads")
    .select("*")
    .eq("id", leadId)
    .maybeSingle();

  if (!lead) {
    return (
      <div className="min-h-screen bg-[#0B0E14] text-white flex items-center justify-center p-6">
        <p className="text-sm text-gray-400">Property watchlist not found.</p>
      </div>
    );
  }

  const { data: tenant } = await supabase
    .from("tenants")
    .select("*")
    .eq("id", lead.tenant_id)
    .maybeSingle();

  const zd = (lead.qualification_data?.zip_drip || {}) as Record<string, any>;
  const zipCodes: string[] = Array.isArray(zd.zipCodes) ? zd.zipCodes : [];
  const towns: string[] = Array.isArray(zd.towns) ? zd.towns : [];

  let matches = Array.isArray(zd.cachedMatches) ? zd.cachedMatches : [];
  if (matches.length === 0 && zipCodes.length > 0) {
    matches = await pullLiveMatchesForZipDrip({
      supabase,
      tenantId: lead.tenant_id,
      zipCodes,
      maxPrice: Number(zd.maxPrice || 0) || undefined,
      minBeds: Number(zd.minBeds || 0) || undefined,
      minBaths: Number(zd.minBaths || 0) || undefined,
      sortCheapest: Boolean(zd.sortCheapest),
      limit: 16,
    });
  }

  const rawFirst = String(lead.full_name || "").trim().split(/\s+/)[0] || "";
  const firstName = /^(sms|inbound|unnamed|lead|prospect)/i.test(rawFirst) ? "" : rawFirst;

  return (
    <MatchGalleryClient
      leadId={lead.id}
      firstName={firstName}
      agentName={tenant?.agent_name || "Frankie Guerrido"}
      brokerageName={tenant?.brokerage || tenant?.name || "Real Estate"}
      agentPhone={
        tenant?.twilio_phone_number ||
        tenant?.mainline_phone_number ||
        tenant?.business_phone ||
        ""
      }
      brandColor={tenant?.brand_color || "#16a34a"}
      zipCodes={zipCodes}
      towns={towns}
      initialConfirmed={Boolean(zd.confirmed)}
      matches={matches}
    />
  );
}