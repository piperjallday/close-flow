import { cleanHumanAreaName } from "@/lib/cleanArea";
import { licensedStatesFromTenant } from "@/lib/licensedStateGuard";

export interface DripRenderContext {
  lead: any;
  tenant: any;
  partnerLenderName?: string | null;
  siteUrl?: string;
}

export interface RenderedDripResult {
  ok: boolean;
  blockedReason?: string;
  subject: string;
  body: string;
}

/**
 * One automated voice everywhere: the assistant (Alex) speaking for the
 * agent's team. Agent first-person is reserved for messages a human sends.
 */
export function assistantPersona(tenant: any): {
  assistantName: string;
  agentName: string;
  workspaceName: string;
  teamPhrase: string;
  teamPhraseShort: string;
} {
  const assistantName = String(tenant?.ai_assistant_name || "Alex").trim() || "Alex";
  const agentName = String(
    tenant?.agent_name || tenant?.brokerage || tenant?.name || "your agent"
  ).trim();
  const workspaceName = String(
    tenant?.brokerage || tenant?.name || agentName || "our team"
  ).trim();
  const teamPhrase =
    agentName && workspaceName && agentName !== workspaceName
      ? `${agentName}'s team at ${workspaceName}`
      : workspaceName || agentName || "our team";
  const teamPhraseShort = agentName ? `${agentName}'s team` : workspaceName;
  return { assistantName, agentName, workspaceName, teamPhrase, teamPhraseShort };
}

/** Append opt-out wording to an automated marketing SMS, exactly once. */
export function appendSmsOptOut(body: string): string {
  const text = String(body || "").trim();
  if (!text) return text;
  if (/reply\s+stop/i.test(text)) return text;
  return `${text} (Reply STOP to opt out)`;
}

/**
 * Pipeline priority rule: the ZIP listing drip wins.
 *
 * A lead is "actively receiving" the listing drip when zip_drip is enabled,
 * not paused by the licensed-state guardrail, has known criteria
 * (ZIPs / city-state / towns), and is either confirmed or was sent matches
 * in the last 21 days. While that is true, generic Pipeline 3/4
 * qualification SMS (price range / ZIP / neighborhood / timeline asks) are
 * suppressed and deferred — never sent on top of curated listing texts, and
 * never asking for criteria the listing drip already has. Listing-specific
 * touches (match sends, property-click follow-up, saved-search alerts,
 * post-gallery check-in) are not generic and still go out, subject to the
 * existing caps, reply-pause, and booking/opt-out stops.
 */
export function isZipDripActivelySending(lead: any, nowMs: number = Date.now()): boolean {
  const zd = lead?.qualification_data?.zip_drip;
  if (!zd || zd.enabled !== true) return false;
  if (zd.sendsPaused || zd.outOfServiceArea || zd.needsLocationConfirmation) return false;
  const hasCriteria =
    (Array.isArray(zd.zipCodes) && zd.zipCodes.length > 0) ||
    (Array.isArray(zd.cityStateQueries) && zd.cityStateQueries.length > 0) ||
    (Array.isArray(zd.towns) && zd.towns.length > 0);
  if (!hasCriteria) return false;
  if (zd.confirmed === true) return true;
  const lastSentMs = zd.lastSentAt ? new Date(zd.lastSentAt).getTime() : NaN;
  return !Number.isNaN(lastSentMs) && nowMs - lastSentMs <= 21 * 24 * 60 * 60 * 1000;
}

export function shouldSuppressGenericDripSms(lead: any, nowMs: number = Date.now()): boolean {
  return isZipDripActivelySending(lead, nowMs);
}

