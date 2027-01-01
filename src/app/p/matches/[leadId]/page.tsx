import { createClient as createAdminClient } from "@supabase/supabase-js";
import {
  pullLiveMatchesForZipDrip,
  isLandDrip,
  analyzeTextForLeadProfile,
  mergeZipDripEnrollment,
} from "@/lib/zipDripEngine";
import MatchGalleryClient from "./MatchGalleryClient";
import {
  licensedStatesFromTenant,
  evaluateLicensedStateGuard,
  applyLicensedGuardToZipDrip,
  stateListLabel,
  US_STATE_NAMES,
} from "@/lib/licensedStateGuard";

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
        <p className="text-sm text-gray-400">Property search not found.</p>
      </div>
    );
  }

  const { data: tenant } = await supabase
    .from("tenants")
    .select("*")
    .eq("id", lead.tenant_id)
    .maybeSingle();

  const qd = (lead.qualification_data || {}) as Record<string, any>;
  let zd = (qd.zip_drip || {}) as Record<string, any>;
  // Auto-enroll existing leads that were never set up: derive criteria from
  // the location/tag already on the lead so their match page works too.
  if (
    !(Array.isArray(zd.zipCodes) && zd.zipCodes.length > 0) &&
    !(Array.isArray(zd.cityStateQueries) && zd.cityStateQueries.length > 0)
  ) {
    const derived = analyzeTextForLeadProfile(
      `${lead.location || ""} ${lead.tag || ""} ${lead.lead_role || ""}`
    );
    if (derived.zipCodes.length > 0 || derived.cityStateQueries.length > 0) {
      zd = mergeZipDripEnrollment(zd, {
        ...derived,
        maxPrice: derived.maxPrice || Number(lead.estimated_value || 0) || undefined,
      });
    }
  }
  const zipCodes: string[] = Array.isArray(zd.zipCodes) ? zd.zipCodes : [];
  const towns: string[] = Array.isArray(zd.towns) ? zd.towns : [];
  const cityStateQueries: string[] = Array.isArray(zd.cityStateQueries)
    ? zd.cityStateQueries
    : [];

  // Licensed-state guardrail: an existing lead whose criteria target a
  // state outside the workspace's licensed state(s) gets no pull and no
  // out-of-state listings shown until the place is confirmed.
  const licensedStates = licensedStatesFromTenant(tenant);
  const guard = evaluateLicensedStateGuard({
    licensedStates,
    zipDrip: zd,
    locationText: lead.location,
  });
  const outOfServiceArea = guard.status === "out-of-area";
  let serviceAreaNotice: string | null = null;
  if (outOfServiceArea) {
    zd = applyLicensedGuardToZipDrip(zd, guard);
    const detectedName =
      US_STATE_NAMES[guard.outStates[0]] || guard.outStates[0];
    serviceAreaNotice = `Just to confirm — you're looking in ${detectedName}, not ${stateListLabel(licensedStates)}? I'm licensed in ${stateListLabel(licensedStates)}, so I can send you ${stateListLabel(licensedStates)} listings directly. If ${detectedName} is right, I can connect you with a trusted agent there instead. Reply to our text to confirm.`;
    await supabase
      .from("leads")
      .update({
        qualification_data: { ...qd, zip_drip: zd },
      })
      .eq("id", lead.id)
      .then(() => {}, () => {});
  }

  let matches = outOfServiceArea
    ? []
    : Array.isArray(zd.cachedMatches)
      ? zd.cachedMatches
      : [];
  const lastPulledMs = zd.lastPulledAt ? new Date(zd.lastPulledAt).getTime() : 0;
  const isStale = !lastPulledMs || Date.now() - lastPulledMs > 6 * 3600 * 1000;

  if (!outOfServiceArea && (matches.length === 0 || isStale) && (zipCodes.length > 0 || cityStateQueries.length > 0)) {
    const wantLand = isLandDrip(zd);
    const fresh = await pullLiveMatchesForZipDrip({
      supabase,
      tenantId: lead.tenant_id,
      zipCodes,
      cityStateQueries,
      maxPrice: Number(zd.maxPrice || 0) || undefined,
      minBeds: Number(zd.minBeds || 0) || undefined,
      minBaths: Number(zd.minBaths || 0) || undefined,
      sortCheapest: Boolean(zd.sortCheapest),
      wantLand,
      limit: 16,
    });

    // Persist the refresh. If a stale cache exists and the fresh pull came
    // back empty (transient source failure), keep showing the cached homes
    // but still stamp lastPulledAt so we do not hammer the source.
    const keepCached = fresh.length === 0 && matches.length > 0;
    if (!keepCached) matches = fresh;
    await supabase
      .from("leads")
      .update({
        qualification_data: {
          ...qd,
          zip_drip: {
            ...zd,
            enabled: true,
            cachedMatches: matches,
            lastPulledAt: new Date().toISOString(),
          },
        },
      })
      .eq("id", lead.id)
      .then(() => {}, () => {});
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
      maxPrice={Number(zd.maxPrice || 0) || null}
      matches={matches}
      serviceAreaNotice={serviceAreaNotice}
    />
  );
}