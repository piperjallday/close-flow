import { cleanHumanAreaName } from "@/lib/cleanArea";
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

export function buildLeadVariables(ctx: DripRenderContext): Record<string, string> {
  const { lead, tenant, partnerLenderName } = ctx;
  const siteUrl = (ctx.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || "https://operreach.com").replace(/\/$/, "");
  const qd = lead?.qualification_data || {};

  const rawName = String(lead?.full_name || lead?.name || "").trim();
  const rawFirst = rawName.split(/\s+/)[0] || "";
  const isPlaceholderName =
    !rawFirst ||
    /^(there|imported|unnamed|lead|prospect|inbound|sms|caller|unknown)$/i.test(rawFirst);
  const firstName = isPlaceholderName ? "" : rawFirst;

  const agentName = String(
    tenant?.agent_name || tenant?.brokerage || tenant?.name || "your agent"
  ).trim();
  const rawArea = String(
    qd.location || lead?.location || qd.saved_search?.city || ""
  ).trim();
  const area = cleanHumanAreaName(rawArea, "Northeast Florida");
  const propertyAddress = String(
    qd.property_address || lead?.location || qd.location || "your home"
  ).trim();
  const listingAddress = String(
    qd.listing_address || qd.property_address || lead?.location || "that home"
  ).trim();

  const roleLower = String(lead?.lead_role || qd.asset_type || "").toLowerCase();
  const isSeller = roleLower.includes("sell") || /valuation|home\s*value/i.test(String(lead?.source || ""));
  const defaultCaptureLink = tenant?.id
    ? isSeller
      ? `${siteUrl}/valuation/${tenant.id}`
      : `${siteUrl}/guide/${tenant.id}`
    : `${siteUrl}`;

  const captureLink = String(
    qd.capture_url || tenant?.capture_url || defaultCaptureLink
  ).trim();
  const bookingLink = String(
    tenant?.booking_url || tenant?.mainline_config?.booking_url || captureLink
  ).trim();
  const lenderName = String(
    partnerLenderName || tenant?.mainline_config?.preferred_lender_name || "a local lender"
  ).trim();
  const leadSource = String(lead?.source || lead?.added_via || "reaching out").trim();
  const sourceDetail = String(
    qd.cta_keyword || qd.source_detail || qd.listing_address || ""
  ).trim();

  return {
    first_name: firstName,
    agent_name: agentName || "your agent",
    workspace_name: String(tenant?.brokerage || tenant?.name || agentName || "our team").trim(),
    area: area || "your area",
    property_address: propertyAddress || "your home",
    listing_address: listingAddress || "that home",
    capture_link: captureLink,
    booking_link: bookingLink,
    booking_url: bookingLink,
    lender_name: lenderName || "a local lender",
    lead_source: leadSource,
    source_detail: sourceDetail,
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
      `Hi {{first_name}}, thanks for commenting ${kw}. Here are the first steps I promised: {{capture_link}} Quick question so I time this right: are you hoping to make a move in the next few months, or still in the planning stage?`;
  } else if (/valuation|home\s*value|seller\s*estimate/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, thanks for requesting a value for {{property_address}}. Online estimates miss a lot — condition and updates can move the number. Want me to put together a realistic range based on what's actually selling near you?";
  } else if (/inbound\s*call|ai\s*inbound/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, good talking with Alex on our line earlier. As promised, here are the details & next steps: {{capture_link}} Anything else you want me to check before we talk next?";
  } else if (/qr|open\s*house/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, thanks for stopping by {{listing_address}}! What did you think — could you see yourself there, or was something missing?";
  } else if (/listing|property\s*capture|tour/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, thanks for looking at {{listing_address}}. Want the full details — or better, a private tour? I can also send similar homes in {{area}} if this one isn't quite it.";
  } else if (/referral|sphere/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, {{source_detail}} mentioned you might be thinking about a move in {{area}}. Happy to answer questions whenever you're ready — no pressure at all. What's your rough timeline looking like?";
  } else if (/website|widget|chat/.test(srcHaystack)) {
    rawTpl =
      "Hi {{first_name}}, thanks for reaching out through our site. Are you looking to buy, sell, or just exploring your options in {{area}} for now?";
  }

  if (!rawTpl) return null;
  const rendered = renderSafeDripTemplate({ rawBody: rawTpl, ctx });
  return rendered.ok ? rendered.body : null;
}