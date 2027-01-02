import { appendSmsOptOut } from "@/lib/dripRenderer";

/**
 * Conversation-first, behavior-aware SMS copy + pure send decisions.
 *
 * Signals that actually exist in this codebase:
 * - match page opens      (zip_drip.openCount / lastOpenedAt, via /api/drip/track page_open)
 * - property clicks       (zip_drip.viewedAddresses, via /api/drip/track property_interest)
 * - gallery opens         (qualification_data.photos_link_opened / photos_open_count,
 *                          via /api/listings/track-view and /api/drip/track)
 * There is no valuation-report-open or booking-link-click tracking, so no
 * follow-up is built on those signals.
 */

export interface PersonaLike {
  assistantName: string;
  teamPhraseShort: string;
}

/** Initial / confirmed property-match text. Unconfirmed keeps the area
 *  confirmation purpose AND asks one easy priority question. */
export function buildMatchSendSms(params: {
  firstName: string;
  persona: PersonaLike;
  countNote: string;
  areaDisplay: string;
  matchPageUrl: string;
  confirmed: boolean;
  zipQuestion?: string;
}): string {
  const { firstName, persona, countNote, areaDisplay, matchPageUrl, confirmed } = params;
  const intro = `Hi ${firstName}, it's ${persona.assistantName} with ${persona.teamPhraseShort}. ${countNote} with photos & prices in ${areaDisplay}: ${matchPageUrl}`;
  if (confirmed) {
    return appendSmsOptOut(
      `${intro} If one catches your eye, text me the address and I'll help you take a closer look.`
    );
  }
  const confirm = params.zipQuestion || "Do those cover everywhere you want, or add/remove any?";
  return appendSmsOptOut(
    `${intro} ${confirm} And what matters most — keeping the price down, the right location, or the most space?`
  );
}

/** One-time reminder when a match list was sent but never opened. Offers a
 *  useful way to refine instead of just repeating the link. */
export function buildUnopenedMatchReminderSms(params: {
  firstName: string;
  persona: PersonaLike;
  areaLabel: string;
  matchPageUrl: string;
}): string {
  return appendSmsOptOut(
    `Hi ${params.firstName}, it's ${params.persona.assistantName} with ${params.persona.teamPhraseShort} — did the ${params.areaLabel} homes come through okay? ${params.matchPageUrl} Want me to narrow them by price, location, or bedrooms?`
  );
}

/** Property-click follow-up. Favorite question for a first click; priority
 *  question once they've looked at several. No negotiation promises. */
export function buildPropertyClickSms(params: {
  firstName: string;
  persona: PersonaLike;
  shortStreet: string;
  viewedCount: number;
}): string {
  const { firstName, persona, shortStreet, viewedCount } = params;
  if (viewedCount >= 3) {
    return appendSmsOptOut(
      `Hi ${firstName}, it's ${persona.assistantName} with ${persona.teamPhraseShort}. You've looked at a few homes now — what matters most: price, location, or space? I'll focus the next list on that.`
    );
  }
  return appendSmsOptOut(
    `Hi ${firstName}, it's ${persona.assistantName} with ${persona.teamPhraseShort}. Was ${shortStreet} one of your favorites? I can pull its condition details and any disclosures on file if you'd like a closer look.`
  );
}

/** Post-gallery check-in: ask what worked / didn't, not "did you see it". */
export function buildGalleryCheckInSms(params: {
  firstName: string;
  persona: PersonaLike;
  propName: string;
}): string {
  return appendSmsOptOut(
    `Hi ${params.firstName}, it's ${params.persona.assistantName} with ${params.persona.teamPhraseShort}. What did you think of ${params.propName} — anything you liked, or something that didn't quite work? I can line up a better fit.`
  );
}

export interface BehaviorDecisionInput {
  lead: any;
  nowMs?: number;
  /** Lead sent a real inbound reply after the triggering send / recently. */
  hasRecentInboundReply?: boolean;
  /** Marketing cap check result; undefined = not checked yet. */
  capAllowed?: boolean;
}

export type BehaviorDecision =
  | { action: "send"; reason: string }
  | { action: "suppress"; reason: string };

function replyPauseActive(lead: any, nowMs: number): boolean {
  const qd = lead?.qualification_data || {};
  if (qd.ai_paused || qd.automation_paused) return true;
  const until = qd.reply_pause_until || qd.drip_paused_until;
  if (until && new Date(until).getTime() > nowMs) return true;
  return false;
}

