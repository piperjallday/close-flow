function cityOrFlorida(raw: string): string {
  const s = String(raw || "").trim();
  if (!s) return "Florida";
  if (s.includes(",")) {
    const parts = s.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2 && !/\d/.test(parts[1])) {
      return parts[1];
    }
  }
  if (/^\d+\s+/.test(s) || /\b(st|street|ave|avenue|rd|road|dr|drive|ln|lane|blvd|ct|court|way|pkwy|pl|place|cir|circle)\.?$/i.test(s)) {
    return "Florida";
  }
  if (/^(northeast|north\s+east|your\s+area|unknown|n\/a|northeast\s+florida)$/i.test(s)) {
    return "Florida";
  }
  return s;
}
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

  // Lead's real area, else neutral "your area" — never a hardcoded region.
  const area = cleanHumanAreaName(rawAreaInput, "your area") || "your area";
  const teamPhrase =
    agentName && workspaceName && agentName !== workspaceName
      ? `${agentName}'s team at ${workspaceName}`
      : workspaceName || agentName || "our team";
  const teamShort = agentName ? `${agentName}'s team` : workspaceName;
  const qd = lead?.qualification_data || {};
  const roleStr = String(lead?.lead_role || qd.asset_type || "").toLowerCase();
  const isSeller =
    roleStr.includes("sell") ||
    /valuation|home\s*value/i.test(String(lead?.source || ""));
  const isInvestor = roleStr.includes("invest");
  const isBuyer = roleStr.includes("buy") || isInvestor;
  const valLink = tenantId ? `${siteUrl}/valuation/${tenantId}` : "";
  const safeBookingUrl =
    bookingUrl && !/calendar\.google\.com\/calendar\/u\//i.test(bookingUrl)
      ? bookingUrl
      : "";
  const bookSuffix = safeBookingUrl ? ` Book here: ${safeBookingUrl}` : "";
  const stop = " (Reply STOP to opt out)";

  // Confirm known criteria instead of re-asking for them.
  const knownMaxPrice = Number(qd.zip_drip?.maxPrice || qd.max_price || qd.budget_max || 0);
  const knownPropertyAddress = String(qd.property_address || "").trim();

  switch (template) {
    case "ad_day1":
      if (isSeller) {
        return `Hi ${firstName}, it's ${assistantName} with ${teamPhrase}. On your ${area} home — are you considering selling, or mainly curious what it's worth today?${stop}`;
      }
      if (isBuyer) {
        return `Hi ${firstName}, it's ${assistantName} with ${teamPhrase}. If the right home in ${cityOrFlorida(area)} came along, would you be ready to move, or need time to line things up first?${stop}`;
      }
      return `Hi ${firstName}, it's ${assistantName} with ${teamPhrase}, following up on your ${cityOrFlorida(area)} request — buying, selling, or checking local values?${stop}`;

    case "ad_day5":
    case "hot_day4":
      if (isSeller) {
        return knownPropertyAddress
          ? `Hey ${firstName}, ${assistantName} with ${teamShort}. Have you updated ${knownPropertyAddress} much over the years, or is it mostly original? It shapes the range.${stop}`
          : `Hey ${firstName}, ${assistantName} with ${teamShort}. Have you updated your home much over the years, or is it mostly original? It shapes the range.${stop}`;
      }
      if (isInvestor) {
        return `Hey ${firstName}, ${assistantName} with ${teamShort}. For ${area} deals, what matters most — cash flow, appreciation, or a quick flip? I'll filter to that.${stop}`;
      }
      return knownMaxPrice > 0
        ? `Hey ${firstName}, ${assistantName} with ${teamShort}. Within your $${knownMaxPrice.toLocaleString()} range in ${area}, would you rather keep the payment lower or get more features?${stop}`
        : `Hey ${firstName}, ${assistantName} with ${teamShort}. In ${area}, would you rather keep the payment lower or get more features, even at a higher price?${stop}`;

    case "hot_day1":
      if (isSeller) {
        return `Hi ${firstName}, ${assistantName} with ${teamPhrase}. If you knew what your ${area} home could realistically sell for, would that help you decide — or are you already leaning toward selling?${stop}`;
      }
      return isInvestor
        ? `Hi ${firstName}, ${assistantName} with ${teamPhrase}. Still actively acquiring in ${area}, or watching for the right numbers?${stop}`
        : `Hi ${firstName}, ${assistantName} with ${teamPhrase}. What matters most in ${area} — price, location, or space? I'll focus tours on that.${stop}`;

    case "ad_day14":
    case "hot_day14":
      if (isSeller) {
        return `Hi ${firstName}, ${assistantName} with ${teamShort}. Want the recent sold comps near you in ${area} so you can see where your home would land?${stop}`;
      }
      return isInvestor
        ? `Hi ${firstName}, ${assistantName} with ${teamShort}. Want me to send ${area} listings that fit your buy box as they hit, or pause for now?${stop}`
        : `Hi ${firstName}, ${assistantName} with ${teamShort}. Which feature is non-negotiable for you in ${area} — beds, yard, garage, something else?${stop}`;

    case "ad_day24":
    case "hot_day21":
      if (isSeller) {
        return `Hey ${firstName}, ${assistantName} with ${teamShort}. If you sold, would you buy another place, relocate, or rent for a while? Helps me time things right.${stop}`;
      }
      return `Hey ${firstName}, ${assistantName} with ${teamShort}. Has your ${area} timeline shifted, or still eyeing a move in the next couple of months?${stop}`;

    case "mid_day2":
    case "long_day2":
      if (isSeller) {
        return `Hi ${firstName}, ${assistantName} with ${teamPhrase} — didn't want my last note buried. Still thinking about selling in ${area} in the next few months?${stop}`;
      }
      if (isBuyer) {
        return `Hi ${firstName}, ${assistantName} with ${teamPhrase} — didn't want my last note buried. Still planning to buy in ${area} in the next few months?${stop}`;
      }
      return `Hi ${firstName}, ${assistantName} with ${teamPhrase} — didn't want my last note buried. Buy, sell, or hold tight in ${area} over the next few months?${stop}`;

    case "mid_value":
      if (isSeller) {
        return `Hi ${firstName}, ${assistantName} with ${teamShort}. Want an updated equity check or home-prep tips for ${area}?${valLink ? ` ${valLink}` : ""}${stop}`;
      }
      if (isBuyer) {
        return `Hi ${firstName}, ${assistantName} with ${teamShort}. Want a short ${area} list matched to your priorities, or hold off for now?${stop}`;
      }
      return `Hi ${firstName}, ${assistantName} with ${teamShort}. Reply BUYING or SELLING anytime and I'll send a shortlist that fits.${stop}`;

    case "long_soft":
      if (isSeller) {
        return `Hi ${firstName}, it's ${assistantName} with ${teamPhrase}. No pressure — if selling ever comes back up, want occasional ${area} sold-price updates?${stop}`;
      }
      if (isBuyer) {
        return `Hi ${firstName}, it's ${assistantName} with ${teamPhrase}. No pressure — still casually watching ${area}, or has the timeline moved up?${stop}`;
      }
      return `Hi ${firstName}, it's ${assistantName} with ${teamPhrase}. Any home plans come up in ${area}, or want an updated value check?${stop}`;

    default:
      if (isSeller) {
        return `Hi ${firstName}, ${assistantName} with ${teamShort}. Want recent sold comps near you, or a quick strategy call?${bookSuffix}${stop}`;
      }
      if (isBuyer) {
        return `Hi ${firstName}, ${assistantName} with ${teamShort}. Want fresh ${area} listings that fit, or a quick strategy call?${bookSuffix}${stop}`;
      }
      return `Hi ${firstName}, ${assistantName} with ${teamShort}. Want fresh listings, recent sold comps, or a quick strategy call?${bookSuffix}${stop}`;
  }
}
