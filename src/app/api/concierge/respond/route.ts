import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import {
  enrichLeadProfile,
  mergeZipDripEnrollment,
  resolveLeadRole,
  stateHintFromPhone,
} from "@/lib/zipDripEngine";
import {
  licensedStatesFromTenant,
  evaluateLicensedStateGuard,
  applyLicensedGuardToZipDrip,
  buildLocationConfirmationMessage,
  interpretConfirmationReply,
  correctZipDripToLicensedState,
  confirmOutOfAreaZipDrip,
  ensureLicensedStateTask,
  stateListLabel,
  US_STATE_NAMES,
} from "@/lib/licensedStateGuard";

/**
 * OperReach natural qualification concierge.
 *
 * Design rule: code owns truth, routing, scoring, consent, lender rotation,
 * and memory. The model only turns an already-decided conversational goal into
 * natural language.
 */

type RoutingLane =
  | "AI_SMS_QUALIFY"
  | "LENDER_WARM_TRANSFER"
  | "NURTURE_DRIP"
  | "HUMAN_CALL_NOW"
  | "OPERDEAL_OFFER";

type Intent = "Buyer" | "Seller" | "Investor" | "Buyer + Seller" | "Unclassified";
type MeetingFormat = "In-Person" | "Google Meet / Zoom" | "Phone Call" | "";

type SlotKey =
  | "intent"
  | "location"
  | "criteria"
  | "motivation"
  | "budget"
  | "monthly_comfort"
  | "financing"
  | "price_expectation"
  | "timeline"
  | "agent_status"
  | "email"
  | "lender_permission"
  | "lender_delivered"
  | "next_step"
  | "meeting_format"
  | "meeting_time"
  | "confirmed"
  | "objection"
  | "question"
  | "opt_out"
  | "human"
  | "offer";

interface Slots {
  intent: Intent;
  location: string;
  criteria: string;
  motivation: string;
  budget: string;
  monthlyComfort: string;
  financing: string;
  priceExpectation: string;
  timeline: string;
  agentStatus: string;
  email: string;
  meetingFormat: MeetingFormat;
  meetingTime: string;
  appointmentRequested: boolean;
  lenderPermission: boolean;
  lenderDeclined: boolean;
  meetingDeclined: boolean;
  wantsHuman: boolean;
  wantsOffer: boolean;
  optedOut: boolean;
  objection: string;
  askedQuestion: boolean;
}

interface ConversationState {
  version: 2;
  turnCount: number;
  lastQuestionKey: SlotKey | "";
  asked: Partial<Record<SlotKey, number>>;
  unknown: SlotKey[];
  objections: string[];
  stage: "opening" | "discovery" | "value" | "permission" | "close" | "nurture" | "handoff" | "closed";
  updatedAt: string;
}

interface ScoreResult {
  seriousness: number;
  confidence: number;
  urgency: number;
  tier: "Ready now" | "Warm" | "Nurture" | "Not enough evidence";
  hot: boolean;
  reasons: string[];
  unknowns: string[];
  breakdown: Record<string, number>;
}

interface Plan {
  key: SlotKey;
  goal: string;
  why: string;
  valueOffer: string;
  fallback: string;
  forceExactFallback?: boolean;
}

const MAX_MESSAGE_LENGTH = 2_000;
const MAX_HISTORY_ITEMS = 60;

const FLORIDA_PLACES = [
  "Palatka", "Interlachen", "Keystone Heights", "Bostwick", "Orange Park", "Middleburg",
  "Green Cove Springs", "Fleming Island", "Ponte Vedra", "Nocatee", "St. Augustine",
  "Jacksonville Beach", "Yulee", "Fernandina Beach", "Macclenny", "Starke", "Hawthorne",
  "Old Town", "Ocala", "Palm Coast", "Brooksville", "Spring Hill", "Clay County",
  "Miami", "South Miami", "Miami Beach", "Coral Gables", "Kendall", "Doral",
  "Hialeah", "Fort Lauderdale", "Hollywood", "Pembroke Pines", "Miramar",
  "Boca Raton", "West Palm Beach", "Palm Beach", "Delray Beach", "Boynton Beach",
  "Jupiter", "Orlando", "Kissimmee", "Winter Park", "Tampa", "St. Petersburg",
  "Clearwater", "Jacksonville", "Tallahassee", "Gainesville", "Daytona Beach",
  "Naples", "Fort Myers", "Cape Coral", "Sarasota", "Bradenton", "Lakeland",
  "Port St. Lucie", "Stuart", "Vero Beach", "Melbourne", "Pensacola",
  "Destin", "Panama City", "Key West", "Homestead", "Aventura", "Plantation",
  "Sunrise", "Weston", "Coral Springs", "Pompano Beach", "Deerfield Beach",
];

function clean(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function isPlaceholder(value: unknown): boolean {
  const normalized = clean(value).toLowerCase();
  return !normalized || ["unknown", "n/a", "none", "tbd", "pending", "pending...", "not sure"].includes(normalized);
}

function firstNameOf(lead: any): string {
  const name = clean(lead?.full_name || lead?.name);
  if (!name || isPlaceholder(name)) return "";
  if (/^(sms lead|inbound caller|new inquiry|prospect)/i.test(name)) return "";
  const first = name.split(" ")[0];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function normalizeHistory(value: unknown): Array<{ role: string; content: string; timestamp?: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item: any) => item && ["user", "assistant"].includes(item.role) && clean(item.content))
    .slice(-MAX_HISTORY_ITEMS)
    .map((item: any) => ({
      role: item.role,
      content: clean(item.content).slice(0, MAX_MESSAGE_LENGTH),
      timestamp: typeof item.timestamp === "string" ? item.timestamp : undefined,
    }));
}

function defaultState(): ConversationState {
  return {
    version: 2,
    turnCount: 0,
    lastQuestionKey: "",
    asked: {},
    unknown: [],
    objections: [],
    stage: "opening",
    updatedAt: new Date().toISOString(),
  };
}

function readState(lead: any): ConversationState {
  const raw = lead?.qualification_data?.conversation_state;
  if (!raw || typeof raw !== "object") return defaultState();
  return {
    ...defaultState(),
    ...raw,
    version: 2,
    asked: raw.asked && typeof raw.asked === "object" ? raw.asked : {},
    unknown: Array.isArray(raw.unknown) ? raw.unknown : [],
    objections: Array.isArray(raw.objections) ? raw.objections : [],
  };
}

function latestFirst(messages: string[]): string[] {
  return [...messages].reverse();
}

function formatLenderContact(lender: any): string {
  const name = clean(lender?.full_name || lender?.name) || "our preferred lender";
  const company = clean(lender?.company || lender?.brokerage);
  const phone = clean(lender?.phone || lender?.phone_number);
  const email = clean(lender?.email);
  const link = clean(lender?.application_url || lender?.booking_url || lender?.website);

  const parts = [
    company ? `${name} at ${company}` : name,
    phone ? `Phone: ${phone}` : "",
    email ? `Email: ${email}` : "",
    link ? `Apply/Info: ${link}` : "",
  ].filter(Boolean);

  return parts.join(" | ");
}