export function buildLeadVariables(ctx: DripRenderContext): Record<string, string> {
  const { lead, tenant, partnerLenderName } = ctx;
  const siteUrl = (ctx.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || "https://operreach.com").replace(/\/$/, "");
  const qd = lead?.qualification_data || {};
  const persona = assistantPersona(tenant);

  const rawName = String(lead?.full_name || lead?.name || "").trim();
  const rawFirst = rawName.split(/\s+/)[0] || "";
  const isPlaceholderName =
    !rawFirst ||
    /^(there|imported|unnamed|lead|prospect|inbound|sms|caller|unknown)$/i.test(rawFirst);
  const firstName = isPlaceholderName ? "" : rawFirst;

  const roleLower = String(lead?.lead_role || qd.asset_type || "").toLowerCase();
  const isSeller = roleLower.includes("sell") || /valuation|home\s*value/i.test(String(lead?.source || ""));

  // The lead's real area, else a neutral fallback that reads naturally in
  // every template ("homes in your area"). Never a hardcoded region.
  const zipDrip = qd.zip_drip || {};
  const rawArea = String(
    qd.location ||
      lead?.location ||
      qd.saved_search?.city ||
      (Array.isArray(zipDrip.towns) ? zipDrip.towns[0] : "") ||
      (Array.isArray(zipDrip.cityStateQueries) ? zipDrip.cityStateQueries[0] : "") ||
      ""
  ).trim();
  const area = cleanHumanAreaName(rawArea, "your area") || "your area";

  // A buyer's target area is not their home address; only sellers fall back
  // to lead.location for the property being valued/sold.
  const propertyAddress = String(
    qd.property_address || (isSeller ? lead?.location || qd.location : "") || "your home"
  ).trim();
  const listingAddress = String(
    qd.listing_address || qd.property_address || "that home"
  ).trim();

  const defaultCaptureLink = tenant?.id
    ? isSeller
      ? `${siteUrl}/valuation/${tenant.id}`
      : `${siteUrl}/guide/${tenant.id}`
    : `${siteUrl}`;

  const captureLink = String(
    qd.capture_url || tenant?.capture_url || defaultCaptureLink
  ).trim();
  // No silent fallback to the capture link: a "book a call" CTA must point at
  // a real calendar or be dropped by the renderer (see below).
  const bookingLink = String(
    tenant?.booking_url || tenant?.mainline_config?.booking_url || ""
  ).trim();
  const lenderName = String(
    partnerLenderName || tenant?.mainline_config?.preferred_lender_name || "a local lender"
  ).trim();
  const leadSource = String(lead?.source || lead?.added_via || "reaching out").trim();
  const sourceDetail = String(
    qd.referrer_name || qd.referred_by || qd.referral_source || qd.source_detail || ""
  ).trim();

  // Florida-specific copy only for Florida-licensed workspaces.
  const isFloridaWorkspace = licensedStatesFromTenant(tenant).includes("FL");

  return {
    first_name: firstName,
    agent_name: persona.agentName || "your agent",
    assistant_name: persona.assistantName,
    workspace_name: persona.workspaceName,
    team_phrase: persona.teamPhrase,
    team_phrase_short: persona.teamPhraseShort,
    area,
    property_address: propertyAddress || "your home",
    listing_address: listingAddress || "that home",
    capture_link: captureLink,
    booking_link: bookingLink,
    booking_url: bookingLink,
    lender_name: lenderName || "a local lender",
    lead_source: leadSource,
    source_detail: sourceDetail,
    insurance_roof_note: isFloridaWorkspace
      ? "roof age (Florida insurers price it heavily)"
      : "roof age and insurability",
    community_fees_label: isFloridaWorkspace ? "CDD/HOA fees" : "HOA/community fees",
    homestead_note: isFloridaWorkspace
      ? "file for your Florida Homestead Exemption if this is your primary residence"
      : "check any homestead or property-tax exemption your state offers",
  };
}

export function renderSafeDripTemplate(params: {
  rawBody: string;
  rawSubject?: string;
  ctx: DripRenderContext;
  requireBookingLink?: boolean;
}): RenderedDripResult {
  const vars = buildLeadVariables(params.ctx);

  if (params.requireBookingLink && !vars.booking_link) {
    return {
      ok: false,
      blockedReason: "Missing calendar booking link in Settings (booking_url).",
      subject: "",
      body: "",
    };
  }
  if (/\{\{\s*capture_link\s*\}\}/i.test(params.rawBody) && !vars.capture_link) {
    return {
      ok: false,
      blockedReason: "Missing lead capture link (capture_link).",
      subject: "",
      body: "",
    };
  }

  const replaceTokens = (input: string): string => {
    let out = String(input || "");

    // No booking calendar configured: drop the booking sentence entirely
    // instead of sending a capture link dressed up as a calendar.
    if (!vars.booking_link) {
      out = out
        .split("\n")
        .map((line) =>
          line.replace(/[^.!?\n]*\{\{\s*booking_(?:link|url)\s*\}\}[^.!?\n]*[.!?]?/gi, "")
        )
        .join("\n");
    }

    // Natural greeting fallback when {{first_name}} is empty
    if (!vars.first_name) {
      out = out
        .replace(/\b(Hi|Hey|Hello)\s+\{\{\s*first_name\s*\}\},?/gi, "$1 there,")
        .replace(/^\s*\{\{\s*first_name\s*\}\},\s*/gim, "Hi there — ");
    }

    // Natural fallback if {{source_detail}} is empty
    if (!vars.source_detail) {
      out = out
        .replace(/thanks for commenting\s+\{\{\s*source_detail\s*\}\}\./gi, "thanks for reaching out.")
        .replace(/\{\{\s*source_detail\s*\}\}\s+mentioned/gi, "Someone mentioned");
    }

    out = out.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, key: string) => {
      const k = key.toLowerCase();
      return vars[k] !== undefined && vars[k] !== "" ? vars[k] : "";
    });

    // Clean up double spaces or stray punctuation
    return out
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+([,.;!?])/g, "$1")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  };

  const renderedBody = replaceTokens(params.rawBody);
  const renderedSubject = replaceTokens(params.rawSubject || "Quick real estate follow-up");

  // Hard safety gate: block if any raw {{variable}} survived
  if (/\{\{[^}]*\}\}/.test(renderedBody) || /\{\{[^}]*\}\}/.test(renderedSubject)) {
    return {
      ok: false,
      blockedReason: "Blocked unreplaced {{variable}} token in template.",
      subject: renderedSubject,
      body: renderedBody,
    };
  }

  return {
    ok: true,
    subject: renderedSubject,
    body: renderedBody,
  };
}
export function appendEmailUnsubscribeFooter(params: {
  textBody: string;
  tenant: any;
  leadId?: string;
  siteUrl?: string;
}): string {
  const site = (params.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || "https://operreach.com").replace(/\/$/, "");
  const office = String(params.tenant?.brokerage || params.tenant?.name || "Real Estate Office").trim();
  const unsubNote = params.leadId
    ? `To stop receiving email updates, reply UNSUBSCRIBE anytime or visit ${site}/unsubscribe?lead=${encodeURIComponent(params.leadId)}`
    : `To stop receiving email updates, reply UNSUBSCRIBE anytime.`;

  if (/unsubscribe/i.test(params.textBody)) return params.textBody;
  return `${params.textBody.trim()}\n\n---\n${office}\n${unsubNote}`;
}

