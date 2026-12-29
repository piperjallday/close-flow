import { createClient } from "@supabase/supabase-js";

export type ActivityLogCategory =
  | "sms_outbound"
  | "email_outbound"
  | "sms_inbound"
  | "ai_call"
  | "deal_congrats"
  | "dnc_optout"
  | "social_auto";

export async function recordActivityLog(params: {
  tenantId?: string | null;
  leadId?: string | null;
  leadName?: string | null;
  leadPhone?: string | null;
  category: ActivityLogCategory;
  title: string;
  detail?: string | null;
  status?: string;
  href?: string;
  metadata?: Record<string, any>;
}) {
  try {
    if (!params.tenantId) return;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;

    const admin = createClient(url, key);
    await admin.from("activity_logs").insert([
      {
        tenant_id: params.tenantId,
        lead_id: params.leadId || null,
        lead_name: params.leadName || null,
        lead_phone: params.leadPhone || null,
        category: params.category,
        title: params.title,
        detail: params.detail ? String(params.detail).slice(0, 2000) : null,
        status: params.status || "sent",
        href: params.href || "/leads",
        metadata: params.metadata || {},
      },
    ]);
  } catch (err) {
    console.warn("Activity log note:", err);
  }
}