function detectIntent(messages: string[], saved: unknown, sourceHint: string): Intent {
  for (const message of latestFirst(messages)) {
    const text = message.toLowerCase();
    const investor = /\b(invest|investor|investment|rental property|buy and hold|flip|flipping|airbnb|short[- ]term rental|duplex|multifamily|multi-family|cap rate|cash flow)\b/.test(text);
    const seller = /\b(sell|selling|list my|listing my|home value|what(?:'s| is) (?:my|the) (?:home|house|property) worth|valuation|cma|net sheet)\b/.test(text);
    const buyer = /\b(buy|buying|purchase|tour|showing|house hunt|looking for (?:a )?(?:home|house|condo|townhome|property)|pre-?approv|mortgage)\b/.test(text);
    if (investor) return "Investor";
    if (buyer && seller) return "Buyer + Seller";
    if (seller) return "Seller";
    if (buyer) return "Buyer";
  }

  const savedIntent = clean(saved);
  if (["Buyer", "Seller", "Investor", "Buyer + Seller"].includes(savedIntent)) {
    return savedIntent as Intent;
  }

  const hint = sourceHint.toLowerCase();
  if (/invest|rental|flip/.test(hint)) return "Investor";
  if (/seller|valuation|home value|cma/.test(hint)) return "Seller";
  if (/buyer|tour|showing|property capture|listing/.test(hint)) return "Buyer";
  return "Unclassified";
}

function formatLocation(value: string): string {
  return clean(value)
    .replace(/\b(st|ave|rd|dr|ln|ct|blvd|pl|cir|ter|pkwy)\.?\b/gi, (match) => {
      const normalized = match.replace(".", "").toLowerCase();
      return normalized.charAt(0).toUpperCase() + normalized.slice(1) + ".";
    })
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function extractLocation(lead: any, messages: string[]): string {
  for (const message of latestFirst(messages)) {
    const address = message.match(
      /\b\d{1,6}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,5}\s+(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Boulevard|Way|Pl|Place|Cir|Circle|Ter|Terrace|Pkwy|Parkway)\b(?:,?\s*[A-Za-z .'-]{2,30})?/i
    );
    if (address) return formatLocation(clean(address[0]).replace(/\b(seller|buyer|lead|contacted)\b/gi, ""));

    const lower = message.toLowerCase();
    const place = FLORIDA_PLACES.find((candidate) => lower.includes(candidate.toLowerCase()));
    if (place) return place;

    const area = message.match(/\b(?:in|around|near|looking at|focused on)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/);
    if (area && !/^(person|a few|the next|no rush)$/i.test(area[1])) return formatLocation(area[1]);
  }

  const saved =
    lead?.qualification_data?.location ||
    lead?.qualification_data?.propertyAddress ||
    lead?.property_address ||
    lead?.location;
  return isPlaceholder(saved) ? "" : formatLocation(String(saved));
}

function moneyLabel(raw: string): string {
  const normalized = raw.toLowerCase().replace(/[$,]/g, "").trim();
  const amount = Number.parseFloat(normalized);
  if (!Number.isFinite(amount)) return "";
  const dollars = /million$|m$/.test(normalized)
    ? amount * 1_000_000
    : /k$/.test(normalized)
      ? amount * 1_000
      : amount;
  return `$${Math.round(dollars).toLocaleString("en-US")}`;
}

function extractMoney(messages: string[], monthly: boolean): string {
  for (const message of latestFirst(messages)) {
    const lower = message.toLowerCase();
    const isMonthly = /\b(month|monthly|payment|per month|\/mo)\b/.test(lower);
    if (monthly !== isMonthly) continue;
    const match =
      lower.match(
        /(?:\$|under|around|about|up to|budget(?: is| of)?|max(?:imum)?|comfort(?:able)?(?: around| at)?)\s*(\d+(?:\.\d+)?\s*(?:k|m|million)?|\d{2,3}(?:,\d{3})+)\b/
      ) ||
      lower.match(/\b(\d{2,3}(?:,\d{3})+|\d+(?:\.\d+)?\s*(?:k|m|million))\b/) ||
      (!monthly ? lower.match(/^\$?\s*(\d{5,7})\s*$/) : null) ||
      (monthly ? lower.match(/\b(\d{3,5})\s*(?:a month|per month|monthly|\/mo)\b/) : null);
    if (match) return moneyLabel(match[1]);
  }
  return "";
}

function extractBudget(lead: any, messages: string[]): string {
  const fromConversation = extractMoney(messages, false);
  if (fromConversation) return fromConversation;
  const saved = lead?.qualification_data?.budget || lead?.price_range;
  if (!isPlaceholder(saved)) return clean(saved);
  return "";
}

function extractFinancing(lead: any, messages: string[]): string {
  for (const message of latestFirst(messages)) {
    const text = message.toLowerCase();
    if (/not (?:yet )?pre-?approved|no lender|need (?:a )?lender|lender intro|introduce me to (?:a |the |your )?lender|help with (?:a )?lender|haven'?t (?:talked|spoken) to (?:a )?lender|need (?:a )?pre-?approval|^lender[.! ]*$/.test(text)) {
      return "Needs Pre-Approval";
    }
    if (/not (?:paying )?cash|not a cash buyer/.test(text)) return "Financing";
    if (/all cash|cash buyer|paying cash|pay cash/.test(text)) return "Cash";
    if (/pre-?approved|already approved|have (?:a )?lender|working with (?:a )?lender/.test(text)) {
      return "Pre-Approved";
    }
    if (/\bva loan\b|\bva\b/.test(text)) return "VA Loan";
    if (/\bfha loan\b|\bfha\b/.test(text)) return "FHA Loan";
    if (/conventional/.test(text)) return "Conventional";
    if (/need (?:a )?(?:mortgage|loan|financing)/.test(text)) return "Needs Pre-Approval";
  }
  const saved =
    lead?.qualification_data?.financing_status || lead?.financing_status || lead?.financing;
  return isPlaceholder(saved) ? "" : clean(saved);
}

function extractTimeline(lead: any, messages: string[]): string {
  for (const message of latestFirst(messages)) {
    const match = message.match(
      /(immediately|asap|right away|pretty soon|soon|in the near future|this month|next month|within 30 days|under 30 days|30\s*[-–]\s*60 days|within (?:2|3) months|a few (?:weeks|months)|a couple (?:of )?(?:weeks|months)|3\s*[-–]\s*6 months|6\+?\s*months|next year|this year|after the holidays|no rush|just looking|just exploring|\d+\s*(?:days|weeks|months))/i
    );
    if (match) return clean(match[0]);
  }
  const saved = lead?.qualification_data?.timeline || lead?.timeline;
  return isPlaceholder(saved) ? "" : clean(saved);
}

function extractCriteria(messages: string[]): string {
  const found = new Set<string>();
  const text = messages.join(" ").toLowerCase();
  const beds = text.match(/\b(\d)\s*(?:bed|bedroom|bd)\b/);
  const baths = text.match(/\b(\d(?:\.\d)?)\s*(?:bath|bathroom|ba)\b/);
  if (beds) found.add(`${beds[1]} bed`);
  if (baths) found.add(`${baths[1]} bath`);
  if (!beds && !baths && /beds? and baths?|bedrooms? and bathrooms?/.test(text)) {
    found.add("beds and baths");
  }
  for (const [pattern, label] of [
    [/single[- ]family/, "single-family"],
    [/condo/, "condo"],
    [/townhome|townhouse/, "townhome"],
    [/duplex/, "duplex"],
    [/multifamily|multi-family/, "multifamily"],
    [/pool/, "pool"],
    [/garage/, "garage"],
    [/waterfront|water view/, "waterfront"],
    [/no hoa|low hoa/, "low/no HOA"],
    [/good schools?/, "good schools"],
    [/fixer|rehab|value-add/, "value-add"],
    [/turnkey|move-in ready/, "turnkey"],
    [/cash flow/, "cash flow"],
    [/cap rate/, "cap-rate focused"],
  ] as Array<[RegExp, string]>) {
    if (pattern.test(text)) found.add(label);
  }
  return [...found].join(", ");
}

function extractMotivation(messages: string[]): string {
  const text = messages.join(" ").toLowerCase();
  const reasons: Array<[RegExp, string]> = [
    [/relocat|moving (?:to|for)|new job|job transfer/, "relocating"],
    [/upsiz|more space|growing family|baby/, "needs more space"],
    [/downsiz|too much house|empty nest/, "downsizing"],
    [/divorce|separat/, "life change"],
    [/estate|inherited|probate/, "estate/inherited property"],
    [/tired landlord|tenant/, "landlord transition"],
    [/retir/, "retirement move"],
    [/school/, "school-driven move"],
    [/closer to family/, "closer to family"],
    [/investment|portfolio|cash flow|flip/, "investment goal"],
    [/rent (?:is|keeps) (?:going up|rising)|tired of renting/, "tired of renting"],
  ];
  return reasons.find(([pattern]) => pattern.test(text))?.[1] || "";
}

function extractAgentStatus(messages: string[], lastQuestionKey: SlotKey | "" = ""): string {
  const latest = (messages[messages.length - 1] || "").toLowerCase().trim();
  if (
    lastQuestionKey === "agent_status" &&
    /^(you(?:'re| are)? (?:the )?first|first|you|no one|nobody|not yet|no)[.! ]*$/.test(latest)
  ) {
    return "No agent";
  }
  for (const message of latestFirst(messages)) {
    const text = message.toLowerCase();
    if (/already (?:have|working with) (?:an? )?(?:agent|realtor)|my agent|our agent|signed with/.test(text)) {
      return "Already has an agent";
    }
    if (/no agent|not working with (?:an? )?(?:agent|realtor)|don'?t have (?:an? )?(?:agent|realtor)|you(?:'re| are) the first|first (?:team|agent|person) (?:i|we)(?:'ve| have)? (?:talked|spoken)/.test(text)) {
      return "No agent";
    }
  }
  return "";
}

function detectMeetingFormat(messages: string[], lastQuestionKey: SlotKey | "" = ""): MeetingFormat {
  const latest = (messages[messages.length - 1] || "").toLowerCase().trim();
  if (lastQuestionKey === "meeting_format") {
    if (/^(phone|call|phone call)( is fine| works| please)?[.! ]*$/.test(latest)) return "Phone Call";
    if (/^(video|zoom|google meet|facetime)( is fine| works| please)?[.! ]*$/.test(latest)) return "Google Meet / Zoom";
    if (/^(in person|in-person|tour|showing)( is fine| works| please)?[.! ]*$/.test(latest)) return "In-Person";
  }
  for (const message of latestFirst(messages)) {
    const text = message.toLowerCase();
    if (/\b(in person|in-person|walkthrough|walk through|tour|showing)\b/.test(text)) return "In-Person";
    if (/\b(google meet|zoom|video call|facetime)\b/.test(text)) return "Google Meet / Zoom";
    if (/\b(phone call|by phone|over the phone|call me)\b/.test(text) || /^phone( is fine| works| please)?[.! ]*$/.test(text.trim())) return "Phone Call";
  }
  return "";
}

function detectMeetingTime(
  messages: string[],
  lastQuestionKey: SlotKey | "",
  meetingFormat: MeetingFormat = ""
): { time: string; requested: boolean } {
  for (const message of latestFirst(messages)) {
    const text = message.toLowerCase();
    const explicit = message.match(
      /\b(today|tomorrow|this weekend|next week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:morning|afternoon|evening))?(?:\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?\b/i
    );
    const clock = message.match(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/i);
    const partOfDay = message.match(/\b(morning|afternoon|evening)\b/i);
    const time = clean(explicit?.[0] || clock?.[0] || (lastQuestionKey === "meeting_time" ? partOfDay?.[0] : "") || "");
    if (!time) continue;
    const requested =
      /\b(book|schedule|set (?:it|that) up|works for me|that works|yes|yeah|sure|okay|ok)\b/.test(text) ||
      lastQuestionKey === "meeting_time" ||
      Boolean(meetingFormat && explicit);
    return { time, requested };
  }
  return { time: "", requested: false };
}

function detectObjection(message: string): string {
  const text = message.toLowerCase();
  if (/just looking|just browsing|only looking|not serious/.test(text)) return "just_looking";
  if (/too expensive|overpriced|price is (?:too )?high|can'?t afford/.test(text)) return "price";
  if (/already (?:have|working with) (?:an? )?(?:agent|realtor)/.test(text)) return "has_agent";
  if (/don'?t (?:want|need) (?:to be )?(?:called|contacted)|too many (?:calls|texts)|stop (?:calling|texting)/.test(text)) return "contact_fatigue";
  if (/not ready|bad timing|maybe later|not right now/.test(text)) return "timing";
  if (/why do you need|don'?t want to share|privacy/.test(text)) return "privacy";
  if (/commission|fee|how much do you charge/.test(text)) return "fees";
  if (/send (?:me )?(?:the )?(?:info|information|details) first/.test(text)) return "info_first";
  return "";
}

function buildSlots(lead: any, messages: string[], latest: string, state: ConversationState): Slots {
  const sourceHint = [lead?.lead_source, lead?.source, lead?.notes].filter(Boolean).join(" ");
  const intent = detectIntent(messages, lead?.qualification_data?.asset_type, sourceHint);
  const meetingFormat = detectMeetingFormat(messages, state.lastQuestionKey);
  const meeting = detectMeetingTime(messages, state.lastQuestionKey, meetingFormat);
  const latestLower = latest.toLowerCase().trim();
  const simpleNo = /^(no|nope|nah|not now|not right now|maybe later|later|no thanks)[.! ]*$/.test(latestLower);
  const simpleYes = /^(yes|yeah|yep|sure|okay|ok|please|sounds good|go ahead|do it|yes please)[.! ]*$/.test(latestLower);

  return {
    intent,
    location: extractLocation(lead, messages),
    criteria: extractCriteria(messages),
    motivation: extractMotivation(messages),
    budget: extractBudget(lead, messages),
    monthlyComfort: extractMoney(messages, true),
    financing: extractFinancing(lead, messages),
    priceExpectation:
      extractMoney(messages.filter((m) => /sell|worth|expect|hoping to get|list/i.test(m)), false) ||
      (messages.some((m) => /show me (?:the )?comps|comps first|comparable sales first|no price in mind|don'?t know what it'?s worth/i.test(m))
        ? "Comps first"
        : "") ||
      clean(lead?.qualification_data?.price_expectation),
    timeline: extractTimeline(lead, messages),
    agentStatus:
      extractAgentStatus(messages, state.lastQuestionKey) ||
      clean(lead?.qualification_data?.agent_status),
    email: latestFirst(messages).join(" ").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || clean(lead?.email),
    meetingFormat,
    meetingTime: meeting.time,
    appointmentRequested: meeting.requested,
    lenderPermission:
      (simpleYes && state.lastQuestionKey === "lender_permission") ||
      /yes.*(?:lender|intro|introduce)|(?:lender|intro).*yes|introduce me|connect me with (?:the |your )?lender|send (?:me )?(?:the )?lender|\bneed (?:a )?lender\b|^lender[.! ]*$/.test(
        latestLower
      ) ||
      messages.some((m) => /^(lender intro|need (?:a )?lender)[.! ]*$/i.test(m.trim())) ||
      Boolean(lead?.qualification_data?.lender_permission),
    lenderDeclined:
      (simpleNo && state.lastQuestionKey === "lender_permission") ||
      /don'?t (?:want|need) (?:a |the )?lender|no lender intro/.test(latestLower),
    meetingDeclined:
      (simpleNo && ["next_step", "meeting_format", "meeting_time"].includes(state.lastQuestionKey)) ||
      /don'?t want (?:a )?(?:call|meeting|tour)|no (?:call|meeting|tour)/.test(latestLower),
    wantsHuman:
      /\b(speak|talk) to (?:a |an )?(human|agent|person|someone real)\b|\breal person\b|\bcall me now\b/.test(latestLower),
    wantsOffer:
      /\b(write|make|submit|put in) an offer\b|\bready to offer\b/.test(latestLower) &&
      intent !== "Seller",
    optedOut: /^(stop|unsubscribe|opt out|remove me|do not contact|don't contact me)[.! ]*$/i.test(latestLower),
    objection: detectObjection(latest),
    askedQuestion: latest.includes("?") || /^(what|when|where|why|how|can|could|do|does|is|are)\b/i.test(latest.trim()),
  };
}

function isLongTimeline(timeline: string): boolean {
  return /6\+?\s*months|next year|no rush|just looking|just exploring/i.test(timeline);
}

function scoreLead(slots: Slots, messages: string[], lead: any): ScoreResult {
  const breakdown: Record<string, number> = {};
  const reasons: string[] = [];
  const unknowns: string[] = [];
  const add = (key: string, points: number, reason?: string) => {
    breakdown[key] = points;
    if (points > 0 && reason) reasons.push(reason);
  };

  add("intent", slots.intent === "Unclassified" ? 0 : 10, `Intent identified: ${slots.intent}`);
  add("location", slots.location ? 15 : 0, slots.location ? `Market/property identified: ${slots.location}` : undefined);
  if (!slots.location) unknowns.push("location");

  const fitKnown = Boolean(slots.criteria || slots.motivation);
  add("fit", fitKnown ? 15 : 0, slots.criteria ? `Criteria: ${slots.criteria}` : slots.motivation ? `Motivation: ${slots.motivation}` : undefined);
  if (!fitKnown) unknowns.push("criteria or motivation");

  const moneyKnown = Boolean(
    slots.budget || slots.monthlyComfort || (slots.priceExpectation && slots.priceExpectation !== "Comps first")
  );
  add("money", moneyKnown ? 15 : 0, slots.budget ? `Budget: ${slots.budget}` : slots.monthlyComfort ? `Monthly comfort: ${slots.monthlyComfort}` : slots.priceExpectation ? `Price expectation: ${slots.priceExpectation}` : undefined);
  if (!moneyKnown) unknowns.push("budget or price expectation");

  const financingPoints =
    slots.intent === "Seller"
      ? slots.priceExpectation && slots.priceExpectation !== "Comps first" ? 15 : slots.location ? 8 : 0
      : /cash|pre-approved/i.test(slots.financing)
        ? 15
        : slots.financing
          ? 9
          : 0;
  add("readiness", financingPoints, slots.financing ? `Financing: ${slots.financing}` : undefined);
  if (!slots.financing && slots.intent !== "Seller") unknowns.push("financing");

  add("timeline", slots.timeline ? (isLongTimeline(slots.timeline) ? 7 : 10) : 0, slots.timeline ? `Timeline: ${slots.timeline}` : undefined);
  if (!slots.timeline) unknowns.push("timeline");

  const substantiveReplies = messages.filter((m) => m.trim().length >= 3).length;
  const engagement = Math.min(15, substantiveReplies * 4 + (slots.appointmentRequested || slots.wantsOffer || slots.wantsHuman ? 7 : 0));
  add("engagement", engagement, substantiveReplies ? `Engaged across ${substantiveReplies} repl${substantiveReplies === 1 ? "y" : "ies"}` : undefined);

  const contactKnown = Boolean(slots.email || lead?.phone || lead?.phone_number);
  add("contact", contactKnown ? 5 : 0, contactKnown ? "Reachable contact on file" : undefined);
  if (!contactKnown) unknowns.push("verified contact");

  const seriousness = Math.min(100, Object.values(breakdown).reduce((sum, value) => sum + value, 0));

  let confidence = 20;
  if (slots.intent !== "Unclassified") confidence += 15;
  if (slots.location) confidence += 15;
  if (moneyKnown) confidence += 15;
  if (slots.financing || (slots.priceExpectation && slots.priceExpectation !== "Comps first")) confidence += 15;
  if (slots.timeline) confidence += 10;
  if (contactKnown) confidence += 10;
  confidence = Math.min(100, confidence);

  let urgency = isLongTimeline(slots.timeline) ? 20 : slots.timeline ? 65 : 35;
  if (/immediately|asap|right away|soon|this month|within 30|under 30/i.test(slots.timeline)) urgency = 85;
  if (slots.appointmentRequested) urgency = Math.max(urgency, 85);
  if (slots.wantsOffer || slots.wantsHuman) urgency = 100;

  const tier = seriousness >= 75 ? "Ready now" : seriousness >= 55 ? "Warm" : seriousness >= 35 ? "Nurture" : "Not enough evidence";
  const evidenceGate = Boolean(
    slots.intent !== "Unclassified" &&
      slots.location &&
      moneyKnown &&
      (slots.financing || (slots.priceExpectation && slots.priceExpectation !== "Comps first")) &&
      contactKnown &&
      (slots.appointmentRequested || slots.wantsOffer || slots.wantsHuman || slots.lenderPermission)
  );

  return {
    seriousness,
    confidence,
    urgency,
    tier,
    hot: seriousness >= 80 && confidence >= 70 && evidenceGate,
    reasons,
    unknowns,
    breakdown,
  };
}

function acknowledge(
  slots: Slots,
  latest: string,
  firstName: string,
  turnCount = 0,
  lastQuestionKey: SlotKey | "" = ""
): string {
  const text = latest.toLowerCase();
  if (/thank/.test(text)) return "Of course.";
  if (/pre-?approved/.test(text) && !/not/.test(text)) return "That puts you in a strong position.";
  if (/cash/.test(text)) return "Cash definitely simplifies things.";
  if (/need (?:a )?lender|not (?:yet )?pre-?approved|^lender[.! ]*$/.test(text)) return "No problem - happy to connect you.";
  if (slots.location && text.includes(slots.location.toLowerCase())) return `${slots.location} makes sense.`;
  if (slots.budget && /\$|\d+\s*k/.test(text)) return `${slots.budget} gives us a clear lane to work in.`;
  if (isLongTimeline(slots.timeline) && /month|year|looking|rush/.test(text)) return "That timing is completely fine.";
  if (/downsiz/.test(text)) return "That makes sense - less upkeep can be a real relief.";
  if (/^(pretty )?soon\b/.test(text)) return "Soon helps us plan the pricing and prep.";
  if (/^(you(?:'re| are)? (?:the )?first|first)\b/.test(text)) return "Appreciate you starting with us.";
  if (/beds? and baths?/.test(text)) return "Beds and baths are a great place to start.";
  if (/lender intro/.test(text)) return "A lender intro is a smart first step.";
  if (/^phone\b|phone call/.test(text)) return "Phone works.";
  if (lastQuestionKey === "agent_status" && /^(no|nope|not yet)\b/.test(text)) {
    return "Perfect - we'll take good care of you.";
  }
  if (/tomorrow/.test(text)) return "Perfect.";
  if (/^(yes|yeah|yep|sure|okay|ok)\b/.test(text)) return "Sounds good.";
  if (/^(no|nope|nah)\b/.test(text)) return "No problem at all.";
  const rotations = [
    firstName ? `Got it, ${firstName}.` : "Got it.",
    "Thanks - that helps.",
    "Okay, that gives me a clearer picture.",
    "Appreciate that.",
  ];
  return rotations[Math.abs(turnCount) % rotations.length];
}

function valueOffer(slots: Slots): string {
  if (slots.intent === "Seller") return "a comparable-sales and net-proceeds snapshot, so you can see what you'd likely walk away with";
  if (slots.intent === "Investor") return "a buy-box deal sheet matched to your criteria";
  if (slots.intent === "Buyer + Seller") return "a sell-and-buy plan that lines up both sides";
  return "a short list matched to your area and budget, with the real monthly-payment picture";
}

function planConversation(params: {
  slots: Slots;
  state: ConversationState;
  latest: string;
  firstName: string;
  brokerageName: string;
  partnerLender: any;
  lenderAlreadySent: boolean;
  lenderMissingAlerted: boolean;
}): Plan {
  const {
    slots,
    state,
    latest,
    firstName,
    partnerLender,
    lenderAlreadySent,
    lenderMissingAlerted,
  } = params;
  const ack = acknowledge(slots, latest, firstName, state.turnCount, state.lastQuestionKey);
  const asked = (key: SlotKey) => state.asked[key] || 0;
  const unavailable = (key: SlotKey) => state.unknown.includes(key) || asked(key) >= 2;
  const offer = valueOffer(slots);

  if (slots.optedOut) {
    return {
      key: "opt_out",
      goal: "Confirm the opt-out respectfully and end outreach. Do not ask another question.",
      why: "Consent controls every later step.",
      valueOffer: "",
      fallback: "Understood - I'll stop reaching out. If you ever need anything down the road, you're welcome to contact us.",
    };
  }

  if (
    slots.appointmentRequested &&
    state.lastQuestionKey === "confirmed" &&
    /^(thank you|thanks|ok|okay|perfect|great|sounds good|got it|appreciate it)[.! ]*$/i.test(latest.trim())
  ) {
    return {
      key: "confirmed",
      goal: "Close warmly in one short sentence. Do not repeat the appointment summary and do not ask another question.",
      why: "The lead already acknowledged the next step; repeating it feels robotic.",
      valueOffer: "",
      fallback: /thank|appreciate/i.test(latest)
        ? "You're welcome - we'll take it from here."
        : "Anytime - we'll take it from here.",
    };
  }

  if (slots.wantsOffer) {
    return {
      key: "offer",
      goal: "Confirm they want help preparing an offer and that the team will follow up to verify terms. Do not claim an offer was submitted.",
      why: "An offer-ready buyer belongs in the OperDeal handoff lane.",
      valueOffer: "an offer-prep review",
      fallback: `${ack} I'll flag this for the team to review the property and terms with you before anything is submitted. What's the best number or email for that follow-up?`,
    };
  }

  if (slots.wantsHuman) {
    return {
      key: "human",
      goal: "Honor the request for a person, confirm the team has the context, and ask only for the best callback detail if it is missing.",
      why: "A human request outranks continued automation.",
      valueOffer: "",
      fallback: `${ack} I'll have someone from our team reach out with the details you've already shared, so you don't have to repeat yourself.`,
    };
  }

  // IMMEDIATE PREFERRED LENDER DELIVERY (Rotating from agent's partner_lenders)
  if (
    slots.intent !== "Seller" &&
    slots.financing === "Needs Pre-Approval" &&
    slots.lenderPermission &&
    !lenderAlreadySent &&
    !lenderMissingAlerted
  ) {
    const nextQuestion = !slots.timeline
      ? "What's your ideal timing if the right home comes up - soon, a few months out, or just watching for now?"
      : "Would you like me to text over a short list of homes that fit your budget while you get pre-approved?";

    if (partnerLender) {
      const contact = formatLenderContact(partnerLender);
      return {
        key: "lender_delivered",
        goal: "Share the preferred lender's exact contact details immediately and move forward.",
        why: "Instant delivery of the rotated preferred lender prevents stalled conversations.",
        valueOffer: "",
        fallback: `Here is one of our trusted preferred lenders you can reach out to right away: ${contact}. ${nextQuestion}`,
        forceExactFallback: true,
      };
    }

    // No preferred lender configured in Settings -> alert agent in OperReach & keep lead moving
    return {
      key: "lender_delivered",
      goal: "Let the lead know our team will text our preferred lender's contact info directly, and ask the next helpful question without looping.",
      why: "No preferred lender is configured in Settings yet; agent is being alerted to send it.",
      valueOffer: "",
      fallback: `${ack} I've alerted our agent to text you their preferred lender's direct contact info. In the meantime, ${nextQuestion.charAt(0).toLowerCase()}${nextQuestion.slice(1)}`,
      forceExactFallback: true,
    };
  }

  if (slots.objection === "has_agent" || slots.agentStatus === "Already has an agent") {
    return {
      key: "objection",
      goal: "Respect the existing agent relationship. Do not compete or keep qualifying unless they ask for a second opinion or market updates.",
      why: "A lead tied to another agent is not ours to convert.",
      valueOffer: "occasional market updates only if wanted",
      fallback: `${ack} I don't want to step on your agent's toes. Would occasional market updates still be helpful, or should I leave it with them?`,
    };
  }

  if (slots.objection) {
    const objectionFallbacks: Record<string, string> = {
      just_looking: `${ack} Looking is how most good decisions start. I can send only homes that actually fit what you like - what would make one worth a closer look?`,
      price: `${ack} The sticker price only tells part of it. I can break down the real monthly cost and what similar homes are selling for - would that help you judge it?`,
      contact_fatigue: `${ack} I'll keep this to text and only when there's something relevant. Would a short list of matches be useful, or should I pause updates?`,
      timing: `${ack} We can move at your pace. I can watch the market quietly and only flag something that fits - what should I watch for?`,
      privacy: `${ack} Fair question. I only ask so I don't send you the wrong homes or waste your time, and you can skip anything you're not comfortable sharing.`,
      fees: `${ack} Fees depend on the situation and agreement, so I don't want to quote you something inaccurate. The team can walk through it clearly before you commit to anything.`,
      info_first: `${ack} Happy to start with information, no pressure. What would be most useful first - pricing, monthly cost, or similar options?`,
    };
    return {
      key: "objection",
      goal: `${slots.askedQuestion ? "Answer their question first using only known facts; if it needs verification, say the team will verify it. " : ""}Answer the ${slots.objection.replace(/_/g, " ")} concern honestly, lower pressure, and offer one useful next step. Do not invent prices, fees, listing facts, or availability.`,
      why: "Conversion comes from removing the concern, not pushing past it.",
      valueOffer: offer,
      fallback: objectionFallbacks[slots.objection] || `${ack} That's fair. What would make this most useful for you right now?`,
    };
  }

  const questionBridge = slots.askedQuestion
    ? "Answer their question first using only known facts. If the answer needs listing, fee, legal, or availability verification, say the team will verify it rather than guessing. Then bridge naturally to the goal."
    : "";

  const makePlan = (key: SlotKey, goal: string, why: string, fallback: string): Plan => ({
    key,
    goal: [questionBridge, goal].filter(Boolean).join(" "),
    why,
    valueOffer: offer,
    fallback,
  });

  if (slots.intent === "Unclassified" && !unavailable("intent")) {
    return makePlan(
      "intent",
      "Learn whether they are buying, selling, investing, or doing more than one, using easy choices.",
      "The right branch prevents irrelevant questions.",
      `${ack} Are you mainly thinking about buying, selling, investing, or a mix?`
    );
  }

  if (!slots.location && !unavailable("location")) {
    const fallback =
      slots.intent === "Seller"
        ? `${ack} What's the address of the place you're thinking about selling? I'll use it to pull comparable sales, not to blast you with calls.`
        : `${ack} Which area are you most interested in? Even a city or a couple of neighborhoods is enough to start.`;
    return makePlan("location", "Learn the property address for a seller or the target area for a buyer/investor, and briefly say why it helps.", "Location makes every later recommendation real.", fallback);
  }

  if (
    slots.criteria === "beds and baths" &&
    !/\d\s*(?:bed|bath)/.test(latest.toLowerCase()) &&
    !unavailable("criteria")
  ) {
    return makePlan(
      "criteria",
      "Ask how many bedrooms and bathrooms they need. Do not repeat the general must-haves question.",
      "A count turns a general preference into a searchable shortlist.",
      `${ack} How many bedrooms and bathrooms are you thinking?`
    );
  }

  if (!slots.criteria && !slots.motivation && !unavailable("criteria")) {
    const fallback =
      slots.intent === "Seller"
        ? `${ack} What's prompting the possible move - more space, downsizing, relocating, or something else?`
        : slots.intent === "Investor"
          ? `${ack} What does a good deal look like for you - cash flow, a flip, long-term hold, or a specific property type?`
          : `${ack} What matters most in the home - beds and baths, a certain neighborhood, schools, a pool, or something else?`;
    return makePlan("criteria", "Learn the must-haves or motivation behind the move.", "People convert when the next step reflects what they actually care about.", fallback);
  }

  if (!slots.budget && !slots.monthlyComfort && !slots.priceExpectation && !unavailable("budget")) {
    const fallback =
      slots.intent === "Seller"
        ? `${ack} Do you have a price in mind you'd hope to get, or would it help to see recent comparable sales first?`
        : `${ack} What price range feels comfortable? A rough range is fine - I can also translate it into an estimated monthly payment.`;
    return makePlan("budget", "Learn a rough budget, monthly comfort, or seller price expectation without making it feel like a financial interrogation.", "Budget protects them from irrelevant options.", fallback);
  }

  if (slots.intent !== "Seller" && !slots.financing && !unavailable("financing")) {
    return makePlan(
      "financing",
      "Ask whether they are paying cash, already pre-approved, or would like a lender introduction. Frame it as strengthening their position.",
      "Financing readiness decides whether a tour or offer can move quickly.",
      `${ack} Are you planning to pay cash, already pre-approved, or would a quick lender intro help?`
    );
  }

  if (!slots.timeline && !unavailable("timeline")) {
    return makePlan(
      "timeline",
      "Learn their ideal timing while making clear any timeline is acceptable.",
      "Timeline sets urgency and follow-up cadence; it is not a rejection gate.",
      `${ack} What's your ideal timing if the right situation came up - soon, a few months out, or just watching for now?`
    );
  }

  if (!slots.agentStatus && !unavailable("agent_status")) {
    return makePlan(
      "agent_status",
      "Ask whether they are already working with an agent, respectfully and without pressure.",
      "This avoids interfering with an existing relationship.",
      `${ack} Are you already working with an agent, or is our team the first you've talked with?`
    );
  }

  if (
    slots.intent !== "Seller" &&
    slots.financing === "Needs Pre-Approval" &&
    !slots.lenderPermission &&
    !slots.lenderDeclined &&
    !lenderAlreadySent &&
    !lenderMissingAlerted &&
    !unavailable("lender_permission")
  ) {
    return makePlan(
      "lender_permission",
      "Ask permission before sharing a preferred lender's contact details. Explain the benefit in one plain sentence.",
      "Consent turns a lender referral into help instead of a surprise call.",
      `${ack} I can text you one of our trusted preferred lenders for a quick pre-approval picture, with no obligation. Would you like me to send their info?`
    );
  }

  if (slots.meetingDeclined) {
    if (state.lastQuestionKey === "next_step") {
      return makePlan(
        "next_step",
        "Respect the no. Do not re-offer the same shortlist, snapshot, or call. Ask what, if anything, would actually be useful, or offer to pause.",
        "Repeating a declined offer destroys trust.",
        `${ack} I won't send anything for now. Would occasional updates be helpful, or should I pause outreach?`
      );
    }
    return makePlan(
      "next_step",
      "Respect the declined meeting and offer useful information by text instead. Do not keep pushing a call.",
      "A smaller yes today beats a forced meeting that gets ignored.",
      `${ack} I can send ${offer} by text instead, and you can look it over whenever. Would that be helpful?`
    );
  }

  if (!slots.meetingFormat && !unavailable("meeting_format")) {
    const close =
      slots.intent === "Seller"
        ? `I can put together ${offer}. Would you rather review it on a quick phone call, by video, or in person at the property?`
        : slots.intent === "Investor"
          ? `I can send ${offer} and walk through the numbers. Would a quick phone call, video call, or in-person look work best?`
          : `I can send ${offer}. Would you rather talk it through by phone, video, or see a strong match in person?`;
    return makePlan(
      "meeting_format",
      "Offer the concrete value first, then let them choose the easiest way to review it.",
      "Choice lowers friction and creates a real next step.",
      `${ack} ${close}`
    );
  }

  if (slots.meetingFormat && !slots.meetingTime && !unavailable("meeting_time")) {
    return makePlan(
      "meeting_time",
      `Ask for a day and time for the ${slots.meetingFormat}, offering morning/afternoon choices if that is easier. Say the team will confirm; do not claim it is booked.`,
      "A specific time converts interest into an appointment request.",
      `${ack} What day works best for the ${slots.meetingFormat.toLowerCase()} - and is morning or afternoon easier?`
    );
  }

  if (slots.appointmentRequested || (slots.meetingFormat && slots.meetingTime)) {
    return makePlan(
      "confirmed",
      "Summarize the requested next step and time, and say the team will confirm it. Never claim a calendar booking unless a calendar write actually succeeded.",
      "Honest confirmation protects trust.",
      `${ack} I have your ${slots.meetingFormat ? slots.meetingFormat.toLowerCase() : "follow-up"} request${slots.meetingTime ? ` for ${slots.meetingTime}` : ""} noted. Our team will confirm it shortly so you know it's locked in.`
    );
  }

  if (isLongTimeline(slots.timeline)) {
    return makePlan(
      "next_step",
      "Offer tailored, low-pressure updates based on what they shared and ask permission to send only relevant matches or market changes.",
      "Long-timeline leads convert through relevance over time.",
      `${ack} I'll watch for options that fit and only send the ones worth your attention. Does text work best for those updates?`
    );
  }

  return makePlan(
    "next_step",
    "Summarize what is known, offer the concrete value, and ask for the smallest useful yes.",
    "Every conversation should end with a clear, easy next step.",
    `${ack} I can put together ${offer} next. Would you like me to send that over?`
  );
}

function openingMessage(lead: any, brokerageName: string): { reply: string; key: SlotKey; slots: Slots } {
  const state = defaultState();
  const slots = buildSlots(lead, [], "", state);
  const firstName = firstNameOf(lead);
  const hello = firstName ? `Hi ${firstName},` : "Hi there,";
  const source = clean(lead?.lead_source || lead?.source).toLowerCase();

  let reply: string;
  let key: SlotKey = "intent";
  if (slots.intent === "Seller") {
    key = slots.location ? "timeline" : "location";
    reply = slots.location
      ? `${hello} thanks for connecting with ${brokerageName}. I can pull recent comparable sales and a rough net-proceeds picture for ${slots.location} - what's your ideal timing if the numbers make sense?`
      : `${hello} thanks for connecting with ${brokerageName}. I can pull recent comparable sales and a rough net-proceeds picture for your home - what's the address?`;
  } else if (slots.intent === "Investor") {
    key = slots.location ? "criteria" : "location";
    reply = slots.location
      ? `${hello} thanks for connecting with ${brokerageName}. I can watch ${slots.location} for deals that fit your buy box - are you focused more on cash flow, flips, or long-term holds?`
      : `${hello} thanks for connecting with ${brokerageName}. I can watch for deals that fit your buy box - which market are you focused on?`;
  } else if (slots.intent === "Buyer" || /listing|tour|showing|property/.test(source)) {
    key = slots.location ? "criteria" : "location";
    reply = slots.location
      ? `${hello} thanks for connecting with ${brokerageName}. I saw ${slots.location} caught your eye - what stood out to you, the area, the layout, or the price?`
      : `${hello} thanks for connecting with ${brokerageName}. I can send a short list that actually fits instead of a pile of listings - which area are you focused on?`;
  } else {
    reply = `${hello} thanks for connecting with ${brokerageName}. Are you thinking about buying, selling, investing, or a mix?`;
  }

  return { reply, key, slots };
}

function replyIsSafe(reply: string, slots: Slots, plan: Plan): boolean {
  const text = clean(reply);
  if (!text || text.length > 520) return false;
  if ((text.match(/\?/g) || []).length > 1) return false;
  if (/\b(booked|scheduled|confirmed your appointment|offer (?:was |has been )?submitted|guaranteed|will definitely sell)\b/i.test(text)) return false;
  if (slots.location && plan.key === "location") return false;
  if (slots.budget && plan.key === "budget") return false;
  if (slots.financing && plan.key === "financing") return false;
  if (slots.timeline && plan.key === "timeline") return false;
  if (/pre-?approved/i.test(text) && slots.financing === "Needs Pre-Approval" && !/not|need|intro|help/i.test(text)) return false;
  return true;
}

async function generateNaturalReply(params: {
  plan: Plan;
  slots: Slots;
  history: Array<{ role: string; content: string }>;
  latest: string;
  firstName: string;
  brokerageName: string;
  partnerLender: any;
}): Promise<string> {
  const { plan, slots, history, latest, firstName, brokerageName, partnerLender } = params;

  // For exact lender contact delivery, return the verified contact card verbatim so no phone/email is ever dropped or hallucinated
  if (plan.forceExactFallback) {
    return plan.fallback;
  }

  const lenderLine =
    slots.lenderPermission && partnerLender
      ? formatLenderContact(partnerLender)
      : "Do not promise to send lender info again if it was already handled.";

  const systemPrompt = `You are Reach, the friendly qualification concierge for ${brokerageName}. You text like a sharp, warm human teammate - not a script and not a salesperson reading a form.

Conversation goal for this one reply:
${plan.goal}
Why this matters: ${plan.why}
Useful value you may offer: ${plan.valueOffer || "none this turn"}

Known facts - never ask for these again:
- Name: ${firstName || "unknown"}
- Intent: ${slots.intent}
- Location/property: ${slots.location || "unknown"}
- Criteria/motivation: ${slots.criteria || slots.motivation || "unknown"}
- Budget/monthly comfort/price expectation: ${slots.budget || slots.monthlyComfort || slots.priceExpectation || "unknown"}
- Financing: ${slots.financing || "unknown"}
- Timeline: ${slots.timeline || "unknown"}
- Agent status: ${slots.agentStatus || "unknown"}
- Meeting preference: ${slots.meetingFormat || "not chosen"} ${slots.meetingTime || ""}
- Lender: ${lenderLine}

How to sound:
- Acknowledge the person's actual words first, specifically and briefly.
- Ask at most ONE question. Easy choices are good; interrogation is not.
- Explain why you're asking only when it builds trust.
- Sell the next helpful step, not pressure: a shortlist, payment picture, net sheet, buy-box sheet, tour, or clear follow-up.
- Mirror their energy and length. Use contractions. Use their name sparingly.
- One or two short text-message sentences. No hype, no fake urgency, no "Great question!", no repeating their whole profile back.
- Any timeline can be fine. Never make a long timeline sound like rejection.
- Answer questions honestly. Never invent listing facts, prices, fees, availability, legal advice, or a completed booking/offer.
- Never repeat "I'll send you the lender's contact info shortly/soon."
- Refer to the human as "someone from our team" unless a name is known.
- If they decline, respect it and offer a smaller, useful alternative.

Return only the text message.`;

  const messages = [
    ...history.slice(-14).map((item) => ({
      role: item.role === "assistant" ? "assistant" : "user",
      content: item.content,
    })),
    { role: "user", content: latest },
  ];

  try {
    if (process.env.GEMINI_API_KEY) {
      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": process.env.GEMINI_API_KEY,
          },
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: messages.map((message) => ({
              role: message.role === "assistant" ? "model" : "user",
              parts: [{ text: message.content }],
            })),
            generationConfig: { temperature: 0.55, maxOutputTokens: 180 },
          }),
        }
      );
      if (response.ok) {
        const data = await response.json();
        const text = clean(data?.candidates?.[0]?.content?.parts?.map((part: any) => part?.text || "").join(" "));
        if (replyIsSafe(text, slots, plan)) return text;
      }
    }

    if (process.env.OPENAI_API_KEY) {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          temperature: 0.55,
          max_tokens: 180,
          messages: [{ role: "system", content: systemPrompt }, ...messages],
        }),
      });
      if (response.ok) {
        const data = await response.json();
        const text = clean(data?.choices?.[0]?.message?.content);
        if (replyIsSafe(text, slots, plan)) return text;
      }
    }
  } catch {
    // Fall back immediately to deterministic reply so Twilio never times out.
  }

  return plan.fallback;
}

function updateStateAfterTurn(state: ConversationState, plan: Plan, slots: Slots, latest: string): ConversationState {
  const asked = { ...state.asked };
  asked[plan.key] = (asked[plan.key] || 0) + 1;

  const unknown = new Set(state.unknown);
  const previousKey = state.lastQuestionKey;
  if (previousKey && /^(i don'?t know|not sure|no idea|unsure|maybe|no|none)[.! ]*$/i.test(latest.trim())) {
    if (previousKey === "criteria" || !/^(no|none)[.! ]*$/i.test(latest.trim())) {
      unknown.add(previousKey);
    }
  }
  if (slots.location) unknown.delete("location");
  if (slots.budget || slots.monthlyComfort || slots.priceExpectation) unknown.delete("budget");
  if (slots.financing) unknown.delete("financing");
  if (slots.timeline) unknown.delete("timeline");

  const objections = slots.objection && !state.objections.includes(slots.objection)
    ? [...state.objections, slots.objection]
    : state.objections;

  const stage: ConversationState["stage"] =
    slots.optedOut ? "closed" :
    slots.wantsHuman || slots.wantsOffer ? "handoff" :
    slots.meetingDeclined || isLongTimeline(slots.timeline) ? "nurture" :
    ["meeting_format", "meeting_time", "confirmed"].includes(plan.key) ? "close" :
    plan.key === "lender_permission" ? "permission" :
    ["next_step", "lender_delivered"].includes(plan.key) ? "value" :
    "discovery";

  return {
    version: 2,
    turnCount: state.turnCount + 1,
    lastQuestionKey: plan.key === "lender_delivered" ? (!slots.timeline ? "timeline" : "next_step") : plan.key,
    asked,
    unknown: [...unknown],
    objections,
    stage,
    updatedAt: new Date().toISOString(),
  };
}

function summaryFor(slots: Slots, score: ScoreResult): string {
  return [
    slots.intent,
    slots.location || "Area TBD",
    slots.budget || slots.monthlyComfort || slots.priceExpectation || "Budget TBD",
    slots.financing,
    slots.timeline ? `Timeline: ${slots.timeline}` : "",
    `Score ${score.seriousness}/100 ${score.tier}`,
    `Confidence ${score.confidence}/100`,
    `Urgency ${score.urgency}/100`,
  ].filter(Boolean).join(" • ");
}

function mergeSummaryIntoNotes(existingNotes: unknown, summary: string): string {
  const existing = clean(existingNotes);
  const marker = "[Reach qualification summary]";
  const withoutOld = existing.includes(marker)
    ? existing.slice(0, existing.indexOf(marker)).trim()
    : existing;
  return [withoutOld, `${marker} ${summary}`].filter(Boolean).join("\n");
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const leadId = clean(body.leadId);
    const tenantId = clean(body.tenantId);
    const message = clean(body.message).slice(0, MAX_MESSAGE_LENGTH);
    const startOutreach = Boolean(body.startOutreach);

    if (!leadId || (!message && !startOutreach)) {
      return NextResponse.json(
        { error: "leadId and message (or startOutreach) are required" },
        { status: 400 }
      );
    }

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json({ error: "Server configuration is incomplete" }, { status: 500 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const { data: lead, error: leadError } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .maybeSingle();

    if (leadError) throw leadError;
    if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    if (tenantId && lead.tenant_id && tenantId !== lead.tenant_id) {
      return NextResponse.json({ error: "Lead does not belong to this tenant" }, { status: 403 });
    }

    const activeTenantId = lead.tenant_id || tenantId;
    const [{ data: tenant }, { data: ownerProfile }, { data: lenders }] = await Promise.all([
      supabase.from("tenants").select("*").eq("id", activeTenantId).maybeSingle(),
      supabase
        .from("users")
        .select("*")
        .eq("tenant_id", activeTenantId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("partner_lenders")
        .select("*")
        .eq("tenant_id", activeTenantId)
        .eq("is_active", true)
        .order("referrals_count", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(1),
    ]);

    const brokerageName = tenant?.brokerage || ownerProfile?.brokerage || tenant?.name || "our real estate team";
    const partnerLender = lenders?.[0] || null;
    const firstName = firstNameOf(lead);
    const storedHistory = normalizeHistory(lead.conversation_history);
    const suppliedHistory = normalizeHistory(body.history);
    const baseHistory = storedHistory.length ? storedHistory : suppliedHistory;
    const state = readState(lead);

    const lenderAlreadySent = Boolean(lead.qualification_data?.lender_sent || lead.assigned_lender_id);
    const lenderMissingAlerted = Boolean(lead.qualification_data?.lender_missing_alerted);

    if (startOutreach) {
      if (baseHistory.length > 0) {
        return NextResponse.json({
          alreadyStarted: true,
          brokerageName,
          routingLane: lead.qualification_data?.routing_lane || "AI_SMS_QUALIFY",
          conversation_history: baseHistory,
          qualificationData: lead.qualification_data || {},
          qualification_score: Number(lead.qualification_score ?? lead.intent_score ?? 20),
          status: lead.status,
        });
      }

      const opening = openingMessage(lead, brokerageName);
      const score = scoreLead(opening.slots, [], lead);
      const nextState: ConversationState = {
        ...state,
        turnCount: state.turnCount + 1,
        lastQuestionKey: opening.key,
        asked: { ...state.asked, [opening.key]: (state.asked[opening.key] || 0) + 1 },
        stage: "discovery",
        updatedAt: new Date().toISOString(),
      };
      const updatedHistory = [
        { role: "assistant", content: opening.reply, timestamp: new Date().toISOString() },
      ];
      const qualificationData = {
        ...(lead.qualification_data || {}),
        ...(opening.slots.intent !== "Unclassified" ? { asset_type: opening.slots.intent } : {}),
        ...(opening.slots.location ? { location: opening.slots.location } : {}),
        ...(opening.slots.budget ? { budget: opening.slots.budget } : {}),
        routing_lane: "AI_SMS_QUALIFY" as RoutingLane,
        routing_reason: "Natural AI qualification started on lead receipt.",
        conversation_state: nextState,
        score_breakdown: score.breakdown,
        confidence_score: score.confidence,
        urgency_score: score.urgency,
        qualification_tier: score.tier,
        is_hot: false,
      };
      const nextStatus = lead.status === "New Leads" ? "Contacted" : lead.status;

      const { error } = await supabase
        .from("leads")
        .update({
          status: nextStatus,
          qualification_score: score.seriousness,
          intent_score: score.seriousness,
          qualification_data: qualificationData,
          conversation_history: updatedHistory,
          last_contacted_at: new Date().toISOString(),
        })
        .eq("id", leadId);
      if (error) throw error;

      return NextResponse.json({
        reply: opening.reply,
        brokerageName,
        routingLane: "AI_SMS_QUALIFY",
        qualification_score: score.seriousness,
        confidence_score: score.confidence,
        urgency_score: score.urgency,
        qualification_tier: score.tier,
        is_hot: false,
        status: nextStatus,
        qualificationData,
        conversation_history: updatedHistory,
        autoConvertMode: "AI_HANDLING",
      });
    }

    const userMessages = [
      ...baseHistory.filter((item) => item.role === "user").map((item) => item.content),
      message,
    ];
    const slots = buildSlots(lead, userMessages, message, state);
    const score = scoreLead(slots, userMessages, lead);
    const plan = planConversation({
      slots,
      state,
      latest: message,
      firstName,
      brokerageName,
      partnerLender,
      lenderAlreadySent,
      lenderMissingAlerted,
    });
    let reply = await generateNaturalReply({
      plan,
      slots,
      history: baseHistory,
      latest: message,
      firstName,
      brokerageName,
      partnerLender,
    });
    const nextState = updateStateAfterTurn(state, plan, slots, message);

    const needsLender = slots.intent !== "Seller" && slots.financing === "Needs Pre-Approval";
    const deliveredLenderThisTurn = plan.key === "lender_delivered" && Boolean(partnerLender);
    const missingLenderThisTurn = plan.key === "lender_delivered" && !partnerLender;

    let routingLane: RoutingLane = "AI_SMS_QUALIFY";
    let routingReason = "Reach is qualifying naturally by text.";

    if (slots.optedOut) {
      routingLane = "NURTURE_DRIP";
      routingReason = "Lead opted out. Automated outreach must stop.";
    } else if (slots.wantsOffer) {
      routingLane = "OPERDEAL_OFFER";
      routingReason = "Buyer is ready to prepare an offer - queued for OperDeal handoff.";
    } else if (slots.wantsHuman || slots.appointmentRequested) {
      routingLane = "HUMAN_CALL_NOW";
      routingReason = slots.wantsHuman
        ? "Lead explicitly requested a human."
        : "Lead requested a specific next step/time - team confirmation needed.";
    } else if ((deliveredLenderThisTurn || (needsLender && slots.lenderPermission && partnerLender)) && partnerLender) {
      routingLane = "LENDER_WARM_TRANSFER";
      routingReason = `Sent rotated preferred lender ${partnerLender.full_name} to lead.`;
    } else if (slots.meetingDeclined || (isLongTimeline(slots.timeline) && score.seriousness < 55)) {
      routingLane = "NURTURE_DRIP";
      routingReason = slots.meetingDeclined
        ? "Lead declined a meeting; continue with useful, low-pressure updates."
        : "Longer timeline with limited evidence so far; nurture with relevant updates.";
    }

    let nextStatus = lead.status || "New Leads";
    if (routingLane === "OPERDEAL_OFFER" && nextStatus !== "Closed Deals") {
      nextStatus = "Active Offers";
    } else if (
      routingLane === "HUMAN_CALL_NOW" &&
      ["New Leads", "Contacted"].includes(nextStatus)
    ) {
      nextStatus = "Property Tours";
    } else if (nextStatus === "New Leads") {
      nextStatus = "Contacted";
    }

    const historyWithUser = [...baseHistory];
    const last = historyWithUser[historyWithUser.length - 1];
    if (!last || last.role !== "user" || last.content !== message) {
      historyWithUser.push({ role: "user", content: message, timestamp: new Date().toISOString() });
    }
    const updatedHistory = [
      ...historyWithUser,
      { role: "assistant", content: reply, timestamp: new Date().toISOString() },
    ].slice(-MAX_HISTORY_ITEMS);

    const summary = summaryFor(slots, score);
    const qualificationData = {
      ...(lead.qualification_data || {}),
      ...(slots.intent !== "Unclassified" ? { asset_type: slots.intent } : {}),
      ...(slots.location ? { location: slots.location } : {}),
      ...(slots.criteria ? { criteria: slots.criteria } : {}),
      ...(slots.motivation ? { motivation: slots.motivation } : {}),
      ...(slots.budget ? { budget: slots.budget } : {}),
      ...(slots.monthlyComfort ? { monthly_comfort: slots.monthlyComfort } : {}),
      ...(slots.priceExpectation ? { price_expectation: slots.priceExpectation } : {}),
      ...(slots.timeline ? { timeline: slots.timeline } : {}),
      ...(slots.financing ? { financing_status: slots.financing } : {}),
      ...(slots.agentStatus ? { agent_status: slots.agentStatus } : {}),
      ...(slots.email ? { email: slots.email } : {}),
      ...(slots.meetingFormat ? { meeting_format: slots.meetingFormat } : {}),
      ...(slots.meetingTime ? { meeting_time_requested: slots.meetingTime } : {}),
      lender_permission: slots.lenderPermission,
      lender_declined: slots.lenderDeclined,
      lender_sent: lenderAlreadySent || deliveredLenderThisTurn,
      ...(deliveredLenderThisTurn && partnerLender
        ? {
            lender_sent_at: new Date().toISOString(),
            lender_sent_id: partnerLender.id,
            lender_sent_name: partnerLender.full_name,
          }
        : {}),
      lender_missing_alerted: lenderMissingAlerted || missingLenderThisTurn,
      meeting_declined: slots.meetingDeclined,
      opted_out: slots.optedOut,
      routing_lane: routingLane,
      routing_reason: routingReason,
      summary,
      score_breakdown: score.breakdown,
      score_reasons: score.reasons,
      score_unknowns: score.unknowns,
      confidence_score: score.confidence,
      urgency_score: score.urgency,
      qualification_tier: score.tier,
      is_hot: score.hot,
      concierge_next_slot: plan.key,
      conversation_state: nextState,
    };

    const fullThreadText = updatedHistory
      .filter((h) => h.role === "user")
      .map((h) => h.content)
      .join("\n");
    // Nationwide auto-enrollment from the whole thread: dynamic city/state
    // resolution with the lead/workspace area code as the state hint.
    const smsProfile = await enrichLeadProfile(fullThreadText, {
      phone: lead.phone,
      stateHint: stateHintFromPhone(tenant?.twilio_phone_number),
    });
    const resolvedRole =
      slots.intent !== "Unclassified"
        ? slots.intent === "Buyer + Seller"
          ? "Buyer & Seller"
          : slots.intent
        : resolveLeadRole(smsProfile, lead.lead_role);

    const resolvedLocation =
      slots.location ||
      smsProfile.cityStateQueries[0] ||
      (smsProfile.towns.length > 0 ? smsProfile.towns.join(", ") : "") ||
      (smsProfile.zipCodes.length > 0 ? `ZIP ${smsProfile.zipCodes.join(", ")}` : "") ||
      lead.location ||
      "";

    if (resolvedRole) {
      (qualificationData as any).asset_type = resolvedRole;
      (qualificationData as any).lead_role_confirmed = true;
    }
    if (resolvedLocation) {
      (qualificationData as any).location = resolvedLocation;
    }
    if (smsProfile.hasSignal) {
      const existingDrip = (lead.qualification_data?.zip_drip || {}) as Record<string, any>;
      let mergedDrip = mergeZipDripEnrollment(existingDrip, smsProfile);
      // Licensed-state guardrail: pause listing sends and confirm the place
      // when the lead targets a state the workspace is not licensed in.
      const licensedStates = licensedStatesFromTenant(tenant);
      if (licensedStates.length > 0) {
        if (existingDrip.needsLocationConfirmation && existingDrip.confirmationSentAt) {
          const verdict = interpretConfirmationReply(String(message || ""), {
            detectedState: existingDrip.detectedState,
            licensedStates,
          });
          if (verdict === "corrected-in") {
            mergedDrip = correctZipDripToLicensedState(mergedDrip, licensedStates);
            reply = `Perfect — I'll send you ${stateListLabel(licensedStates)} listings. Which city or ZIP in ${stateListLabel(licensedStates)} should I focus on?`;
          } else if (verdict === "confirmed-out") {
            mergedDrip = confirmOutOfAreaZipDrip({
              ...mergedDrip,
              detectedState: existingDrip.detectedState,
            });
            const detectedName =
              US_STATE_NAMES[mergedDrip.detectedState] || mergedDrip.detectedState;
            reply = `Thanks for confirming. I'm licensed in ${stateListLabel(licensedStates)}, so I can't send ${detectedName} listings directly — but I'll connect you with a trusted agent in ${detectedName} who can. They'll reach out shortly.`;
            if (activeTenantId) {
              await ensureLicensedStateTask(supabase, {
                tenantId: activeTenantId,
                lead,
                detectedState: mergedDrip.detectedState,
                licensedStates,
                stage: "referral-needed",
              });
            }
          }
        } else {
          const guard = evaluateLicensedStateGuard({
            licensedStates,
            zipDrip: mergedDrip,
            locationText: resolvedLocation,
          });
          mergedDrip = applyLicensedGuardToZipDrip(mergedDrip, guard);
          if (guard.status === "out-of-area" && !mergedDrip.referralNeeded) {
            mergedDrip = {
              ...mergedDrip,
              confirmationSentAt: new Date().toISOString(),
            };
            reply = buildLocationConfirmationMessage({
              detectedState: guard.outStates[0],
              licensedStates,
            });
            if (activeTenantId) {
              await ensureLicensedStateTask(supabase, {
                tenantId: activeTenantId,
                lead,
                detectedState: guard.outStates[0],
                licensedStates,
                stage: "confirmation-sent",
              });
            }
          }
        }
      }
      (qualificationData as any).zip_drip = mergedDrip;
      // Keep stored history truthful when the guardrail replaced the reply.
      const lastHist = updatedHistory[updatedHistory.length - 1];
      if (lastHist && lastHist.role === "assistant") lastHist.content = reply;
      const areaLabel = (
        mergedDrip.zipCodes.length > 0
          ? mergedDrip.zipCodes
          : mergedDrip.cityStateQueries.length > 0
            ? mergedDrip.cityStateQueries
            : mergedDrip.towns
      )
        .slice(0, 3)
        .join(", ");
      (qualificationData as any).next_step = {
        label: existingDrip.confirmed
          ? `Active Zip Property Drip (${areaLabel})`
          : `Ready for Zip Listing Drip (${areaLabel})`,
        channel: "SMS",
        scheduled_at: existingDrip.next_send_at || null,
        status: "scheduled",
      };
    }

    const leadUpdate: Record<string, any> = {
      ...(resolvedRole ? { lead_role: resolvedRole } : {}),
      ...(resolvedLocation ? { location: resolvedLocation } : {}),
      ...(smsProfile.maxPrice
        ? { estimated_value: smsProfile.maxPrice }
        : {}),
      tag: resolvedRole || (routingLane === "NURTURE_DRIP" ? "Auto-Nurture" : lead.tag),
      qualification_score: score.seriousness,
      intent_score: score.seriousness,
      status: nextStatus,
      qualification_data: qualificationData,
      conversation_history: updatedHistory,
      notes: mergeSummaryIntoNotes(lead.notes, summary),
      last_contacted_at: new Date().toISOString(),
      last_activity_label: resolvedRole
        ? `Inbound SMS (${resolvedRole}${resolvedLocation ? ` • ${resolvedLocation}` : ""})`
        : "Inbound SMS Reply",
      last_activity_at: new Date().toISOString(),
    };

    const lenderToAssign =
      deliveredLenderThisTurn && partnerLender && !lead.assigned_lender_id
        ? partnerLender
        : null;
    if (lenderToAssign) {
      leadUpdate.assigned_lender_id = lenderToAssign.id;
      leadUpdate.lender_routing_status = `Sent Lender -> ${lenderToAssign.full_name}`;
    }

    let { error: updateError } = await supabase.from("leads").update(leadUpdate).eq("id", leadId);
    if (updateError && lenderToAssign) {
      delete leadUpdate.assigned_lender_id;
      delete leadUpdate.lender_routing_status;
      const retry = await supabase.from("leads").update(leadUpdate).eq("id", leadId);
      updateError = retry.error;
    }
    if (updateError) throw updateError;

    // Rotate lender queue by incrementing referrals_count once when delivered
    if (deliveredLenderThisTurn && partnerLender) {
      await supabase
        .from("partner_lenders")
        .update({ referrals_count: Number(partnerLender.referrals_count || 0) + 1 })
        .eq("id", partnerLender.id);
    }

    // If NO preferred lender is configured in Settings, alert the agent in OperReach (Task + SMS/Email)
    if (missingLenderThisTurn && activeTenantId) {
      const leadDisplay = clean(lead.full_name || lead.name) || "Lead";
      const leadPhone = formatE164(lead.phone) || lead.phone || "No phone";
      const agentEmail = lead.assigned_agent_email || tenant?.agent_alert_email || ownerProfile?.email || "";
      const agentPhone = formatE164(tenant?.agent_alert_phone || tenant?.agent_transfer_phone) || "";
      const twilioFrom = formatE164(tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER) || "";

      const { data: existingSetupTask } = await supabase
        .from("tasks")
        .select("id")
        .eq("tenant_id", activeTenantId)
        .eq("lead_id", leadId)
        .eq("task_type", "Lender Setup")
        .eq("completed", false)
        .maybeSingle();

      if (!existingSetupTask) {
        await supabase.from("tasks").insert([
          {
            tenant_id: activeTenantId,
            lead_id: leadId,
            title: `Add Preferred Lender in Settings & text lender info to ${leadDisplay} (${leadPhone})`,
            task_type: "Lender Setup",
            priority: "High",
            due_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
            assigned_to_email: agentEmail || null,
            created_by_email: "ai-concierge@operreach.com",
            completed: false,
          },
        ]);
      }

      if (agentPhone && twilioFrom) {
        await sendTwilioSms({
          to: agentPhone,
          from: twilioFrom,
          body: `[OperReach] ${leadDisplay} (${leadPhone}) asked for a lender, but you have no preferred lender added in Settings. Add one under Settings -> Partner Lenders, or text them your preferred lender directly.`,
        });
      }

      if (false && agentEmail) /* Handled via in-app task & SMS alert */ {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || `${brokerageName} <concierge@operreach.com>`,
            to: [agentEmail],
            subject: `Action Needed: Add a Preferred Lender for ${leadDisplay}`,
            html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;">
              <h2 style="margin:0 0 12px;color:#ea580c;">Preferred Lender Needed</h2>
              <p><strong>${leadDisplay}</strong> (${leadPhone}) just asked for a lender introduction, but no active preferred lenders are configured in your OperReach Settings.</p>
              <p>Please add your preferred lender(s) in <strong>Settings &rarr; Partner Lenders</strong> so OperReach can rotate and text them automatically, or text ${leadDisplay} your preferred lender directly.</p>
            </div>`,
          }),
        }).catch(() => null);
      }
    }

    let escalatedTask: any = null;
    const needsHumanTask =
      ["OPERDEAL_OFFER", "HUMAN_CALL_NOW", "LENDER_WARM_TRANSFER"].includes(routingLane) &&
      activeTenantId &&
      nextStatus !== "Closed Deals";

    if (needsHumanTask) {
      const taskType =
        routingLane === "OPERDEAL_OFFER"
          ? "OperDeal Handoff"
          : routingLane === "LENDER_WARM_TRANSFER"
            ? "Lender Intro"
            : slots.meetingFormat === "In-Person"
              ? "Showing"
              : "Follow-Up";

      const { data: existingTasks } = await supabase
        .from("tasks")
        .select("id, title, task_type")
        .eq("tenant_id", activeTenantId)
        .eq("lead_id", leadId)
        .eq("task_type", taskType)
        .eq("completed", false)
        .limit(1);

      if (!existingTasks?.length) {
        const leadDisplay = clean(lead.full_name || lead.name) || "Lead";
        const title =
          routingLane === "OPERDEAL_OFFER"
            ? `OperDeal Offer Package: ${leadDisplay}${slots.location ? ` - ${slots.location}` : ""}`
            : routingLane === "LENDER_WARM_TRANSFER"
              ? `Preferred Lender Sent: ${leadDisplay}${partnerLender ? ` -> ${partnerLender.full_name}` : ""}`
              : slots.wantsHuman
                ? `Human Handoff Requested: ${leadDisplay}`
                : `${slots.meetingFormat || "Follow-Up"} Requested: ${leadDisplay}${slots.meetingTime ? ` - ${slots.meetingTime}` : ""}`;

        const hoursAhead = routingLane === "OPERDEAL_OFFER" ? 24 : 4;
        const { data: created, error: taskError } = await supabase
          .from("tasks")
          .insert([
            {
              tenant_id: activeTenantId,
              lead_id: leadId,
              title,
              task_type: taskType,
              priority: score.hot || routingLane !== "LENDER_WARM_TRANSFER" ? "High" : "Medium",
              due_date: new Date(Date.now() + hoursAhead * 60 * 60 * 1000).toISOString(),
              assigned_to_email: lead.assigned_agent_email || ownerProfile?.email || null,
              created_by_email: "ai-concierge@operreach.com",
              is_clearclose_handoff: routingLane === "OPERDEAL_OFFER",
              completed: false,
            },
          ])
          .select("id, title, task_type, is_clearclose_handoff")
          .single();
        if (!taskError) escalatedTask = created;
      } else {
        escalatedTask = existingTasks[0];
      }
    }

    return NextResponse.json({
      reply,
      brokerageName,
      routingLane,
      routingReason,
      classification: slots.intent,
      qualification_score: score.seriousness,
      intent_score: score.seriousness,
      confidence_score: score.confidence,
      urgency_score: score.urgency,
      qualification_tier: score.tier,
      is_hot: score.hot,
      score_breakdown: score.breakdown,
      score_reasons: score.reasons,
      score_unknowns: score.unknowns,
      nextStep: plan.key,
      status: nextStatus,
      qualificationData,
      conversation_history: updatedHistory,
      lenderRouted: routingLane === "LENDER_WARM_TRANSFER",
      autoConvertMode:
        routingLane === "OPERDEAL_OFFER" || routingLane === "HUMAN_CALL_NOW"
          ? "ESCALATED_TO_HUMAN"
          : "AI_HANDLING",
      escalatedTask,
    });
  } catch (err: unknown) {
    console.error("Natural qualification concierge error", err);
    return NextResponse.json({ error: "AI Concierge error" }, { status: 500 });
  }
}