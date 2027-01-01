import { createClient as createAdminClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";
import { canContactLeadNow } from "@/lib/complianceSchedule";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

export async function runZipDripConfirmationReminders(): Promise<{
  checked: number;
  sent: number;
  skipped: number;
}> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return { checked: 0, sent: 0, skipped: 0 };
  }

  const supabase = createAdminClient(supabaseUrl, serviceKey);
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const { data: leads } = await supabase
    .from("leads")
    .select("id, tenant_id, full_name, phone, status, sms_opted_out, qualification_data")
    .neq("status", "Archived / DNC")
    .not("phone", "is", null)
    .limit(500);

  if (!leads || leads.length === 0) {
    return { checked: 0, sent: 0, skipped: 0 };
  }

  // Pre-filter leads eligible for the 1-time 48h reminder
  const candidates = leads.filter((l: any) => {
    if (l.sms_opted_out) return false;
    const qd = (l.qualification_data || {}) as Record<string, any>;
    const zd = (qd.zip_drip || {}) as Record<string, any>;
    if (!zd.enabled || zd.confirmed || zd.confirmationReminderSentAt) return false;
    if (qd.photos_link_opened || Number(zd.openCount || 0) > 0) return false;
    if (!zd.lastSentAt) return false;

    const sentMs = new Date(zd.lastSentAt).getTime();
    if (!Number.isFinite(sentMs)) return false;
    const hoursSince = (nowMs - sentMs) / (3600 * 1000);
    // Only remind between 48 hours and 14 days after the initial match text
    return hoursSince >= 48 && hoursSince <= 24 * 14;
  });

  if (candidates.length === 0) {
    return { checked: leads.length, sent: 0, skipped: leads.length };
  }

  // Load tenants once
  const tenantIds = Array.from(new Set(candidates.map((c: any) => c.tenant_id).filter(Boolean)));
  const { data: tenants } = await supabase
    .from("tenants")
    .select("id, timezone, twilio_phone_number, mainline_phone_number")
    .in("id", tenantIds);
  const tenantMap = new Map<string, any>((tenants || []).map((t: any) => [t.id, t]));

  let sent = 0;
  let skipped = 0;

  for (const lead of candidates) {
    const tenant = tenantMap.get(lead.tenant_id);
    if (!tenant) {
      skipped++;
      continue;
    }

    // Respect daytime outreach compliance hours
    const tz = tenant.timezone || "America/New_York";
    if (!canContactLeadNow(now, tz).allowed) {
      skipped++;
      continue;
    }

    const qd = (lead.qualification_data || {}) as Record<string, any>;
    const zd = (qd.zip_drip || {}) as Record<string, any>;

    // Skip if the lead already sent an inbound SMS after the match link went out
    const { data: recentInbound } = await supabase
      .from("lead_messages")
      .select("id")
      .eq("lead_id", lead.id)
      .eq("direction", "INBOUND")
      .gt("created_at", zd.lastSentAt)
      .limit(1);

    if (recentInbound && recentInbound.length > 0) {
      skipped++;
      continue;
    }

    const fromPhone =
      formatE164(
        tenant.twilio_phone_number ||
          tenant.mainline_phone_number ||
          process.env.TWILIO_PHONE_NUMBER
      ) || "";
    const toPhone = formatE164(lead.phone) || "";
    if (!fromPhone || !toPhone) {
      skipped++;
      continue;
    }

    const rawFirst = String(lead.full_name || "").trim().split(/\s+/)[0] || "";
    const firstName =
      !rawFirst || /^(sms|inbound|unnamed|lead|prospect)/i.test(rawFirst)
        ? "there"
        : rawFirst;

    const towns: string[] = Array.isArray(zd.towns) ? zd.towns : [];
    const zips: string[] = Array.isArray(zd.zipCodes) ? zd.zipCodes : [];
    const areaLabel =
      towns.length > 0
        ? towns.slice(0, 3).join(", ")
        : zips.length > 0
        ? `ZIP ${zips.slice(0, 3).join(", ")}`
        : "your area";

    const matchUrl = zd.matchPageUrl || `${SITE_URL}/p/matches/${lead.id}`;
    const body = `Hey ${firstName}, just making sure that list of homes in ${areaLabel} came through okay: ${matchUrl} — let me know if you want me to tweak the areas or price range! (Reply STOP to opt out)`;

    const ok = await sendTwilioSms({ to: toPhone, from: fromPhone, body });
    if (!ok) {
      skipped++;
      continue;
    }

    sent++;

    await supabase.from("lead_messages").insert([
      {
        lead_id: lead.id,
        direction: "OUTBOUND",
        body: `[Zip Drip 48h Reminder] ${body}`,
      },
    ]);

    await supabase
      .from("leads")
      .update({
        qualification_data: {
          ...qd,
          zip_drip: {
            ...zd,
            confirmationReminderSentAt: nowIso,
          },
        },
        last_contacted_at: nowIso,
        last_activity_label: "Sent 48h Zip Drip Reminder",
        last_activity_at: nowIso,
      })
      .eq("id", lead.id);
  }

  return { checked: leads.length, sent, skipped };
}