export async function canSendMarketingSmsUnderCap(params: {
  supabase: any;
  leadId: string;
  nowMs?: number;
}): Promise<{ allowed: boolean; reason?: string }> {
  const { supabase, leadId, nowMs = Date.now() } = params;
  if (!leadId) return { allowed: true };

  const sevenDaysAgoIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
  const twentyHoursAgoMs = nowMs - 20 * 60 * 60 * 1000;

  const { data: recentOutbound } = await supabase
    .from("lead_messages")
    .select("body, created_at")
    .eq("lead_id", leadId)
    .eq("direction", "OUTBOUND")
    .gte("created_at", sevenDaysAgoIso)
    .order("created_at", { ascending: false })
    .limit(20);

  // Exclude Connected Gmail log rows so email sends never consume the SMS cap
  const smsOnly = (recentOutbound || []).filter(
    (m: any) => !/\[Connected Gmail Sent/i.test(String(m.body || ""))
  );

  const sentToday = smsOnly.some(
    (m: any) => new Date(m.created_at).getTime() >= twentyHoursAgoMs
  );
  if (sentToday) {
    return { allowed: false, reason: "daily_1_sms_cap_reached" };
  }

  if (smsOnly.length >= 3) {
    return { allowed: false, reason: "weekly_3_sms_cap_reached" };
  }

  return { allowed: true };
}


export function buildSourceBasedEntrySms(ctx: DripRenderContext): string | null {
  const { lead } = ctx;
  const qd = lead?.qualification_data || {};
  const srcHaystack = `${lead?.source || ""} ${lead?.added_via || ""} ${lead?.tag || ""} ${qd.source || ""}`.toLowerCase();
  const kw = String(qd.cta_keyword || qd.keyword || "").trim().toUpperCase();

  let rawTpl = "";
  if (kw && /^(HOME|VALUE|READY|PLAN|MOVE|NEXT|CREDIT|TOUR|OPEN|DEAL|LIST|GUIDE|INFO)$/.test(kw)) {
    rawTpl =
      `Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase_short}} — thanks for commenting ${kw}. First steps: {{capture_link}} Are you hoping to move in the next few months, or still planning?`;
  } else if (/valuation|home\s*value|seller\s*estimate/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase_short}}. Thanks for requesting a value for {{property_address}} — online estimates miss condition and updates. Want a realistic range based on nearby sales?";
  } else if (/inbound\s*call|ai\s*inbound/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase_short}} — good talking earlier. Details & next steps: {{capture_link}} Anything else you want me to check?";
  } else if (/qr|open\s*house/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase_short}} — thanks for stopping by {{listing_address}}. Could you see yourself there, or was something missing?";
  } else if (/listing|property\s*capture|tour/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase_short}}. Thanks for looking at {{listing_address}} — want the full details, or a private tour?";
  } else if (/referral|sphere/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase_short}}. {{source_detail}} mentioned you might be thinking about a move in {{area}} — no pressure at all. What's your rough timeline?";
  } else if (/website|widget|chat/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase_short}}. Thanks for reaching out — buying, selling, or just exploring in {{area}} for now?";
  }

  if (!rawTpl) return null;
  const rendered = renderSafeDripTemplate({ rawBody: rawTpl, ctx });
  return rendered.ok ? appendSmsOptOut(rendered.body) : null;
}