/**
 * Shared gate for every behavior-triggered text: opt-out and reply-pause
 * first, then the marketing cap. Callers add their own once-only/throttle
 * state (lastClickFollowupAt, confirmationReminderSentAt, ...).
 */
export function evaluateBehaviorFollowUp(input: BehaviorDecisionInput): BehaviorDecision {
  const { lead, nowMs = Date.now(), hasRecentInboundReply, capAllowed } = input;
  if (!lead) return { action: "suppress", reason: "no_lead" };
  if (lead.sms_opted_out || lead.opted_out || lead.status === "Archived / DNC") {
    return { action: "suppress", reason: "opted_out" };
  }
  // Do not continue prospecting drips after an appointment is booked or the
  // lead has moved into an active/closed transaction stage. A human can resume
  // outreach deliberately if the appointment is later cancelled.
  const status = String(lead.status || "").trim().toLowerCase();
  const qdForStatus = lead.qualification_data || {};
  const appointmentStatus = String(
    qdForStatus.appointment_status || qdForStatus.appointment?.status || ""
  ).trim().toLowerCase();
  const nextStepLabel = String(qdForStatus.next_step?.label || "").toLowerCase();
  const appointmentBooked = Boolean(
    qdForStatus.appointment_booked_at ||
    qdForStatus.booked_appointment_at ||
    qdForStatus.appointment?.booked_at ||
    ["booked", "confirmed", "scheduled"].includes(appointmentStatus) ||
    (status === "property tours" && /appointment|tour/.test(nextStepLabel))
  );
  const transactionActiveOrClosed = [
    "under contract", "closed deals", "sold", "closed", "booked_completed",
  ].includes(status);
  if (appointmentBooked || transactionActiveOrClosed) {
    return { action: "suppress", reason: "appointment_or_transaction_active" };
  }
  if (replyPauseActive(lead, nowMs) || hasRecentInboundReply) {
    return { action: "suppress", reason: "reply_pause" };
  }
  const zd = lead.qualification_data?.zip_drip || {};
  if (zd.sendsPaused || zd.outOfServiceArea || zd.needsLocationConfirmation) {
    return { action: "suppress", reason: "licensed_state_pause" };
  }
  if (capAllowed === false) return { action: "suppress", reason: "marketing_cap" };
  return { action: "send", reason: "ok" };
}


/** Ignore rapid repeat page requests (including link-preview/security scans). */
export function shouldCountDistinctPageOpen(lastPageOpenAt: unknown, nowMs: number = Date.now()): boolean {
  if (!lastPageOpenAt) return true;
  const lastMs = new Date(String(lastPageOpenAt)).getTime();
  return !Number.isFinite(lastMs) || nowMs - lastMs >= 30 * 60 * 1000;
}

/** Repeated interest = several distinct properties viewed or repeated opens. */
export function hasRepeatedInterest(lead: any): boolean {
  const qd = lead?.qualification_data || {};
  const zd = qd.zip_drip || {};
  const viewed = Array.isArray(zd.viewedAddresses) ? zd.viewedAddresses.length : 0;
  const opens = Math.max(Number(zd.openCount || 0), Number(qd.photos_open_count || 0));
  return viewed >= 3 || opens >= 3;
}

/**
 * Human follow-up task for repeated interest. One open task per lead
 * (deduped), same tasks-table pattern as the licensed-state alert.
 * Best-effort: never throws into the calling route.
 */
export async function ensureRepeatedInterestTask(
  supabase: any,
  params: { tenantId: string; lead: any; detail: string }
): Promise<boolean> {
  try {
    if (!params.tenantId || !params.lead?.id) return false;
    const { data: existing } = await supabase
      .from("tasks")
      .select("id")
      .eq("tenant_id", params.tenantId)
      .eq("lead_id", params.lead.id)
      .eq("task_type", "Hot Lead Follow-Up")
      .eq("completed", false)
      .maybeSingle();
    if (existing) return false;
    const leadDisplay = String(params.lead.full_name || "Lead").trim() || "Lead";
    await supabase.from("tasks").insert([
      {
        tenant_id: params.tenantId,
        lead_id: params.lead.id,
        title: `${leadDisplay} keeps viewing homes (${params.detail}) — personal follow-up while interest is warm`,
        task_type: "Hot Lead Follow-Up",
        priority: "High",
        due_date: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        assigned_to_email: params.lead.assigned_agent_email || null,
        created_by_email: "ai-concierge@operreach.com",
        completed: false,
      },
    ]);
    return true;
  } catch {
    return false;
  }
}
