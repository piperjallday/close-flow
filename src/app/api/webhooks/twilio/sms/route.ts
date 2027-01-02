import { recordActivityLog } from "@/lib/activityLogger";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import {
  analyzeTextForLeadProfile,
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
import {
  runAutonomousFulfillment,
  escalateToAgentOnlyWhenNeeded,
  sendTwilioSms,
  archiveLeadToDnc,
  detectFulfillmentIntent,
} from "@/lib/autonomous-fulfillment";

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function twimlResponse(message?: string) {
  const xml = message
    ? `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(
        message
      )}</Message></Response>`
    : `<?xml version="1.0" encoding="UTF-8"?><Response/>`;
  return new NextResponse(xml, {
    status: 200,
    headers: { "Content-Type": "text/xml" },
  });
}

function extractNameAndEmailFromSms(text: string): {
  name?: string;
  email?: string;
} {
  const cleaned = String(text || "").trim();
  const emailMatch = cleaned.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const nameMatch = cleaned.match(
    /\b(?:my name is|this is|i am|i'm|im|it's|its)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})?)\b/i
  );

  let name: string | undefined;
  if (nameMatch?.[1]) {
    const candidate = nameMatch[1].trim();
    const firstWord = candidate.split(" ")[0];
    if (
      !/^(looking|interested|buying|selling|wondering|calling|texting|ready|pre|approved|here|just|not|good|fine|okay|asking|trying|hoping|moving|relocating)$/i.test(
        firstWord
      )
    ) {
      name = candidate.replace(/\b[a-z]/g, (c) => c.toUpperCase());
    }
  }
  return { name, email: emailMatch?.[0] };
}

