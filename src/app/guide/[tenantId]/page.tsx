import { createClient } from "@supabase/supabase-js";
import GuideCaptureClient from "./GuideCaptureClient";

export const dynamic = "force-dynamic";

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