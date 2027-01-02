import { createClient as createAdminClient } from "@supabase/supabase-js";
import PitchPreviewClient from "./PitchPreviewClient";

export const dynamic = "force-dynamic";

export default async function PitchPreviewPage({
  params,
}: {
  params: Promise<{ leadId: string }>;
}) {
  const { leadId } = await params;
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
  if (!lead || !wl?.propertyAddress) {
    return (
      <div className="min-h-screen bg-[#0D1014] text-white flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-2">
          <h1 className="text-xl font-bold">Marketing Preview Not Found</h1>
          <p className="text-sm text-gray-400">
            This private listing preview link is no longer active or hasn&apos;t been published yet.
          </p>
        </div>
      </div>
    );
  }

  const { data: tenant } = await admin
    .from("tenants")
    .select("*")
    .eq("id", lead.tenant_id)
    .maybeSingle();

  const sellerFirstName = String(lead.full_name || "Homeowner").trim().split(/\s+/)[0] || "Homeowner";
  const agentName = String(tenant?.agent_name || tenant?.name || "Your Agent").trim();
  const brokerage = String(tenant?.brokerage || "").trim();
  const agentPhone = String(tenant?.agent_alert_phone || tenant?.mainline_phone_number || "").trim();
  const agentPhotoUrl = String(tenant?.logo_url || tenant?.agent_photo_url || "").trim();

  return (
    <PitchPreviewClient
      leadId={lead.id}
      sellerFirstName={sellerFirstName}
      propertyAddress={wl.propertyAddress}
      streetShort={wl.streetShort || wl.propertyAddress}
      priceRange={wl.priceRange || ""}
      frontPhotoUrl={wl.frontPhotoUrl || ""}
      highlights={Array.isArray(wl.highlights) ? wl.highlights : []}
      decisionDayLabel={wl.decisionDayLabel || "your follow-up"}
      agentName={agentName}
      brokerage={brokerage}
      agentPhone={agentPhone}
      agentPhotoUrl={agentPhotoUrl}
    />
  );
}