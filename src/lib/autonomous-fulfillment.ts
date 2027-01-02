import { recordActivityLog } from "@/lib/activityLogger";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export type FulfillmentIntent =
  | "VALUATION"
  | "SOLD_COMPS"
  | "ACTIVE_LISTINGS"
  | "APPOINTMENT_SET"
  | "HUMAN_REQUESTED"
  | "OPT_OUT"
  | "GENERAL";

export interface ExtractedCriteria {
  zipCode?: string;
  city?: string;
  address?: string;
  minBeds?: number;
  maxPrice?: number;
  listingType?: "sold" | "active";
}

export interface FulfillmentResult {
  intent: FulfillmentIntent;
  handledAutonomously: boolean;
  reply?: string;
  criteria: ExtractedCriteria;
  shouldEscalateAgent: boolean;
  escalationReason?: "APPOINTMENT_SET" | "HUMAN_REQUESTED";
  appointmentDetail?: string;
}

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
  "https://operreach.com";

export async function archiveLeadToDnc(params: {
  supabase: SupabaseClient;
  leadId?: string | null;
  phone?: string | null;
  tenantId?: string | null;
  channel: string;
  reason: string;
  tag?: string;
}) {
  const {
    supabase,
    leadId,
    phone,
    tenantId,
    channel,
    reason,
    tag = "Do Not Call",
  } = params;

  let targetLeads: any[] = [];
  if (leadId) {
    const { data } = await supabase
      .from("leads")
      .select("id, tenant_id, full_name, phone, notes, qualification_data")
      .eq("id", leadId);
    targetLeads = data || [];
  } else if (phone) {
    const e164 = formatE164(phone) || phone;
    const digits10 = e164.replace(/\D/g, "").slice(-10);
    let q = supabase
      .from("leads")
      .select("id, tenant_id, full_name, phone, notes, qualification_data")
      .or(`phone.eq.${e164},phone.ilike.%${digits10}`);
    if (tenantId) q = q.eq("tenant_id", tenantId);
    const { data } = await q;
    targetLeads = data || [];
  }

  if (targetLeads.length === 0) return;

  const nowIso = new Date().toISOString();
  const stamp = new Date().toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const noteLine = `[${stamp} • ARCHIVED / DNC (${channel})] ${reason}`;

  await Promise.all(
    targetLeads.map(async (lead) => {
      await supabase
        .from("workflow_enrollments")
        .update({ status: "stopped", updated_at: nowIso })
        .eq("lead_id", lead.id)
        .eq("status", "active");

      const nextQual = {
        ...(lead.qualification_data || {}),
        dnc: true,
        dnc_reason: reason,
        dnc_channel: channel,
        dnc_at: nowIso,
        ai_paused: true,
        routing_lane: "ARCHIVED_DNC",
        revival_queue: {
          sms_status: "stopped",
          email_status: "stopped",
        },
        next_step: {
          label: `Archived / DNC (${tag})`,
          channel: "None",
          scheduled_at: null,
          status: "stopped",
        },
      };

      const combinedNotes = [noteLine, lead.notes || ""]
        .filter(Boolean)
        .join("\n");

      const fullPayload: Record<string, any> = {
        status: "Archived / DNC",
        tag,
        opted_out: true,
        sms_opted_out: true,
        opted_out_at: nowIso,
        opt_out_channel: channel,
        opt_out_reason: reason,
        outreach_track: "paused",
        qualification_score: 0,
        intent_score: 0,
        last_activity_label: `Archived / DNC: ${tag}`,
        last_activity_at: nowIso,
        qualification_data: nextQual,
        notes: combinedNotes,
      };

      await recordActivityLog({ tenantId: lead.tenant_id || tenantId, leadId: lead.id, leadName: lead.full_name || "Lead", leadPhone: lead.phone || phone, category: "dnc_optout", title: `Archived / DNC (${channel}): ${lead.full_name || phone || "Lead"}`, detail: reason, status: "archived", href: "/leads" });
      const { error } = await supabase
        .from("leads")
        .update(fullPayload)
        .eq("id", lead.id);

      if (error) {
        await supabase
          .from("leads")
          .update({
            status: "Archived / DNC",
            tag,
            sms_opted_out: true,
            qualification_data: nextQual,
            notes: combinedNotes,
          })
          .eq("id", lead.id);
      }
    })
  );
}