function inferLeadRoleFromSms(text: string): string | null {
  const prof = analyzeTextForLeadProfile(text);
  if (prof.role) return prof.role;
  const cleaned = String(text || "").trim();
  if (!cleaned) return null;

  const mentionsBoth =
    /\b(both|buy\s+and\s+sell|sell\s+and\s+buy|selling\s+and\s+buying|buying\s+and\s+selling)\b/i.test(
      cleaned
    );
  const mentionsInvestor =
    /\b(investor|investing|investment\s+property|rental\s+property|cap\s+rate|fix\s+and\s+flip|cash\s+buyer\s+investor)\b/i.test(
      cleaned
    );
  const mentionsSelling =
    /^\s*selling\s*[.!]*$/i.test(cleaned) ||
    /\b(sell\s+my\s+(?:home|house|property|place)|looking\s+to\s+sell|thinking\s+(?:of|about)\s+selling|list\s+my\s+(?:home|house)|what(?:'s|\s+is)\s+my\s+(?:home|house|property)\s+worth|home\s+value|home\s+valuation|sold\s+comps)\b/i.test(
      cleaned
    );
  const mentionsBuying =
    /^\s*buying\s*[.!]*$/i.test(cleaned) ||
    /\b(looking\s+to\s+buy|want\s+to\s+buy|thinking\s+(?:of|about)\s+buying|buying\s+a\s+(?:home|house)|homes\s+for\s+sale|pre-?approved|schedule\s+a\s+(?:tour|showing)|tour\s+(?:this|the))\b/i.test(
      cleaned
    );

  if (mentionsBoth || (mentionsSelling && mentionsBuying)) {
    return "Buyer & Seller";
  }
  if (mentionsInvestor) return "Investor";
  if (mentionsSelling) return "Seller";
  if (mentionsBuying) return "Buyer";
  return null;
}

function isDisqualificationReply(text: string): string | null {
  const s = String(text || "").trim();
  if (!s) return null;
  if (/\b(take\s+(?:my\s+)?(?:number|phone|me)\s+off|remove\s+(?:my\s+)?(?:number|phone|me)|do\s+not\s+(?:text|call|contact)|stop\s+(?:texting|calling|contacting)|wrong\s+number|never\s+contact)\b/i.test(s)) {
    return "Requested removal / Do Not Contact";
  }
  if (/\b(not\s+interested|no\s+thank\s+you|no\s+thanks|don'?t\s+need\s+a\s+realtor|already\s+(?:have|working\s+with)\s+an?\s+agent)\b/i.test(s)) {
    return "Not interested";
  }
  if (/\b((?:we|i)\s+(?:already\s+)?(?:sold|bought)|sold\s+and\s+bought|bought\s+and\s+sold|already\s+purchased|already\s+closed|just\s+closed|no\s+longer\s+looking)\b/i.test(s)) {
    return "Already bought / sold";
  }
  return null;
}
export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const rawFrom = String(formData.get("From") || "").trim();
    const rawTo = String(formData.get("To") || "").trim();
    const incomingBody = String(formData.get("Body") || "").trim();

    const fromPhone = formatE164(rawFrom) || rawFrom;
    const toPhone = formatE164(rawTo) || rawTo;

    if (!fromPhone || !incomingBody) {
      return twimlResponse();
    }

    const disqualifyReason = isDisqualificationReply(incomingBody);
    if (disqualifyReason) {
      const dqSupabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      );
      const digits10 = fromPhone.replace(/\D/g, "").slice(-10);
      const { data: matchedLeads } = await dqSupabase
        .from("leads")
        .select("id, tenant_id, full_name, phone, qualification_data")
        .or(digits10.length === 10 ? `phone.eq.${fromPhone},phone.ilike.%${digits10}` : `phone.eq.${fromPhone}`);

      const nowIso = new Date().toISOString();
      for (const ml of matchedLeads || []) {
        await dqSupabase
          .from("lead_messages")
          .insert({ lead_id: ml.id, direction: "INBOUND", body: incomingBody });

        await dqSupabase
          .from("workflow_enrollments")
          .update({ status: "stopped", updated_at: nowIso })
          .eq("lead_id", ml.id)
          .neq("status", "stopped");

        await archiveLeadToDnc({
          supabase: dqSupabase,
          tenantId: ml.tenant_id,
          leadId: ml.id,
          phone: ml.phone || fromPhone,
          channel: "SMS",
          tag: disqualifyReason,
          reason: `${disqualifyReason}: "${incomingBody}"`,
        });

        await dqSupabase
          .from("lead_messages")
          .insert({
            lead_id: ml.id,
            direction: "OUTBOUND",
            body: "Understood—we've removed you from our follow-up list. Take care!",
          });
      }
      if ((matchedLeads || []).length > 0) {
        return twimlResponse("Understood—we've removed you from our follow-up list. Take care!");
      }
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    // 1. Resolve tenant by Twilio number — if multiple workspaces ever share a number,
    //    prefer the workspace that already owns this lead's phone number (or has a configured brokerage)!
    const toDigits10 = toPhone.replace(/\D/g, "").slice(-10);
    const fromDigits10 = fromPhone.replace(/\D/g, "").slice(-10);
    const { data: candidateTenants } = await supabase
      .from("tenants")
      .select("*")
      .or(
        toDigits10
          ? `twilio_phone_number.eq.${toPhone},twilio_phone_number.ilike.%${toDigits10}`
          : `twilio_phone_number.eq.${toPhone}`
      );

    let tenant = candidateTenants?.[0] || null;
    if (candidateTenants && candidateTenants.length > 1 && fromDigits10.length === 10) {
      const candIds = candidateTenants.map((t: any) => t.id);
      const { data: ownerLead } = await supabase
        .from("leads")
        .select("tenant_id")
        .in("tenant_id", candIds)
        .or(`phone.eq.${fromPhone},phone.ilike.%${fromDigits10}`)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (ownerLead?.tenant_id) {
        tenant = candidateTenants.find((t: any) => t.id === ownerLead.tenant_id) || tenant;
      } else {
        tenant =
          candidateTenants.find((t: any) => Boolean(t.brokerage)) || tenant;
      }
    }

    if (!tenant) {
      const { data: defaultTenant } = await supabase
        .from("tenants")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      tenant = defaultTenant;
    }

    if (!tenant) {
      return twimlResponse(
        "Thanks for texting! Our team received your message and will follow up shortly."
      );
    }

    const tz = tenant.timezone || "America/New_York";

    // 2. Find existing lead by E.164 or last 10 digits, or create a clean new lead
    const digits10 = fromPhone.replace(/\D/g, "").slice(-10);
    const { data: matchedLeads } = await supabase
      .from("leads")
      .select("*")
      .eq("tenant_id", tenant.id)
      .or(`phone.eq.${fromPhone},phone.ilike.%${digits10}`)
      .order("created_at", { ascending: false })
      .limit(1);

    let lead = matchedLeads?.[0] || null;
    const now = new Date().toISOString();
    const extractedIdentity = extractNameAndEmailFromSms(incomingBody);
    // Nationwide auto-enrollment: resolve any US city/town/ZIP mentioned
    // (dynamic lookup, area-code state hint) before classifying the lead.
    const smsProfile = await enrichLeadProfile(incomingBody, {
      phone: fromPhone,
      stateHint: stateHintFromPhone(tenant.twilio_phone_number),
    });
    const detectedRole =
      resolveLeadRole(smsProfile, lead?.lead_role) ||
      inferLeadRoleFromSms(incomingBody);
    const profileLocation =
      smsProfile.cityStateQueries[0] ||
      (smsProfile.towns.length > 0 ? smsProfile.towns.join(", ") : "") ||
      (smsProfile.zipCodes.length > 0
        ? `ZIP ${smsProfile.zipCodes.join(", ")}`
        : "");

    if (!lead) {
      const initialDisplayName = extractedIdentity.name
        ? `${extractedIdentity.name} (SMS Lead)`
        : `SMS Lead (${fromPhone})`;
      const initialRole = detectedRole || "Unclassified";

      let { data: createdLead, error: insertErr } = await supabase
        .from("leads")
        .insert([
          {
            tenant_id: tenant.id,
            full_name: initialDisplayName,
            phone: fromPhone,
            email: extractedIdentity.email || null,
            lead_role: initialRole,
            ...(profileLocation ? { location: profileLocation } : {}),
            ...(smsProfile.maxPrice
              ? { estimated_value: smsProfile.maxPrice }
              : {}),
            source: "Inbound SMS",
            added_via: "Inbound SMS",
            lead_source: "Inbound SMS",
            status: "New Leads",
            tag: detectedRole || "Inbound SMS",
            qualification_score: 50,
            intent_score: 50,
            tcpa_consent: true,
            tcpa_consent_at: now,
            sms_opted_out: false,
            qualification_data: {
              lead_role_confirmed: Boolean(smsProfile.role),
              ...(detectedRole ? { asset_type: detectedRole } : {}),
              ...(profileLocation ? { location: profileLocation } : {}),
              ...(smsProfile.hasSignal
                ? { zip_drip: mergeZipDripEnrollment(null, smsProfile) }
                : {}),
            },
            conversation_history: [],
            last_contacted_at: now,
          },
        ])
        .select()
        .single();

      if (insertErr && !createdLead) {
        const retry = await supabase
          .from("leads")
          .insert([
            {
              tenant_id: tenant.id,
              full_name: initialDisplayName,
              phone: fromPhone,
              email: extractedIdentity.email || null,
              source: "Inbound SMS",
              status: "New Leads",
              tag: detectedRole || "Inbound SMS",
              qualification_score: 50,
              intent_score: 50,
            },
          ])
          .select()
          .single();
        createdLead = retry.data;
      }

      lead = createdLead;
    } else if (lead?.id) {
      const currentName = String(lead.full_name || "");
      const isGenericSmsName = /^(sms lead|inbound caller)/i.test(currentName);
      const identityPatch: Record<string, any> = { last_contacted_at: now };

      if (extractedIdentity.name && isGenericSmsName) {
        identityPatch.full_name = extractedIdentity.name;
        lead.full_name = identityPatch.full_name;
      }
      if (extractedIdentity.email && !lead.email) {
        identityPatch.email = extractedIdentity.email;
        lead.email = identityPatch.email;
      }
      const roleShouldUpdate =
        detectedRole &&
        (!lead.lead_role ||
          lead.lead_role === "Unclassified" ||
          !lead.qualification_data?.lead_role_confirmed ||
          (Boolean(smsProfile.role) && smsProfile.role !== lead.lead_role));
      if (roleShouldUpdate) {
        identityPatch.lead_role = detectedRole;
        if (!lead.tag || lead.tag === "Unclassified" || lead.tag === "Cold Revival") {
          identityPatch.tag = detectedRole;
        }
        lead.lead_role = detectedRole;
      }
      if (profileLocation) {
        identityPatch.location = profileLocation;
        lead.location = profileLocation;
      }
      if (smsProfile.maxPrice) {
        identityPatch.estimated_value = smsProfile.maxPrice;
        lead.estimated_value = smsProfile.maxPrice;
      }
      if (smsProfile.hasSignal || roleShouldUpdate) {
        identityPatch.qualification_data = {
          ...(lead.qualification_data || {}),
          ...(detectedRole
            ? {
                lead_role_confirmed:
                  Boolean(smsProfile.role) ||
                  Boolean(lead.qualification_data?.lead_role_confirmed),
                asset_type: detectedRole,
              }
            : {}),
          ...(profileLocation ? { location: profileLocation } : {}),
          ...(smsProfile.hasSignal
            ? {
                zip_drip: mergeZipDripEnrollment(
                  lead.qualification_data?.zip_drip,
                  smsProfile
                ),
              }
            : {}),
        };
        // Keep the in-memory lead current so later fulfillment/concierge
        // updates in this request do not overwrite the enrollment.
        lead.qualification_data = identityPatch.qualification_data;
      }

      const { error: patchErr } = await supabase
        .from("leads")
        .update(identityPatch)
        .eq("id", lead.id);

      if (patchErr && identityPatch.lead_role) {
        const { lead_role: _lr, ...fallbackPatch } = identityPatch;
        await supabase.from("leads").update(fallbackPatch).eq("id", lead.id);
      }
    }

    // Always log inbound SMS so cron drips stop and Leads SMS inbox stays in sync
    if (lead?.id) {
      await supabase.from("lead_messages").insert([
        {
          lead_id: lead.id,
          direction: "INBOUND",
          body: incomingBody,
        },
      ]);
    }

    // 2a. Silently ignore iOS / Android tapback reactions (e.g. Disliked "...", 👍 to "...")
    const isTapbackReaction =
      /^(?:liked|loved|disliked|laughed\s+at|emphasized|questioned|removed\s+a\s+\w+\s+from)\s+["\u201C]/i.test(
        incomingBody
      ) || /^[\s\u200B-\u200D\uFEFF]*[\uD83D\uDC4D\uD83D\uDC4E\u2764\uFE0F\uD83D\uDE02\u203C\u2753]+\s+to\s+["\u201C]/i.test(
        incomingBody
      );
    if (isTapbackReaction) {
      return twimlResponse();
    }

    // 2b. Immediate Lead-Requested Opt-Out / Wrong Number (DNC)
    // Return empty <Response/> so Twilio never throws Error 21610 replying to a carrier-blocked STOP!
    const preIntent = detectFulfillmentIntent(incomingBody);
    const isSoftOptOutOrWrongNumber =
      /\b(wrong\s+(?:f\*{2,}\s+)?number|leave\s+me\s+alone|leave\s+my\s+.*number\s+alone|take\s+(?:me|my\s+phone\s+number|my\s+number)\s+off|remove\s+(?:me|my\s+number)|do\s+not\s+(?:text|call|contact)|no\s+longer\s+looking|already\s+(?:sold|bought)|not\s+interested)\b/i.test(
        incomingBody
      );

    if (lead?.id && (preIntent.intent === "OPT_OUT" || isSoftOptOutOrWrongNumber)) {
      await archiveLeadToDnc({
        supabase,
        leadId: lead.id,
        tenantId: tenant.id,
        channel: "SMS Opt-Out",
        tag: "Do Not Call",
        reason: `Lead opted out / wrong number via SMS ("${incomingBody.slice(
          0,
          120
        )}") — moved to Archived / DNC.`,
      });
      return twimlResponse();
    }

    // Handle explicit START / UNSTOP re-subscription
    if (lead?.id && /^(start|unstop)$/i.test(incomingBody.trim())) {
      await supabase
        .from("leads")
        .update({
          opted_out: false,
          sms_opted_out: false,
          status: lead.status === "Archived / DNC" ? "Contacted" : lead.status,
          tag: lead.tag === "Do Not Call" ? detectedRole || "Inbound SMS" : lead.tag,
          qualification_data: {
            ...(lead.qualification_data || {}),
            dnc: false,
            ai_paused: false,
          },
        })
        .eq("id", lead.id);
    }

    // 3. Respect workspace master automation pause OR per-lead human takeover
    if (
      tenant.automation_enabled === false ||
      (lead?.qualification_data?.ai_paused &&
        !/^(start|unstop)$/i.test(incomingBody.trim()))
    ) {
      await recordActivityLog({
        tenantId: tenant.id,
        leadId: lead?.id || null,
        leadName: lead?.full_name || fromPhone,
        leadPhone: fromPhone,
        category: "sms_inbound",
        title: `Inbound SMS Reply from ${lead?.full_name || fromPhone}`,
        detail: incomingBody,
        status: "received",
        href: "/leads",
      });
      return twimlResponse();
    }

    // 3a. Licensed-state guardrail: if this lead is looking outside the
    // workspace's licensed state(s), pause listing sends and confirm the
    // place with the lead before anything is sent. No licensed states
    // configured = guardrail off, flow unchanged.
    const licensedStates = licensedStatesFromTenant(tenant);
    if (licensedStates.length > 0 && lead?.id) {
      const guardZd = (lead.qualification_data?.zip_drip || {}) as Record<string, any>;
      const persistGuardZd = async (nextZd: Record<string, any>) => {
        lead.qualification_data = {
          ...(lead.qualification_data || {}),
          zip_drip: nextZd,
        };
        await supabase
          .from("leads")
          .update({ qualification_data: lead.qualification_data })
          .eq("id", lead.id);
      };
      const replyAndLog = async (body: string) => {
        await supabase.from("lead_messages").insert([
          { lead_id: lead.id, direction: "OUTBOUND", body },
        ]);
        return twimlResponse(body);
      };

      if (guardZd.needsLocationConfirmation && guardZd.confirmationSentAt) {
        const verdict = interpretConfirmationReply(incomingBody, {
          detectedState: guardZd.detectedState,
          licensedStates,
        });
        if (verdict === "corrected-in") {
          await persistGuardZd(correctZipDripToLicensedState(guardZd, licensedStates));
          return replyAndLog(
            `Perfect — I'll send you ${stateListLabel(licensedStates)} listings. Which city or ZIP in ${stateListLabel(licensedStates)} should I focus on?`
          );
        }
        if (verdict === "confirmed-out") {
          const nextZd = confirmOutOfAreaZipDrip(guardZd);
          await persistGuardZd(nextZd);
          await ensureLicensedStateTask(supabase, {
            tenantId: tenant.id,
            lead,
            detectedState: nextZd.detectedState,
            licensedStates,
            stage: "referral-needed",
          });
          const detectedName =
            US_STATE_NAMES[nextZd.detectedState] || nextZd.detectedState;
          return replyAndLog(
            `Thanks for confirming. I'm licensed in ${stateListLabel(licensedStates)}, so I can't send ${detectedName} listings directly — but I'll connect you with a trusted agent in ${detectedName} who can. They'll reach out shortly.`
          );
        }
        // Still unconfirmed: do not send listings; ask the one question again.
        return replyAndLog(
          buildLocationConfirmationMessage({
            detectedState: guardZd.detectedState,
            licensedStates,
          })
        );
      }

      const guard = evaluateLicensedStateGuard({
        licensedStates,
        zipDrip: guardZd,
        locationText: lead.location,
      });
      if (guard.status === "out-of-area" && !guardZd.referralNeeded) {
        const nextZd = {
          ...applyLicensedGuardToZipDrip(guardZd, guard),
          confirmationSentAt: new Date().toISOString(),
        };
        await persistGuardZd(nextZd);
        await ensureLicensedStateTask(supabase, {
          tenantId: tenant.id,
          lead,
          detectedState: guard.outStates[0],
          licensedStates,
          stage: "confirmation-sent",
        });
        return replyAndLog(
          buildLocationConfirmationMessage({
            detectedState: guard.outStates[0],
            licensedStates,
          })
        );
      }
      if (guard.status === "out-of-area" && guardZd.referralNeeded) {
        // Confirmed out-of-state earlier: keep sends paused, no listing reply.
        return replyAndLog(
          `You're all set — I've flagged you for a trusted agent in ${US_STATE_NAMES[guard.outStates[0]] || guard.outStates[0]} since I'm licensed in ${stateListLabel(licensedStates)}. They'll reach out shortly.`
        );
      }
    }

    // 4. Run Autonomous Fulfillment (Valuations, Sold Comps, Buyer Criteria, Appointments, Human Handoff, Opt-Out)
    const fulfillment = await runAutonomousFulfillment({
      supabase,
      tenant,
      lead,
      messageText: incomingBody,
    });

    if (fulfillment.intent === "OPT_OUT" && lead?.id) {
      await archiveLeadToDnc({
        supabase,
        leadId: lead.id,
        tenantId: tenant.id,
        channel: "SMS Opt-Out",
        tag: "Do Not Call",
        reason: `Lead opted out via SMS ("${incomingBody.slice(
          0,
          120
        )}") — moved to Archived / DNC.`,
      });
      return twimlResponse();
    }

    const currentScore = Number(
      lead?.qualification_score ?? lead?.intent_score ?? 50
    );
    const autonomousScore =
      fulfillment.intent === "APPOINTMENT_SET" ||
      fulfillment.intent === "HUMAN_REQUESTED"
        ? Math.max(currentScore, 90)
        : fulfillment.intent === "VALUATION"
        ? Math.max(currentScore, fulfillment.criteria.address ? 75 : 62)
        : fulfillment.intent === "SOLD_COMPS" ||
          fulfillment.intent === "ACTIVE_LISTINGS"
        ? Math.max(currentScore, 68)
        : Math.max(currentScore, 52);

    const currentStage = lead?.status || "New Leads";
    const nextAutonomousStage =
      fulfillment.intent === "APPOINTMENT_SET" &&
      (currentStage === "New Leads" || currentStage === "Contacted")
        ? "Property Tours"
        : currentStage === "New Leads" || currentStage === "Archived / DNC"
        ? "Contacted"
        : currentStage;

    const resolvedFulfillmentRole =
      detectedRole ||
      (fulfillment.intent === "VALUATION" || fulfillment.intent === "SOLD_COMPS"
        ? "Seller"
        : fulfillment.intent === "ACTIVE_LISTINGS"
        ? "Buyer"
        : null);

    let replyText = fulfillment.reply || "";

    const stamp = new Date().toLocaleString("en-US", {
      timeZone: tz,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    // Save extracted search criteria + timestamped note for autonomous turns
    if (
      lead?.id &&
      (fulfillment.criteria.zipCode ||
        fulfillment.criteria.city ||
        fulfillment.criteria.address ||
        fulfillment.criteria.maxPrice ||
        fulfillment.criteria.minBeds)
    ) {
      const mergedQual = {
        ...(lead.qualification_data || {}),
        ...(resolvedFulfillmentRole
          ? {
              lead_role_confirmed: true,
              asset_type: resolvedFulfillmentRole,
            }
          : {}),
        ...(fulfillment.criteria.address ||
        fulfillment.criteria.city ||
        fulfillment.criteria.zipCode
          ? {
              location:
                fulfillment.criteria.address ||
                fulfillment.criteria.city ||
                fulfillment.criteria.zipCode,
            }
          : {}),
        saved_search: {
          ...(lead.qualification_data?.saved_search || {}),
          ...fulfillment.criteria,
          updated_at: now,
        },
      };

      const prevHistory = Array.isArray(lead.conversation_history)
        ? lead.conversation_history
        : [];

      const nextNotes = [
        `[${stamp} • Inbound SMS] "${incomingBody.slice(0, 120)}"`,
        lead.notes || "",
      ]
        .filter(Boolean)
        .join("\n");

      const updateObj: Record<string, any> = {
        status: nextAutonomousStage,
        ...(resolvedFulfillmentRole
          ? { lead_role: resolvedFulfillmentRole }
          : {}),
        qualification_score: autonomousScore,
        intent_score: autonomousScore,
        ...(fulfillment.criteria.maxPrice && !lead.estimated_value
          ? { estimated_value: fulfillment.criteria.maxPrice }
          : {}),
        location:
          fulfillment.criteria.address ||
          fulfillment.criteria.city ||
          fulfillment.criteria.zipCode ||
          lead.location,
        qualification_data: mergedQual,
        notes: nextNotes,
        last_contacted_at: now,
        last_activity_label: "Inbound SMS Reply",
        last_activity_at: now,
        ...(fulfillment.handledAutonomously && replyText
          ? {
              conversation_history: [
                ...prevHistory,
                { role: "user", content: incomingBody, timestamp: now },
                { role: "assistant", content: replyText, timestamp: now },
              ],
            }
          : {}),
      };

      const { error: uErr } = await supabase
        .from("leads")
        .update(updateObj)
        .eq("id", lead.id);

      if (uErr && updateObj.lead_role) {
        const { lead_role: _lr, ...restObj } = updateObj;
        await supabase.from("leads").update(restObj).eq("id", lead.id);
      }
    } else if (fulfillment.handledAutonomously && replyText && lead?.id) {
      const prevHistory = Array.isArray(lead.conversation_history)
        ? lead.conversation_history
        : [];
      const nextNotes = [
        `[${stamp} • Inbound SMS] "${incomingBody.slice(0, 120)}"`,
        lead.notes || "",
      ]
        .filter(Boolean)
        .join("\n");

      const updateObj: Record<string, any> = {
        status: nextAutonomousStage,
        ...(resolvedFulfillmentRole
          ? { lead_role: resolvedFulfillmentRole }
          : {}),
        qualification_score: autonomousScore,
        intent_score: autonomousScore,
        notes: nextNotes,
        last_contacted_at: now,
        last_activity_label: "Inbound SMS Reply",
        last_activity_at: now,
        conversation_history: [
          ...prevHistory,
          { role: "user", content: incomingBody, timestamp: now },
          { role: "assistant", content: replyText, timestamp: now },
        ],
      };

      const { error: uErr } = await supabase
        .from("leads")
        .update(updateObj)
        .eq("id", lead.id);

      if (uErr && updateObj.lead_role) {
        const { lead_role: _lr, ...restObj } = updateObj;
        await supabase.from("leads").update(restObj).eq("id", lead.id);
      }
    }

    // 5. If not a special fulfillment request, hand off to the Reach AI Concierge
    let conciergeEscalation: "APPOINTMENT_SET" | "HUMAN_REQUESTED" | null = null;
    if (!fulfillment.handledAutonomously && lead?.id) {
      const origin = new URL(request.url).origin;
      const conciergeRes = await fetch(`${origin}/api/concierge/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          tenantId: tenant.id,
          message: incomingBody,
        }),
      }).catch(() => null);

      if (conciergeRes?.ok) {
        const data = await conciergeRes.json();
        replyText = data.reply || "";
        if (
          data.routingLane === "HUMAN_CALL_NOW" ||
          data.routingLane === "OPERDEAL_OFFER"
        ) {
          conciergeEscalation =
            data.nextStep === "human" ? "HUMAN_REQUESTED" : "APPOINTMENT_SET";
        }
      }
    }

    if (!replyText) {
      replyText = `Thanks for reaching out to ${
        tenant.brokerage || tenant.name || "our team"
      }! Are you looking to buy, sell, or check what your home is worth?`;
    }

    // Log outbound AI reply to lead_messages
    if (lead?.id) {
      await supabase.from("lead_messages").insert([
        {
          lead_id: lead.id,
          direction: "OUTBOUND",
          body: replyText,
        },
      ]);
    }

    // 6. Strict Agent Escalation — ONLY on Appointment Set or Explicit Human Request
    const escalationReason = fulfillment.escalationReason || conciergeEscalation;
    if (escalationReason && lead?.id) {
      await escalateToAgentOnlyWhenNeeded({
        supabase,
        tenant,
        lead,
        reason: escalationReason,
        detail: incomingBody,
        channel: "SMS",
      });
    }

    return twimlResponse(replyText);
  } catch (error) {
    console.error("Inbound SMS webhook error:", error);
    return twimlResponse(
      "Thanks for messaging! We received your note and will reply right away."
    );
  }
}