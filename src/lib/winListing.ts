import { canContactLeadNow, getNextAllowedOutreachIso } from "@/lib/complianceSchedule";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { sendConnectedEmail } from "@/lib/connectedEmail";
import { formatE164 } from "@/lib/formatE164";
import { recordActivityLog } from "@/lib/activityLogger";

export interface WinListingTouch {
  id: string;
  channel: "SMS" | "Email";
  label: string;
  scheduledAt: string;
  status: "scheduled" | "sent" | "skipped";
  sentAt?: string;
  subject?: string;
  body: string;
}

export interface WinListingCampaign {
  active: boolean;
  status: "active" | "won" | "paused";
  propertyAddress: string;
  streetShort: string;
  priceRange: string;
  frontPhotoUrl: string;
  highlights: string[];
  appointmentDate: string; // YYYY-MM-DD
  decisionDate: string;    // YYYY-MM-DD
  decisionDayLabel: string;
  decisionAssigneeEmail: string;
  decisionAssigneeId?: string | null;
  tcEmail?: string | null;
  previewUrl: string;
  openCount: number;
  lastOpenedAt?: string | null;
  lastOpenAlertAt?: string | null;
  interactions: Array<{ type: string; note?: string; at: string }>;
  touches: WinListingTouch[];
  createdAt: string;
  wonAt?: string | null;
}

export function extractShortStreet(address: string): string {
  const clean = String(address || "").trim();
  if (!clean) return "your home";
  return clean.split(",")[0].trim() || clean;
}