export function extractCriteriaFromText(text: string): ExtractedCriteria {
  const cleaned = String(text || "").trim();
  const criteria: ExtractedCriteria = {};

  const zipMatch = cleaned.match(/\b(\d{5})\b/);
  if (zipMatch) criteria.zipCode = zipMatch[1];

  const addrMatch = cleaned.match(
    /\b\d{1,6}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,5}\s+(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Boulevard|Way|Pl|Place|Cir|Circle|Ter|Terrace|Pkwy|Parkway)\b(?:,?\s*[A-Za-z .'-]{2,30})?/i
  );
  if (addrMatch) criteria.address = addrMatch[0].trim();

  const bedsMatch = cleaned.match(
    /\b(\d)\s*\+?\s*(?:bed|beds|bedroom|bedrooms|br|bd)\b/i
  );
  if (bedsMatch) criteria.minBeds = Number(bedsMatch[1]);

  const priceMatch = cleaned.match(
    /(?:under|below|up to|max|around|budget(?: of| is)?)\s*\$?\s*(\d+(?:\.\d+)?)\s*(k|m|million)?\b|\$\s*(\d{3}(?:,\d{3})+|\d+(?:\.\d+)?\s*(?:k|m))\b/i
  );
  if (priceMatch) {
    const rawNum = (priceMatch[1] || priceMatch[3] || "")
      .replace(/,/g, "")
      .trim();
    const suffix = (priceMatch[2] || "").toLowerCase();
    const num = Number.parseFloat(rawNum);
    if (Number.isFinite(num)) {
      if (suffix === "m" || suffix === "million" || /m$/i.test(rawNum)) {
        criteria.maxPrice = Math.round(num * 1_000_000);
      } else if (suffix === "k" || /k$/i.test(rawNum) || num < 2000) {
        criteria.maxPrice = Math.round(num * 1_000);
      } else {
        criteria.maxPrice = Math.round(num);
      }
    }
  }

  const cityMatch = cleaned.match(
    /\b(?:in|around|near)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/
  );
  if (cityMatch && !/^(person|the|this|my|your|a)$/i.test(cityMatch[1])) {
    criteria.city = cityMatch[1].trim();
  }

  if (
    /\b(sold|comps|comparable|recently sold|closed sales|past sales)\b/i.test(
      cleaned
    )
  ) {
    criteria.listingType = "sold";
  } else if (
    /\b(for sale|active|available|listings|homes|properties|send me)\b/i.test(
      cleaned
    )
  ) {
    criteria.listingType = "active";
  }

  return criteria;
}

export function detectFulfillmentIntent(text: string): {
  intent: FulfillmentIntent;
  appointmentDetail?: string;
} {
  const lower = String(text || "").toLowerCase().trim();

  const isExactStopKeyword =
    /^(stop|stopall|unsubscribe|opt\s*out|remove\s*me|do\s*not\s*contact|cancel|end|quit)[.! ]*$/i.test(
      lower
    );

  const isNaturalOptOutPhrase =
    !/\bdon'?t\s+stop\b/i.test(lower) &&
    /\b(stop\s+(?:texting|messaging|calling|contacting)|take\s+me\s+off|remove\s+(?:me|my\s+number)|do\s+not\s+(?:call|text|contact|message)|don'?t\s+(?:call|text|contact|message)\s+me|put\s+me\s+on\s+(?:the\s+|your\s+)?dnc|unsubscribe\s+me|opt\s+me\s+out|leave\s+me\s+alone)\b/i.test(
      lower
    );

  if (isExactStopKeyword || isNaturalOptOutPhrase) {
    return { intent: "OPT_OUT" };
  }

  if (
    /\b(speak|talk|connect|transfer)\s+(?:me\s+)?(?:to|with)\s+(?:a\s+|an\s+|the\s+)?(human|real person|live agent|agent|realtor|someone real)\b|\breal person\b|\bhuman please\b|\bcall me directly\b/i.test(
      lower
    )
  ) {
    return { intent: "HUMAN_REQUESTED" };
  }

  const apptMatch = lower.match(
    /\b(today|tomorrow|this weekend|next week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:morning|afternoon|evening))?(?:\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?\b/i
  );
  const hasBookingVerb =
    /\b(book|schedule|set up|confirm|appointment|tour|showing|meet|walkthrough|let'?s do|works for me|see it)\b/i.test(
      lower
    );
  if (apptMatch && hasBookingVerb) {
    return { intent: "APPOINTMENT_SET", appointmentDetail: apptMatch[0] };
  }

  if (
    /\b(what(?:'s| is) my (?:home|house|property) worth|home value|home valuation|property value|cma|market analysis|net sheet|equity|how much (?:is|could) my (?:home|house) (?:worth|sell for))\b/i.test(
      lower
    )
  ) {
    return { intent: "VALUATION" };
  }

  if (
    /\b(sold properties|sold homes|recently sold|list of sold|recent sales|closed sales|neighborhood comps|pull comps|send (?:me )?comps)\b/i.test(
      lower
    )
  ) {
    return { intent: "SOLD_COMPS" };
  }

  if (
    /\b(send (?:me )?(?:a list|homes|listings|properties)|homes for sale|active listings|what(?:'s| is) available|looking for \d\+? bed|under \$?\d+)\b/i.test(
      lower
    )
  ) {
    return { intent: "ACTIVE_LISTINGS" };
  }

  return { intent: "GENERAL" };
}

export async function runAutonomousFulfillment(params: {
  supabase: SupabaseClient;
  tenant: any;
  lead: any;
  messageText: string;
  reportUrl?: string;
  estimateRange?: { low: number; mid: number; high: number };
}): Promise<FulfillmentResult> {
  const { supabase, tenant, lead, messageText, reportUrl, estimateRange } =
    params;
  const rawName = String(lead?.full_name || lead?.name || "").trim();
  const isGenericName = /^(sms lead|inbound caller|new inquiry|prospect)/i.test(
    rawName
  );
  const firstName = !rawName || isGenericName ? "there" : rawName.split(" ")[0];
  const brokerageName =
    tenant?.brokerage?.trim() || tenant?.name?.trim() || "our real estate team";
  const tenantId = tenant?.id || lead?.tenant_id;

  const { intent, appointmentDetail } = detectFulfillmentIntent(messageText);
  const criteria = extractCriteriaFromText(messageText);

  const fallbackArea =
    criteria.address ||
    criteria.zipCode ||
    criteria.city ||
    lead?.qualification_data?.location ||
    lead?.location ||
    "";

  if (intent === "OPT_OUT") {
    return {
      intent,
      handledAutonomously: true,
      criteria,
      shouldEscalateAgent: false,
      reply: `Understood, ${firstName} — you have been removed from our contact list and won't receive any further messages.`,
    };
  }

  if (intent === "HUMAN_REQUESTED") {
    return {
      intent,
      handledAutonomously: true,
      criteria,
      shouldEscalateAgent: true,
      escalationReason: "HUMAN_REQUESTED",
      reply: `Of course, ${firstName}. I've let ${
        tenant?.agent_name || "our lead agent"
      } with ${brokerageName} know right away with your details so they can reach out to you directly.`,
    };
  }

  if (intent === "APPOINTMENT_SET") {
    return {
      intent,
      handledAutonomously: true,
      criteria,
      shouldEscalateAgent: true,
      escalationReason: "APPOINTMENT_SET",
      appointmentDetail,
      reply: `Got it, ${firstName}! I've noted your appointment request${
        appointmentDetail ? ` for ${appointmentDetail}` : ""
      } and alerted ${
        tenant?.agent_name || "our agent"
      } to lock it in with you right away.${
        tenant?.booking_url
          ? ` You can also pick an exact calendar slot here: ${tenant.booking_url}`
          : ""
      }`,
    };
  }

  // 1. AUTONOMOUS HOME VALUATION FULFILLMENT
  if (intent === "VALUATION") {
    const valuationUrl =
      reportUrl ||
      (tenantId && fallbackArea
        ? `${SITE_URL}/valuation/${tenantId}?report=1&address=${encodeURIComponent(
            fallbackArea
          )}${estimateRange?.mid ? `&mid=${estimateRange.mid}` : ""}`
        : tenantId
        ? `${SITE_URL}/valuation/${tenantId}`
        : `${SITE_URL}`);

    let compSnippet = "";
    if (estimateRange && estimateRange.low > 0 && estimateRange.high > 0) {
      compSnippet = ` Your preliminary value range is $${estimateRange.low.toLocaleString()}–$${estimateRange.high.toLocaleString()}.`;
    } else if (tenantId && (criteria.zipCode || criteria.city)) {
      const { data: localListings } = await supabase
        .from("listings")
        .select("address, price, beds, baths, sqft, status")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(40);

      const matched = (localListings || []).filter((l) => {
        const addr = String(l.address || "").toLowerCase();
        return (
          (criteria.zipCode && addr.includes(criteria.zipCode)) ||
          (criteria.city && addr.includes(criteria.city.toLowerCase()))
        );
      });

      const prices = matched
        .map((l) => Number(l.price || 0))
        .filter((p) => p > 50_000);

      if (prices.length > 0) {
        const avg = Math.round(
          prices.reduce((a, b) => a + b, 0) / prices.length
        );
        const low = Math.round(avg * 0.94);
        const high = Math.round(avg * 1.06);
        compSnippet = ` Nearby comparable activity is tracking around $${low.toLocaleString()}–$${high.toLocaleString()}.`;
      }
    }

    const addressNote = criteria.address
      ? ` for ${criteria.address}`
      : fallbackArea
      ? ` for ${fallbackArea}`
      : "";

    const reply =
      criteria.address || fallbackArea
        ? `Happy to help, ${firstName}! Here is your home value breakdown${addressNote} with ${brokerageName}.${compSnippet} View your full report here: ${valuationUrl} — reply anytime if you'd like recent sold comps or a quick pricing call.`
        : `Happy to pull a home value estimate for you, ${firstName}!${compSnippet} Reply with your street address (or enter it here: ${valuationUrl}) and I'll put together your comparable sales & net-proceeds breakdown.`;

    return {
      intent,
      handledAutonomously: true,
      criteria,
      shouldEscalateAgent: false,
      reply,
    };
  }

  // 2. AUTONOMOUS SOLD COMPS OR ACTIVE LISTINGS FULFILLMENT
  if (intent === "SOLD_COMPS" || intent === "ACTIVE_LISTINGS") {
    const wantSold = intent === "SOLD_COMPS";
    let matchedListings: any[] = [];

    if (tenantId) {
      const { data: allListings } = await supabase
        .from("listings")
        .select("id, slug, address, price, beds, baths, sqft, status")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(40);

      matchedListings = (allListings || []).filter((l) => {
        const st = String(l.status || "").toLowerCase();
        const isSold = st.includes("sold") || st.includes("closed");
        if (wantSold && !isSold) return false;
        if (!wantSold && isSold) return false;

        const addr = String(l.address || "").toLowerCase();
        if (criteria.zipCode && !addr.includes(criteria.zipCode)) return false;
        if (criteria.city && !addr.includes(criteria.city.toLowerCase()))
          return false;
        if (criteria.minBeds && Number(l.beds || 0) < criteria.minBeds)
          return false;
        if (criteria.maxPrice && Number(l.price || 0) > criteria.maxPrice)
          return false;
        return true;
      });
    }

    const areaLabel = criteria.zipCode
      ? `zip ${criteria.zipCode}`
      : criteria.city || fallbackArea || "your area";

    if (matchedListings.length > 0) {
      const top = matchedListings.slice(0, 3);
      const lines = top.map((l) => {
        const priceStr = l.price
          ? `$${Number(l.price).toLocaleString()}`
          : "Price on request";
        const specs = [
          l.beds ? `${l.beds}bd` : "",
          l.baths ? `${l.baths}ba` : "",
          l.sqft ? `${Number(l.sqft).toLocaleString()}sf` : "",
        ]
          .filter(Boolean)
          .join("/");
        const link = wantSold ? "" : ` ${SITE_URL}/p/${l.slug || l.id}`;
        return `- ${l.address} - ${priceStr}${specs ? ` (${specs})` : ""}${link}`;
      });

      const header = wantSold
        ? `Here are recent sold properties matching ${areaLabel}, ${firstName}:`
        : `Here are active homes matching ${areaLabel}, ${firstName}:`;

      const footer = wantSold
        ? `I've saved ${areaLabel} so I can text you new sold updates as they close. Reply with a day/time if you want to review what this means for your home.`
        : `I've saved your search criteria so I can text you new matches as they come up. Reply with a property or day/time to set up a tour!`;

      return {
        intent,
        handledAutonomously: true,
        criteria: { ...criteria, listingType: wantSold ? "sold" : "active" },
        shouldEscalateAgent: false,
        reply: `${header}\n${lines.join("\n")}\n${footer}`,
      };
    }

    const savedReply = wantSold
      ? `Got it, ${firstName} - I've set up recently sold property alerts for ${areaLabel}${
          criteria.maxPrice ? ` under $${criteria.maxPrice.toLocaleString()}` : ""
        }. As new sold comps come in for ${areaLabel}, I'll text them straight to you. Want a quick value estimate on a specific address in the meantime?`
      : `Got it, ${firstName} - I've saved your home search for ${areaLabel}${
          criteria.minBeds ? ` (${criteria.minBeds}+ beds` : ""
        }${
          criteria.maxPrice
            ? `${criteria.minBeds ? ", " : " ("}under $${criteria.maxPrice.toLocaleString()})`
            : criteria.minBeds
            ? ")"
            : ""
        }. I'll text you matching homes as they hit the market. Any must-haves I should add (pool, garage, no HOA)?`;

    return {
      intent,
      handledAutonomously: true,
      criteria: { ...criteria, listingType: wantSold ? "sold" : "active" },
      shouldEscalateAgent: false,
      reply: savedReply,
    };
  }

  return {
    intent: "GENERAL",
    handledAutonomously: false,
    criteria,
    shouldEscalateAgent: false,
  };
}

export async function sendTwilioSms(params: {
  to: string;
  from: string;
  body: string;
}): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const to = formatE164(params.to);
  const primaryFrom = formatE164(params.from);
  const envFallbackFrom = formatE164(
    process.env.TWILIO_FROM_PHONE || process.env.TWILIO_PHONE_NUMBER
  );

  if (
    !sid ||
    !token ||
    !to ||
    (!primaryFrom && !envFallbackFrom) ||
    !params.body.trim()
  ) {
    console.warn("sendTwilioSms skipped — missing config or invalid phone:", {
      hasSid: Boolean(sid),
      hasToken: Boolean(token),
      to,
      primaryFrom,
      envFallbackFrom,
    });
    return false;
  }

  const usePublicStatusCallback =
    SITE_URL.startsWith("https://") && !SITE_URL.includes("localhost");

  const attemptSend = async (fromNum: string) => {
    const formParams = new URLSearchParams({
      To: to,
      From: fromNum,
      Body: params.body.trim(),
    });
    if (usePublicStatusCallback) {
      formParams.set("StatusCallback", `${SITE_URL}/api/twilio/status`);
    }

    return fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString(
            "base64"
          )}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: formParams,
      }
    );
  };

  const handlePermanentNumberError = async (errText: string) => {
    // 21610 = Carrier STOP opt-out; 21614 = Landline / non-mobile; 21211 = Invalid 'To' phone
    const isOptOut = errText.includes("21610");
    const isLandlineOrInvalid =
      errText.includes("21614") ||
      errText.includes("21211") ||
      errText.includes("21408") ||
      errText.includes("21612") ||
      errText.includes("30006") ||
      errText.includes("30005") ||
      errText.includes("30003");

    if (!isOptOut && !isLandlineOrInvalid) return;

    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const sbKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!sbUrl || !sbKey) return;

    try {
      const sb = createClient(sbUrl, sbKey);
      await archiveLeadToDnc({
        supabase: sb,
        phone: to,
        channel: "Twilio SMS Check",
        tag: isOptOut ? "Do Not Call" : "Undeliverable / Bad #",
        reason: isOptOut
          ? "Recipient previously replied STOP (Carrier 21610) — moved to Archived / DNC"
          : "Undeliverable SMS (Landline or invalid mobile number) — moved to Archived / DNC",
      });
    } catch {}
  };

  try {
    const firstFrom = primaryFrom || envFallbackFrom!;
    const res = await attemptSend(firstFrom);
    if (res.ok) return true;

    const errText = await res.text().catch(() => "");
    console.error("Twilio SMS delivery error:", res.status, errText);

    await handlePermanentNumberError(errText);

    // Auto-retry with account's master TWILIO_FROM_PHONE / TWILIO_PHONE_NUMBER on Error 21660
    if (
      errText.includes("21660") &&
      envFallbackFrom &&
      envFallbackFrom !== firstFrom
    ) {
      const retryRes = await attemptSend(envFallbackFrom);
      if (!retryRes.ok) {
        const retryErr = await retryRes.text().catch(() => "");
        console.error(
          "Twilio SMS fallback retry failed:",
          retryRes.status,
          retryErr
        );
        await handlePermanentNumberError(retryErr);
        return false;
      }
      return true;
    }

    return false;
  } catch (err) {
    console.error("Twilio SMS network exception:", err);
    return false;
  }
}

