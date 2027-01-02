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
  const blueprintEmailBody = `Hi ${firstName},\n\nThank you again for having me over ${metPhrase} to walk through ${streetShort}. After seeing the home in person, a few things really stood out that we'd highlight front and center to buyers:\n\n${highlightBullets}\n\nTo help you feel 100% confident ahead of ${weekday}, I put together your private Marketing Launch Preview${priceRange ? ` (positioned around ${formatPriceRangeClean(priceRange)})` : ""}:\n${previewUrl}\n\nOur focus in the first 14 days on market is protecting your net price so you don't end up chasing price reductions. Take a look whenever you have a spare minute, and feel free to reply with any questions or net-sheet numbers you want me to run before we talk.`;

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

export function formatPriceRangeClean(raw: string): string {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  const parts = clean.split(/\s*(?:-|–|—|to)\s*/i).filter(Boolean);
  return parts
    .map((p) => {
      const digits = p.replace(/[^0-9]/g, "");
      if (digits.length >= 5 && !/[kKmM]/.test(p)) {
        return `$${Number(digits).toLocaleString("en-US")}`;
      }
      return p.startsWith("$") ? p : `$${p}`;
    })
    .join(" – ");
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildWinListingSellerEmailHtml(params: {
  firstName: string;
  metPhrase: string;
  streetShort: string;
  propertyAddress: string;
  priceRange: string;
  frontPhotoUrl: string;
  highlights: string[];
  decisionWeekday: string;
  previewUrl: string;
  agentName: string;
  brokerage: string;
  brandColor?: string;
  agentHeadshotUrl?: string;
  brokerageLogoUrl?: string;
}): string {
  const accent = escapeHtml(params.brandColor || "#1E3A8A");
  const priceDisplay = formatPriceRangeClean(params.priceRange);
  const bullets = (params.highlights.length > 0
    ? params.highlights
    : ["Strategic pricing & launch-week positioning", "Professional HD media & targeted social exposure"]
  )
    .map(
      (h) =>
        `<tr><td style="padding:6px 0;font-size:14px;color:#1e293b;line-height:1.45;"><span style="color:${accent};font-weight:bold;margin-right:8px;">&#10003;</span>${escapeHtml(h)}</td></tr>`
    )
    .join("");

  const avatarHtml = params.agentHeadshotUrl
    ? `<img src="${escapeHtml(params.agentHeadshotUrl)}" alt="${escapeHtml(params.agentName)}" width="44" height="44" style="border-radius:50%;object-fit:cover;border:2px solid ${accent};display:block;" />`
    : `<div style="width:44px;height:44px;border-radius:50%;background:${accent};color:#ffffff;font-weight:bold;font-size:18px;line-height:44px;text-align:center;">${escapeHtml(params.agentName.slice(0, 1))}</div>`;

  const logoHtml = params.brokerageLogoUrl
    ? `<img src="${escapeHtml(params.brokerageLogoUrl)}" alt="${escapeHtml(params.brokerage)}" style="max-height:32px;max-width:120px;object-fit:contain;display:block;" />`
    : "";

  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 20px rgba(15,23,42,0.06);">
          <tr><td style="height:5px;background:${accent};font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:18px 24px;border-bottom:1px solid #f1f5f9;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="54" valign="middle">${avatarHtml}</td>
                  <td valign="middle">
                    <div style="font-size:15px;font-weight:700;color:#0f172a;">${escapeHtml(params.agentName)}</div>
                    <div style="font-size:12px;color:#64748b;">${escapeHtml(params.brokerage || "Private Listing Marketing Preview")}</div>
                  </td>
                  <td align="right" valign="middle">${logoHtml}</td>
                </tr>
              </table>
            </td>
          </tr>
          ${
            params.frontPhotoUrl
              ? `<tr><td><img src="${escapeHtml(params.frontPhotoUrl)}" alt="${escapeHtml(params.streetShort)}" width="600" style="width:100%;max-height:280px;object-fit:cover;display:block;" /></td></tr>`
              : ""
          }
          <tr>
            <td style="padding:26px 28px 10px 28px;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.2px;color:${accent};margin-bottom:6px;">Custom Launch Blueprint</div>
              <h1 style="margin:0 0 14px 0;font-size:22px;line-height:1.25;color:#0f172a;">${escapeHtml(params.propertyAddress)}</h1>
              ${
                priceDisplay
                  ? `<div style="display:inline-block;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 14px;margin-bottom:18px;"><span style="font-size:11px;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;display:block;">Target Positioning</span><span style="font-size:17px;font-weight:800;color:${accent};">${escapeHtml(priceDisplay)}</span></div>`
                  : ""
              }
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">Hi ${escapeHtml(params.firstName)},</p>
              <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#334155;">Thank you again for having me over ${escapeHtml(params.metPhrase)} to walk through <strong>${escapeHtml(params.streetShort)}</strong>. After seeing the home in person, here are the standout features we&rsquo;ll spotlight front and center to qualified buyers:</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px;margin-bottom:20px;">
                ${bullets}
              </table>
              <p style="margin:0 0 22px 0;font-size:15px;line-height:1.6;color:#334155;">To help you feel 100% confident ahead of <strong>${escapeHtml(params.decisionWeekday)}</strong>, I put together your private Marketing Launch Preview. Our focus in the first 14 days on market is protecting your net price so you never end up chasing price cuts.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px 0;">
                <tr>
                  <td align="center" style="border-radius:10px;background:${accent};">
                    <a href="${escapeHtml(params.previewUrl)}" target="_blank" style="display:inline-block;padding:14px 26px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">View Your Private Launch Preview &rarr;</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px 0;font-size:14px;line-height:1.6;color:#475569;">Take a look whenever you have a spare minute, and feel free to reply directly to this email with any questions or net-sheet numbers you want me to run before we talk.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px 22px 28px;border-top:1px solid #f1f5f9;font-size:12px;color:#94a3b8;">
              Prepared exclusively for ${escapeHtml(params.streetShort)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildWinListingTcEmailHtml(params: {
  sellerName: string;
  propertyAddress: string;
  streetShort: string;
  priceRange: string;
  decisionDayLabel: string;
  previewUrl: string;
  frontPhotoUrl: string;
  agentName: string;
  brandColor?: string;
}): string {
  const accent = escapeHtml(params.brandColor || "#1E3A8A");
  const priceDisplay = formatPriceRangeClean(params.priceRange) || "TBD";

  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:24px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr><td style="height:4px;background:${accent};font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:22px 26px;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:${accent};margin-bottom:4px;">Pre-Listing Heads-Up</div>
              <h2 style="margin:0 0 14px 0;font-size:20px;color:#0f172a;">${escapeHtml(params.streetShort)}</h2>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.55;color:#334155;">Heads-up on a potential new listing currently in our <strong>Win the Listing</strong> nurture:</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:#1e293b;">
                <tr><td style="padding:5px 0;"><strong>Seller:</strong> ${escapeHtml(params.sellerName)}</td></tr>
                <tr><td style="padding:5px 0;"><strong>Property:</strong> ${escapeHtml(params.propertyAddress)}</td></tr>
                <tr><td style="padding:5px 0;"><strong>Target Positioning:</strong> ${escapeHtml(priceDisplay)}</td></tr>
                <tr><td style="padding:5px 0;"><strong>Expected Decision Date:</strong> ${escapeHtml(params.decisionDayLabel)}</td></tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px 0;">
                <tr>
                  <td align="center" style="border-radius:8px;background:${accent};">
                    <a href="${escapeHtml(params.previewUrl)}" target="_blank" style="display:inline-block;padding:11px 20px;font-size:13px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">View Seller Preview &rarr;</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;color:#64748b;">A Pre-Listing Heads-Up task has also been added in OperReach.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}