export function formatMetWhenPhrase(appointmentDateStr: string, nowDate: Date = new Date()): string {
  if (!appointmentDateStr) return "recently";
  const [y, m, d] = appointmentDateStr.split("-").map(Number);
  if (!y || !m || !d) return "recently";
  const appt = new Date(y, m - 1, d);
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const diffDays = Math.round((today.getTime() - appt.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays <= 6) {
    const dayName = appt.toLocaleDateString("en-US", { weekday: "long" });
    return `on ${dayName}`;
  }
  return "recently";
}

export function formatDecisionDayLabel(decisionDateStr: string): string {
  if (!decisionDateStr) return "our follow-up";
  const [y, m, d] = decisionDateStr.split("-").map(Number);
  if (!y || !m || !d) return "our follow-up";
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}

export function formatDecisionWeekday(decisionDateStr: string): string {
  if (!decisionDateStr) return "our next chat";
  const [y, m, d] = decisionDateStr.split("-").map(Number);
  if (!y || !m || !d) return "our next chat";
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long" });
}

export function buildWinListingSchedule(params: {
  firstName: string;
  agentName: string;
  brokerage: string;
  streetShort: string;
  propertyAddress: string;
  priceRange: string;
  highlights: string[];
  appointmentDate: string;
  decisionDate: string;
  previewUrl: string;
  timeZone?: string;
  nowMs?: number;
}): WinListingTouch[] {
  const {
    firstName,
    agentName,
    brokerage,
    streetShort,
    priceRange,
    highlights,
    appointmentDate,
    decisionDate,
    previewUrl,
    timeZone = "America/New_York",
    nowMs = Date.now(),
  } = params;

  const now = new Date(nowMs);
  const metPhrase = formatMetWhenPhrase(appointmentDate, now);
  const weekday = formatDecisionWeekday(decisionDate);

  const [dy, dm, dd] = decisionDate.split("-").map(Number);
  const decisionMorning = dy && dm && dd
    ? new Date(dy, dm - 1, dd, 9, 0, 0)
    : new Date(nowMs + 48 * 3600 * 1000);
  const hoursUntilDecision = Math.max(12, (decisionMorning.getTime() - nowMs) / (3600 * 1000));

  const touches: WinListingTouch[] = [];

  // Touch 1: Immediate Preview SMS (or next daytime window)
  const touch1Sms = `Great meeting you ${metPhrase} and seeing ${streetShort}, ${firstName} — you've taken great care of the place. Zero rush before ${weekday}; I mocked up a quick preview of how we'd position and market the home on launch week so you can visualize it: ${previewUrl} — ${agentName}`;
  touches.push({
    id: "touch_1_preview_sms",
    channel: "SMS",
    label: "Marketing Launch Preview SMS",
    scheduledAt: getNextAllowedOutreachIso(now, timeZone),
    status: "scheduled",
    body: touch1Sms,
  });

  const highlightBullets = highlights.length > 0
    ? highlights.map((h) => `• ${h}`).join("\n")
    : "• Strategic pricing & launch-week positioning\n• Professional HD media & targeted social exposure";

  const blueprintEmailSubject = `Launch blueprint + pricing gameplan for ${streetShort}`;
  const blueprintEmailBody = `Hi ${firstName},\n\nThank you again for having me over ${metPhrase} to walk through ${streetShort}. After seeing the home in person, a few things really stood out that we'd highlight front and center to buyers:\n\n${highlightBullets}\n\nTo help you feel 100% confident ahead of ${weekday}, I put together your private Marketing Launch Preview${priceRange ? ` (positioned around ${priceRange})` : ""}:\n${previewUrl}\n\nOur focus in the first 14 days on market is protecting your net price so you don't end up chasing price reductions. Take a look whenever you have a spare minute, and feel free to reply with any questions or net-sheet numbers you want me to run before we talk.\n\nBest,\n${agentName}${brokerage ? `\n${brokerage}` : ""}`;

  // Medium (36h to 4.5 days): Add midpoint Gmail
  if (hoursUntilDecision >= 36 && hoursUntilDecision < 110) {
    const midMs = nowMs + Math.round((decisionMorning.getTime() - nowMs) * 0.5);
    touches.push({
      id: "touch_2_blueprint_email",
      channel: "Email",
      label: "Midpoint Launch Blueprint Email",
      scheduledAt: getNextAllowedOutreachIso(new Date(midMs), timeZone),
      status: "scheduled",
      subject: blueprintEmailSubject,
      body: blueprintEmailBody,
    });
  } else if (hoursUntilDecision >= 110) {
    // 1 Week+ : Day 2 Email + Pre-decision SMS 36h before decision
    const day2Ms = nowMs + 42 * 3600 * 1000;
    touches.push({
      id: "touch_2_blueprint_email",
      channel: "Email",
      label: "Launch Blueprint & Net-Price Email",
      scheduledAt: getNextAllowedOutreachIso(new Date(day2Ms), timeZone),
      status: "scheduled",
      subject: blueprintEmailSubject,
      body: blueprintEmailBody,
    });

    const preDecisionMs = Math.max(day2Ms + 24 * 3600 * 1000, decisionMorning.getTime() - 36 * 3600 * 1000);
    touches.push({
      id: "touch_3_pre_decision_sms",
      channel: "SMS",
      label: "Pre-Decision Check-In SMS",
      scheduledAt: getNextAllowedOutreachIso(new Date(preDecisionMs), timeZone),
      status: "scheduled",
      body: `Hey ${firstName}, quick note ahead of ${weekday} — if you want me to tweak the pricing range or run a side-by-side net sheet for ${streetShort} before we catch up, just let me know! Preview link is still live here: ${previewUrl} — ${agentName}`,
    });
  }

  return touches;
}

export async function runWinListingCronTouches(supabase: any, nowIso: string): Promise<{
  sentSms: number;
  sentEmail: number;
}> {
  let sentSms = 0;
  let sentEmail = 0;
  const now = new Date(nowIso);
  const nowMs = now.getTime();

  try {
    const { data: leads } = await supabase
      .from("leads")
      .select("id, tenant_id, full_name, phone, email, status, sms_opted_out, qualification_data")
      .neq("status", "Archived / DNC")
      .limit(400);

    if (!leads || leads.length === 0) return { sentSms, sentEmail };

    const activeLeads = leads.filter((l: any) => {
      const wl = l.qualification_data?.win_listing as WinListingCampaign | undefined;
      return wl && wl.active && wl.status === "active" && Array.isArray(wl.touches);
    });

    if (activeLeads.length === 0) return { sentSms, sentEmail };

    const tenantIds = Array.from(new Set(activeLeads.map((l: any) => l.tenant_id).filter(Boolean)));
    const { data: tenants } = await supabase
      .from("tenants")
      .select("*")
      .in("id", tenantIds);
    const tenantMap = new Map<string, any>((tenants || []).map((t: any) => [t.id, t]));

    for (const lead of activeLeads) {
      const tenant = tenantMap.get(lead.tenant_id);
      if (!tenant) continue;
      const tz = tenant.timezone || "America/New_York";
      if (!canContactLeadNow(now, tz).allowed) continue;

      const qd = { ...(lead.qualification_data || {}) };
      const wl: WinListingCampaign = { ...qd.win_listing };
      const touches = [...(wl.touches || [])];
      let dirty = false;

      for (let i = 0; i < touches.length; i++) {
        const t = touches[i];
        if (t.status !== "scheduled") continue;
        const schedMs = new Date(t.scheduledAt).getTime();
        if (!Number.isFinite(schedMs) || schedMs > nowMs) continue;

        if (t.channel === "SMS") {
          if (lead.sms_opted_out || !lead.phone) {
            touches[i] = { ...t, status: "skipped" };
            dirty = true;
            continue;
          }
          const fromPhone = formatE164(
            tenant.twilio_phone_number || tenant.mainline_phone_number || process.env.TWILIO_PHONE_NUMBER
          ) || "";
          const toPhone = formatE164(lead.phone) || "";
          if (!fromPhone || !toPhone) continue;

          const ok = await sendTwilioSms({ to: toPhone, from: fromPhone, body: t.body });
          if (ok) {
            sentSms++;
            touches[i] = { ...t, status: "sent", sentAt: nowIso };
            dirty = true;
            await supabase.from("lead_messages").insert([{
              lead_id: lead.id,
              direction: "OUTBOUND",
              body: `[Win the Listing • ${t.label}] ${t.body}`,
            }]);
            await recordActivityLog({
              tenantId: lead.tenant_id,
              leadId: lead.id,
              leadName: lead.full_name || "Seller",
              leadPhone: toPhone,
              category: "sms_outbound",
              title: `Win the Listing SMS Sent -> ${lead.full_name || toPhone}`,
              detail: t.label,
              href: "/leads",
            }).catch(() => null);
          }
        } else if (t.channel === "Email") {
          if (!lead.email) {
            touches[i] = { ...t, status: "skipped" };
            dirty = true;
            continue;
          }
          const emRes = await sendConnectedEmail({
            supabase,
            tenant,
            toEmail: lead.email,
            toName: lead.full_name || "",
            subject: t.subject || `Launch blueprint for ${wl.streetShort}`,
            textBody: t.body,
          });
          if (emRes.ok) {
            sentEmail++;
            touches[i] = { ...t, status: "sent", sentAt: nowIso };
            dirty = true;
            await supabase.from("lead_messages").insert([{
              lead_id: lead.id,
              direction: "OUTBOUND",
              body: `[Connected Gmail Sent • Win the Listing] To ${lead.email}: ${t.subject || t.label}`,
            }]);
          }
        }
        // Send at most one scheduled Win-the-Listing touch per lead per cron run
        if (dirty) break;
      }

      if (dirty) {
        wl.touches = touches;
        qd.win_listing = wl;
        await supabase
          .from("leads")
          .update({
            qualification_data: qd,
            last_contacted_at: nowIso,
            last_activity_label: "Win the Listing Touch Sent",
            last_activity_at: nowIso,
          })
          .eq("id", lead.id);
      }
    }
  } catch (err) {
    console.error("runWinListingCronTouches error:", err);
  }

  return { sentSms, sentEmail };
}