/**
 * STRICT AGENT ESCALATION GATE
 * Only fires when an appointment is requested/booked OR the lead explicitly asks for a human.
 */
export async function escalateToAgentOnlyWhenNeeded(params: {
  supabase: SupabaseClient;
  tenant: any;
  lead: any;
  reason: "APPOINTMENT_SET" | "HUMAN_REQUESTED";
  detail: string;
  channel: "SMS" | "Voice Call";
}) {
  const { supabase, tenant, lead, reason, detail, channel } = params;
  const tenantId = tenant?.id || lead?.tenant_id;
  if (!tenantId || !lead?.id) return;

  const leadName = lead.full_name || lead.name || lead.phone || "Lead";
  const leadPhone = formatE164(lead.phone) || lead.phone || "No phone";
  const workspaceName = tenant?.brokerage || tenant?.name || "OperReach";
  const agentPhone =
    formatE164(tenant?.agent_alert_phone || tenant?.agent_transfer_phone) || "";
  const agentEmail = tenant?.agent_alert_email || lead.assigned_agent_email || "";
  const twilioFrom =
    formatE164(
      tenant?.twilio_phone_number ||
        process.env.TWILIO_FROM_PHONE ||
        process.env.TWILIO_PHONE_NUMBER ||
        tenant?.mainline_phone_number
    ) || "";

  const nextQual = {
    ...(lead.qualification_data || {}),
    ai_paused:
      reason === "HUMAN_REQUESTED"
        ? true
        : Boolean(lead.qualification_data?.ai_paused),
    escalation_reason: reason,
    escalated_at: new Date().toISOString(),
    routing_lane: "HUMAN_CALL_NOW",
  };

  const nextStage =
    lead.status === "Closed Deals" || lead.status === "Active Offers"
      ? lead.status
      : "Property Tours";

  await supabase
    .from("leads")
    .update({
      status: nextStage,
      qualification_data: nextQual,
      qualification_score: Math.max(Number(lead.qualification_score || 0), 90),
      intent_score: Math.max(Number(lead.intent_score || 0), 90),
    })
    .eq("id", lead.id);

  const taskType = reason === "APPOINTMENT_SET" ? "Showing" : "Human Handoff";
  const { data: existingTask } = await supabase
    .from("tasks")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("lead_id", lead.id)
    .eq("task_type", taskType)
    .eq("completed", false)
    .maybeSingle();

  if (!existingTask) {
    await supabase.from("tasks").insert([
      {
        tenant_id: tenantId,
        lead_id: lead.id,
        title:
          reason === "APPOINTMENT_SET"
            ? `Appointment Set (${channel}): ${leadName} - ${detail.slice(0, 90)}`
            : `Human Requested (${channel}): ${leadName} - ${detail.slice(0, 90)}`,
        task_type: taskType,
        priority: "High",
        due_date: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        assigned_to_email: lead.assigned_agent_email || agentEmail || null,
        created_by_email: "ai-autonomy@operreach.com",
        completed: false,
      },
    ]);
  }

  const badge =
    reason === "APPOINTMENT_SET" ? "APPOINTMENT SET" : "HUMAN REQUESTED";
  const smsAlert = `[${workspaceName} - ${badge}] ${leadName} (${leadPhone}) via ${channel}: "${detail.slice(
    0,
    140
  )}"`;

  if (agentPhone && twilioFrom) {
    await sendTwilioSms({ to: agentPhone, from: twilioFrom, body: smsAlert });
  }

  if (false && agentEmail) /* Handled via in-app task & SMS escalation */ {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from:
          process.env.RESEND_FROM_EMAIL ||
          `${workspaceName} <concierge@operreach.com>`,
        to: [agentEmail],
        subject: `${badge}: ${leadName} (${channel})`,
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;">
          <h2 style="margin:0 0 12px;color:#ea580c;">${badge} - Action Needed</h2>
          <p><strong>Lead:</strong> ${leadName}</p>
          <p><strong>Phone:</strong> <a href="tel:${leadPhone}">${leadPhone}</a></p>
          <p><strong>Channel:</strong> ${channel}</p>
          <p><strong>Details:</strong> ${detail}</p>
          <p style="font-size:12px;color:#6b7280;margin-top:16px;">OperReach handled all prior outreach automatically and escalated only because ${
            reason === "APPOINTMENT_SET"
              ? "an appointment time was requested"
              : "the lead asked to speak with a human"
          }.</p>
        </div>`,
      }),
    }).catch(() => null);
  }
}