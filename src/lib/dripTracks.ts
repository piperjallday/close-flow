import { cleanHumanAreaName } from "@/lib/cleanArea";
import { getNextAllowedOutreachIso } from "@/lib/complianceSchedule";

export type DripTrackId =
  | "ad_speed"
  | "hot_active"
  | "warm_midterm"
  | "long_term";

export const DRIP_TRACK_LABELS: Record<DripTrackId, string> = {
  ad_speed: "Paid Ad Speed-to-Lead",
  hot_active: "Active Mover (0-90 Days)",
  warm_midterm: "Mid-Term Pipeline (3-6 Months)",
  long_term: "KW 36-Touch (30-Day Smart Check-In)",
};

interface TrackStepDef {
  delayMs: number;
  channel: "Call" | "SMS";
  label: string;
  template: string;
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const TRACK_SEQUENCES: Record<
  DripTrackId,
  { steps: TrackStepDef[]; loopDelayMs: number; loopLabel: string; loopTemplate: string }
> = {
  ad_speed: {
    steps: [
      { delayMs: 4 * HOUR, channel: "Call", label: "Ad Speed-to-Lead Retry Call #2", template: "ad_day1" },
      { delayMs: 20 * HOUR, channel: "SMS", label: "Ad 24-Hr Quick Check-In SMS", template: "ad_day1" },
      { delayMs: 2 * DAY, channel: "Call", label: "Ad Day-3 AI Follow-Up Call", template: "ad_day5" },
      { delayMs: 2 * DAY, channel: "SMS", label: "Ad Day-5 Local Matches & Value SMS", template: "ad_day5" },
      { delayMs: 3 * DAY, channel: "Call", label: "Ad Day-8 Voice Check-In", template: "ad_day14" },
      { delayMs: 6 * DAY, channel: "SMS", label: "Ad 2-Week Market Snapshot SMS", template: "ad_day14" },
      { delayMs: 10 * DAY, channel: "SMS", label: "Ad 3-Week Price-Drop & Comps SMS", template: "ad_day24" },
      { delayMs: 14 * DAY, channel: "SMS", label: "Ad 5-Week Check-In SMS", template: "mid_checkin" },
      { delayMs: 22 * DAY, channel: "SMS", label: "Ad 60-Day Pipeline Check-In SMS", template: "mid_value" },
      { delayMs: 30 * DAY, channel: "SMS", label: "Ad 90-Day Market Refresh SMS", template: "long_soft" },
    ],
    loopDelayMs: 45 * DAY,
    loopLabel: "45-Day Ad Pipeline Check-In SMS",
    loopTemplate: "mid_value",
  },
  hot_active: {
    steps: [
      { delayMs: 1 * DAY, channel: "SMS", label: "Active Mover 24-Hr Follow-Up SMS", template: "hot_day1" },
      { delayMs: 3 * DAY, channel: "SMS", label: "Active Mover Day-4 Listings & Comps SMS", template: "hot_day4" },
      { delayMs: 4 * DAY, channel: "Call", label: "Active Mover Week-1 AI Voice Check-In", template: "hot_day14" },
      { delayMs: 6 * DAY, channel: "SMS", label: "Active Mover 2-Week Inventory SMS", template: "hot_day14" },
      { delayMs: 7 * DAY, channel: "SMS", label: "Active Mover 3-Week Strategy SMS", template: "hot_day21" },
      { delayMs: 10 * DAY, channel: "Call", label: "Active Mover 30-Day AI Voice Check-In", template: "mid_checkin" },
      { delayMs: 14 * DAY, channel: "SMS", label: "Active Mover 45-Day Market Check SMS", template: "mid_checkin" },
      { delayMs: 15 * DAY, channel: "SMS", label: "Active Mover 60-Day Check-In SMS", template: "mid_value" },
    ],
    loopDelayMs: 21 * DAY,
    loopLabel: "3-Week Active Mover Check-In SMS",
    loopTemplate: "hot_day14",
  },
  warm_midterm: {
    steps: [
      { delayMs: 2 * DAY, channel: "SMS", label: "48-Hr Check-In SMS Follow-Up", template: "mid_day2" },
      { delayMs: 5 * DAY, channel: "Call", label: "Day-7 AI Follow-Up Call", template: "mid_value" },
      { delayMs: 7 * DAY, channel: "SMS", label: "2-Week Local Comps & Prep SMS", template: "mid_value" },
      { delayMs: 14 * DAY, channel: "SMS", label: "30-Day Market & Rate Update SMS", template: "mid_checkin" },
      { delayMs: 17 * DAY, channel: "Call", label: "45-Day AI Pipeline Check-In Call", template: "mid_value" },
      { delayMs: 15 * DAY, channel: "SMS", label: "60-Day Neighborhood Update SMS", template: "mid_value" },
      { delayMs: 21 * DAY, channel: "SMS", label: "90-Day Pre-Move Gameplan SMS", template: "hot_day14" },
      { delayMs: 21 * DAY, channel: "Call", label: "100-Day Readiness AI Voice Check-In", template: "mid_checkin" },
    ],
    loopDelayMs: 21 * DAY,
    loopLabel: "3-Week Pipeline Nurture SMS",
    loopTemplate: "mid_checkin",
  },
  long_term: {
    steps: [
      { delayMs: 30 * DAY, channel: "SMS", label: "30-Day KW 36-Touch Check-In (SMS + Gmail)", template: "long_soft" },
      { delayMs: 30 * DAY, channel: "SMS", label: "60-Day Local Market & Value Pulse", template: "mid_value" },
      { delayMs: 30 * DAY, channel: "Call", label: "90-Day Alex Quarterly Check-In Call", template: "mid_checkin" },
      { delayMs: 30 * DAY, channel: "SMS", label: "120-Day Neighborhood Equity & Deals Update", template: "long_soft" },
      { delayMs: 30 * DAY, channel: "SMS", label: "150-Day Monthly Market Check-In", template: "mid_value" },
      { delayMs: 30 * DAY, channel: "Call", label: "6-Month Alex Re-Qualification Call", template: "long_soft" },
    ],
    loopDelayMs: 30 * DAY,
    loopLabel: "30-Day KW 36-Touch Check-In",
    loopTemplate: "long_soft",
  },
};

export function isPaidAdOrFastFunnelLead(lead: any): boolean {
  if (!lead) return false;
  const qd = lead.qualification_data || {};
  if (qd.leadgen_id || qd.ad_id || qd.form_id || qd.campaign_id) {
    return true;
  }
  const haystack = [
    lead.source,
    lead.added_via,
    lead.tag,
    qd.source,
    qd.utm_source,
    qd.utm_medium,
    qd.campaign_name,
  ]
    .filter(Boolean)
    .join(" ");

  return /\b(meta|facebook|fb\s*ad|instagram|ig\s*ad|tiktok|google\s*ad|youtube\s*ad|paid|lead\s*ad|leadgen|instant\s*form|ad\s*campaign|ppc|cpc|speed-to-lead|valuation|property\s*capture|home\s*value)\b/i.test(
    haystack
  );
}

export function resolveLeadDripTrack(
  lead: any,
  context?: {
    timeline?: string;
    outcome?: string;
    score?: number;
    hasLiveConversation?: boolean;
    isInbound?: boolean;
    transcriptAndSummary?: string;
  }
): DripTrackId {
  const qd = lead?.qualification_data || {};
  const rawTimeline = String(
    context?.timeline || qd.timeline || lead?.timeline || ""
  ).trim();
  const outcome = String(
    context?.outcome || lead?.last_call_status || ""
  ).trim();
  const score = Number(
    context?.score ?? lead?.qualification_score ?? lead?.intent_score ?? 0
  );

  const isShortTimeline =
    /\b(asap|immediately|right\s*away|urgent|now|this\s*week|this\s*month|next\s*month|30\s*days?|45\s*days?|60\s*days?|90\s*days?|1\s*-\s*3\s*months?|1\s*to\s*3\s*months?|[123]\s*months?|within\s*(?:a|1|2|3)\s*months?|pre-?approved)\b/i.test(
      rawTimeline
    );

  const isLongTimeline =
    !isShortTimeline &&
    /\b(6\s*-\s*12\s*months?|6\s*to\s*12\s*months?|9\s*months?|10\s*months?|12\s*months?|1\s*\+?\s*years?|a\s*year|next\s*year|two\s*years|just\s*(?:looking|browsing|curious)|not\s*ready|staying\s*put|on\s*hold|no\s*rush|someday)\b/i.test(
      rawTimeline
    );

  const isMidTimeline =
    !isShortTimeline &&
    !isLongTimeline &&
    /\b(3\s*-\s*6\s*months?|3\s*to\s*6\s*months?|[456]\s*months?|few\s*months|couple\s*(?:of\s*)?months|this\s*(?:spring|summer|fall|autumn|winter)|next\s*(?:spring|summer|fall|winter)|lease\s*(?:ends|up|expir)|after\s*(?:school|holidays|summer))\b/i.test(
      rawTimeline
    );

  const callText = String(context?.transcriptAndSummary || qd.summary || lead?.last_call_summary || "");
  const saidJustLookingOrNotNow =
    /\b(just\s+(?:looking|browsing|window\s+shopping|curious|checking)|not\s+(?:interested|ready|looking\s+to\s+buy|looking\s+to\s+sell)|no\s*,?\s*no\s*,?\s*(?:no\s*,?\s*)?thanks|staying\s+put|happy\s+where\s+(?:i\s+am|we\s+are)|maybe\s+next\s+year|not\s+in\s+the\s+market)\b/i.test(
      `${rawTimeline}\n${outcome}\n${callText}`
    );

  if (isLongTimeline || saidJustLookingOrNotNow || outcome === "30-Day Nurture (Just Looking)") {
    return "long_term";
  }
  if (isMidTimeline) return "warm_midterm";

  const isPaidOrFunnel = isPaidAdOrFastFunnelLead(lead);

  if (
    outcome === "Lender Transfer" ||
    outcome === "Property Inquiry" ||
    isShortTimeline
  ) {
    if (
      isPaidOrFunnel &&
      context?.hasLiveConversation === false &&
      Number(qd.call_attempts || 0) < 2
    ) {
      return "ad_speed";
    }
    return "hot_active";
  }

  if (isPaidOrFunnel) {
    if (context?.hasLiveConversation) {
      return score >= 70 ? "hot_active" : "warm_midterm";
    }
    return "ad_speed";
  }

  if (score >= 75) return "hot_active";

  const sourceHaystack = [lead?.source, lead?.added_via, lead?.tag]
    .filter(Boolean)
    .join(" ");
  if (/\b(csv|cold|import|revival|bulk)\b/i.test(sourceHaystack)) {
    return "long_term";
  }

  const savedTrack = qd.drip_track as DripTrackId | undefined;
  if (
    savedTrack &&
    (savedTrack === "ad_speed" ||
      savedTrack === "hot_active" ||
      savedTrack === "warm_midterm" ||
      savedTrack === "long_term")
  ) {
    return savedTrack;
  }

  if (context?.isInbound) {
    return "warm_midterm";
  }

  return "warm_midterm";
}

export function buildNextTrackStep(params: {
  lead: any;
  track: DripTrackId;
  stepIndex: number;
  nowMs?: number;
  timeZone?: string;
  callAttempts?: number;
  overrideDelayMs?: number;
  overrideLabel?: string;
}) {
  const {
    track,
    stepIndex,
    nowMs = Date.now(),
    timeZone = "America/New_York",
    callAttempts = 0,
    overrideDelayMs,
    overrideLabel,
  } = params;

  const config = TRACK_SEQUENCES[track] || TRACK_SEQUENCES.warm_midterm;
  const safeIndex = Math.max(0, stepIndex);
  const stepDef =
    safeIndex < config.steps.length
      ? config.steps[safeIndex]
      : {
          delayMs: config.loopDelayMs,
          channel: "SMS" as const,
          label: config.loopLabel,
          template: config.loopTemplate,
        };

  // Cap unanswered voice retries at 4 attempts so unresponsive lines pivot cleanly to SMS
  const maxVoiceReached = callAttempts >= 4 && stepDef.channel === "Call";
  const effectiveChannel: "Call" | "SMS" = maxVoiceReached
    ? "SMS"
    : stepDef.channel;
  const effectiveLabel =
    overrideLabel ||
    (maxVoiceReached
      ? stepDef.label.replace(/Call|Voice/gi, "SMS")
      : stepDef.label);

  const delay =
    typeof overrideDelayMs === "number" ? overrideDelayMs : stepDef.delayMs;
  const scheduledIso = getNextAllowedOutreachIso(
    new Date(nowMs + delay),
    timeZone
  );

  return {
    label: effectiveLabel,
    channel: effectiveChannel,
    scheduled_at: scheduledIso,
    status: "scheduled" as const,
    track,
    step_index: safeIndex,
    template: stepDef.template,
  };
}

export function renderTrackSmsMessage(params: {
  template?: string;
  track: DripTrackId;
  lead: any;
  firstName: string;
  area: string;
  assistantName: string;
  agentName: string;
  workspaceName: string;
  bookingUrl?: string;
  siteUrl?: string;
  tenantId?: string;
}): string {
  const {
    template = "mid_checkin",
    lead,
    firstName,
    area: rawAreaInput,
    assistantName,
    agentName,
    workspaceName,
    bookingUrl = "",
    siteUrl = "https://operreach.com",
    tenantId = "",
  } = params;

  const cleanArea = cleanHumanAreaName(rawAreaInput, "Northeast Florida");
  const area = cleanArea;
  const teamPhrase = agentName
    ? `${agentName}'s team at ${workspaceName}`
    : workspaceName;
  const roleStr = String(
    lead?.lead_role || lead?.qualification_data?.asset_type || ""
  ).toLowerCase();
  const isSeller =
    roleStr.includes("sell") ||
    /valuation|home\s*value/i.test(String(lead?.source || ""));
  const isBuyer = roleStr.includes("buy") || roleStr.includes("invest");
  const valLink = tenantId ? `${siteUrl}/valuation/${tenantId}` : "";
  const safeBookingUrl =
    bookingUrl && !/calendar\.google\.com\/calendar\/u\//i.test(bookingUrl)
      ? bookingUrl
      : "";
  const bookSuffix = safeBookingUrl ? ` Grab a quick slot here: ${safeBookingUrl}` : "";

  switch (template) {
    case "ad_day1":
      if (isSeller) {
        return `Hi ${firstName}! It's ${assistantName} with ${teamPhrase} following up on your ${area} home request. Would you like an updated sold-comps & net-proceeds breakdown sent over?${bookSuffix} (Reply STOP to opt out)`;
      }
      if (isBuyer) {
        return `Hi ${firstName}! It's ${assistantName} with ${teamPhrase} following up on your ${area} home inquiry. Want me to text over the best matches and any price drops in your budget?${bookSuffix} (Reply STOP to opt out)`;
      }
      return `Hi ${firstName}! It's ${assistantName} with ${teamPhrase} following up on your ${area} request - were you looking into buying, selling, or checking local values? (Reply STOP to opt out)`;

    case "ad_day5":
    case "hot_day4":
      if (isSeller) {
        return `Hey ${firstName} - recent pending and sold homes around ${area} are shifting neighborhood values. Reply with your street address if you want a custom street-level pricing check!${
          valLink ? ` Instant check: ${valLink}` : ""
        } (Reply STOP to opt out)`;
      }
      return `Hey ${firstName} - several homes around ${area} are offering seller-paid closing credits and price improvements right now. Reply with your target price range or zip code and I'll text over the top 3! (Reply STOP to opt out)`;

    case "hot_day1":
      if (isSeller) {
        return `Hi ${firstName}! ${assistantName} with ${teamPhrase} checking in after our chat. Let me know if you have any questions on ${area} comps or timing for your move!${bookSuffix} (Reply STOP to opt out)`;
      }
      return `Hi ${firstName}! ${assistantName} with ${teamPhrase} checking in - let me know if there are any homes around ${area} you want to tour this week or if you need anything on financing!${bookSuffix} (Reply STOP to opt out)`;

    case "ad_day14":
    case "hot_day14":
      if (isSeller) {
        return `Hi ${firstName}, quick 2-week market update for ${area}: serious buyers are still moving fast on well-priced homes. Want an updated look at what comparable homes near you closed for this month? (Reply STOP to opt out)`;
      }
      return `Hi ${firstName}, quick ${area} inventory check-in from ${teamPhrase}! New listings and off-market opportunities pop up mid-week - want me to narrow alerts to a specific neighborhood or bedroom count? (Reply STOP to opt out)`;

    case "ad_day24":
    case "hot_day21":
      return `Hey ${firstName}! ${assistantName} with ${teamPhrase} here. Has your timeline around ${area} shifted at all, or are you still eyeing a move over the next couple of months?${bookSuffix} (Reply STOP to opt out)`;

    case "mid_day2":
    case "long_day2":
      return `Hi ${firstName}! ${assistantName} with ${teamPhrase} checking in to make sure my last note didn't get buried. Are you planning to buy, sell, or hold tight around ${area} over the next few months? (Reply STOP to opt out)`;

    case "mid_value":
      if (isSeller) {
        return `Hi ${firstName}! ${assistantName} with ${teamPhrase} - keeping an eye on ${area} sold comps for you. Let me know anytime you want an updated equity check or quick high-ROI home prep tips!${
          valLink ? ` ${valLink}` : ""
        } (Reply STOP to opt out)`;
      }
      return `Hi ${firstName}! ${assistantName} with ${teamPhrase} - tracking fresh price reductions and neighborhood trends around ${area}. Reply BUYING or SELLING anytime you want a custom shortlist! (Reply STOP to opt out)`;

    case "long_soft":
      return `Hi ${firstName}! It's ${assistantName} checking in on behalf of ${teamPhrase}. Hope everything is going great! Just seeing if any home plans have come up around ${area} or if you'd like an updated value check.${bookSuffix} (Reply STOP to opt out)`;

    default:
      return `Hi ${firstName}! ${assistantName} with ${teamPhrase} checking in on your ${area.replace(/^your\s+/i, "")} real estate plans. Let me know if you'd like fresh listings, recent sold comps, or a quick strategy call!${bookSuffix} (Reply STOP to opt out)`;
  }
}