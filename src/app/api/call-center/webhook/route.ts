import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import {
  runAutonomousFulfillment,
  escalateToAgentOnlyWhenNeeded,
  sendTwilioSms,
} from "@/lib/autonomous-fulfillment";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";

const ROBOCALL_OR_SPAM_REGEX =
  /\b(robocall|automated\s+(?:message|recording|call|system|voice)|pre-?recorded|student\s+loan|loan\s+forgiveness|loan\s+default|auto\s+warranty|vehicle\s+service\s+contract|extended\s+warranty|medicare\s+advantage|final\s+expense|tax\s+relief|irs\s+debt|back\s+taxes|credit\s+card\s+debt|lower\s+your\s+interest\s+rate|press\s+1\s+to|press\s+2\s+to|press\s+9\s+to\s+be\s+removed|google\s+business\s+listing\s+verification|duct\s+cleaning|solar\s+incentive|telemarket|spam\s+call|scam\s+call)\b/i;

const WRONG_NUMBER_NON_LEAD_REGEX =
  /\b(informed\s+the\s+user\s+they\s+had\s+the\s+wrong\s+number|caller\s+had\s+the\s+wrong\s+number|dialed\s+the\s+wrong\s+number)\b/i;

const BAD_NUMBER_OR_FAX_REGEX =
  /\b(fax\s+machine|fax\s+tone|modem\s+tone|number\s+(?:is\s+)?(?:disconnected|no\s+longer\s+in\s+service|not\s+in\s+service|unassigned|invalid)|cannot\s+be\s+completed\s+as\s+dialed|fast\s+busy)\b/i;

const VOICE_DNC_REGEX =
  /\b(do\s+not\s+call|don'?t\s+call\s+me|take\s+me\s+off|remove\s+(?:me|my\s+number)|stop\s+calling|put\s+me\s+on\s+(?:the\s+)?dnc|never\s+call\s+again|not\s+interested\s+stop|quit\s+calling|leave\s+me\s+alone)\b/i;

function inferConfirmedRoleFromCall(
  custom: any,
  transcript: string,
  summary: string
): string | null {
  const explicit = String(custom?.caller_role || custom?.lead_role || "")
    .trim()
    .toLowerCase();
  if (explicit.includes("both")) return "Buyer & Seller";
  if (explicit.includes("sell")) return "Seller";
  if (explicit.includes("invest")) return "Investor";

  const userSpeech = transcript
    .split("\n")
    .filter((l) => /^User:/i.test(l.trim()))
    .join(" ");
  const combined = `${userSpeech}\n${summary}`;

  const mentionsSelling =
    /\b(sell\s+my\s+(?:home|house|property)|thinking\s+of\s+selling|looking\s+to\s+sell|list\s+my\s+(?:home|house)|what\s+my\s+(?:home|house)\s+is\s+worth|home\s+value)\b/i.test(
      combined
    );
  const mentionsBuying =
    /\b(looking\s+to\s+buy|want\s+to\s+buy|buying\s+a\s+(?:home|house)|pre-?approved|schedule\s+a\s+(?:tour|showing)|see\s+the\s+(?:home|house|property))\b/i.test(
      combined
    );
  const mentionsInvestor =
    /\b(rental\s+property|investment\s+property|cap\s+rate|fix\s+and\s+flip|cash\s+investor|portfolio)\b/i.test(
      combined
    );

  if (mentionsSelling && mentionsBuying) return "Buyer & Seller";
  if (mentionsInvestor) return "Investor";
  if (mentionsSelling) return "Seller";
  if (mentionsBuying) return "Buyer";
  if (explicit === "buyer" && userSpeech.length > 15) return "Buyer";

  // Do NOT guess Buyer if we never reached them or they didn't state intent!
  return null;
}

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const { event, call } = payload;

    if (!call) {
      return NextResponse.json({ received: true });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const meta = call.metadata || {};
    let callLogId: string | null = meta.callLogId || null;
    const sessionId: string | null = meta.sessionId || null;
    let leadId: string | null = meta.leadId || null;
    let tenantId: string | null = meta.tenantId || null;
    const partnerLenderId: string | null = meta.partnerLenderId || null;

    const isInbound =
      call.direction === "inbound" ||
      (!meta.leadId &&
        call.direction !== "outbound" &&
        Boolean(call.from_number));
    const leadPhoneOnCall = formatE164(
      isInbound ? call.from_number : call.to_number
    );
    const dialedLinePhone = formatE164(
      isInbound ? call.to_number : call.from_number
    );

    // Resolve tenant safely in JS via select("*")
    let tenant: any = null;
    if (tenantId) {
      const { data } = await supabase
        .from("tenants")
        .select("*")
        .eq("id", tenantId)
        .maybeSingle();
      tenant = data;
    }

    if (!tenant) {
      const { data: allTenants } = await supabase
        .from("tenants")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(50);

      const list = allTenants || [];
      const dialed10 = dialedLinePhone
        ? dialedLinePhone.replace(/\D/g, "").slice(-10)
        : "";

      if (dialed10) {
        tenant =
          list.find((t: any) =>
            [
              t.mainline_phone_number,
              t.twilio_phone_number,
              t.retell_phone_number,
              t.retell_from_number,
            ]
              .filter(Boolean)
              .some((num: string) =>
                String(num).replace(/\D/g, "").endsWith(dialed10)
              )
          ) || null;
      }

      if (!tenant && call.agent_id) {
        tenant =
          list.find(
            (t: any) =>
              t.retell_inbound_agent_id === call.agent_id ||
              t.retell_agent_id === call.agent_id
          ) || null;
      }

      if (!tenant && list.length > 0) {
        tenant = list[0];
      }

      if (tenant?.id) {
        tenantId = tenant.id;
      }
    }

    const tz = tenant?.timezone || "America/New_York";

    // Check if a call_logs row already exists by retell_call_id
    let existingLog: any = null;
    if (callLogId) {
      const { data } = await supabase
        .from("call_logs")
        .select("id, status, outcome, lead_id")
        .eq("id", callLogId)
        .maybeSingle();
      existingLog = data;
      if (!leadId && data?.lead_id) leadId = data.lead_id;
    } else if (call.call_id) {
      const { data } = await supabase
        .from("call_logs")
        .select("id, status, outcome, lead_id")
        .eq("retell_call_id", call.call_id)
        .maybeSingle();
      if (data) {
        existingLog = data;
        callLogId = data.id;
        if (!leadId && data.lead_id) leadId = data.lead_id;
      }
    }

    // 1. Live state: Call Connected / In Progress
    if (event === "call_started") {
      const nowIso = new Date().toISOString();
      if (callLogId) {
        await supabase
          .from("call_logs")
          .update({
            status: "in_progress",
            summary: isInbound
              ? "Inbound call connected — AI Receptionist live..."
              : "Connected — AI ISA qualifying live...",
            updated_at: nowIso,
          })
          .eq("id", callLogId);
      } else if (tenantId && call.call_id) {
        await supabase.from("call_logs").insert([
          {
            tenant_id: tenantId,
            lead_id: leadId || null,
            retell_call_id: call.call_id,
            phone_dialed: leadPhoneOnCall || call.from_number || "Caller",
            status: "in_progress",
            summary: isInbound
              ? "Inbound call connected — AI Receptionist live..."
              : "Connected — AI ISA qualifying live...",
          },
        ]);
      }

      if (leadId) {
        await supabase
          .from("leads")
          .update({
            last_call_status: "Live on Call",
            last_contacted_at: nowIso,
          })
          .eq("id", leadId);
      }
      return NextResponse.json({ received: true, state: "in_progress" });
    }

    // 2. Post-Call Completion & Analysis
    if (event === "call_analyzed" || event === "call_ended") {
      const disconnectReason = String(call.disconnection_reason || "");
      const isHardDialFailureOrFax =
        /^(dial_failed|invalid_destination|number_unallocated|error_twilio|fax_detected|machine_detected_fax)$/i.test(
          disconnectReason
        );

      if (
        event === "call_ended" &&
        !call.call_analysis &&
        !payload.simulated &&
        !isHardDialFailureOrFax
      ) {
        const nowIso = new Date().toISOString();
        if (callLogId) {
          await supabase
            .from("call_logs")
            .update({
              duration_seconds: Math.round(
                Number(call.duration_ms || 0) / 1000
              ),
              recording_url: call.recording_url || null,
              transcript: call.transcript || null,
              summary: "Call ended — generating AI qualification summary...",
              updated_at: nowIso,
            })
            .eq("id", callLogId);
        }
        if (leadId) {
          await supabase
            .from("leads")
            .update({ last_contacted_at: nowIso })
            .eq("id", leadId);
        }
        return NextResponse.json({ received: true, state: "analyzing" });
      }

      const alreadyProcessed = Boolean(
        existingLog &&
          ["completed", "voicemail", "transferred", "spam", "failed"].includes(
            existingLog.status
          )
      );

      const analysis = call.call_analysis || {};
      const custom = analysis.custom_analysis_data || {};
      const inVoicemail =
        Boolean(analysis.in_voicemail) || custom.status === "voicemail";
      const durationMs = Number(call.duration_ms || 0);
      const durationSec = Math.round(durationMs / 1000);
      const transcript = String(call.transcript || "").trim();
      const summary =
        analysis.call_summary ||
        (isHardDialFailureOrFax
          ? `Undeliverable / Bad Number (${disconnectReason.replace(/_/g, " ")})`
          : inVoicemail
          ? "Reached voicemail — queued SMS follow-up."
          : isInbound
          ? "Inbound AI receptionist call completed."
          : "AI qualification call completed.");

      const combinedSummaryTranscript = `${summary}\n${transcript}`;

      // Detect Fax Machine, Disconnected Number, or Hard Carrier Dial Failure
      const isBadNumberOrFax =
        isHardDialFailureOrFax ||
        BAD_NUMBER_OR_FAX_REGEX.test(combinedSummaryTranscript) ||
        (!isInbound &&
          WRONG_NUMBER_NON_LEAD_REGEX.test(combinedSummaryTranscript));

      // Detect automated robocalls, student-loan/warranty spam, or wrong-number bots
      const isRobocallOrSpam =
        !isBadNumberOrFax &&
        (Boolean(custom.is_spam || custom.is_robocall) ||
          /spam|robocall|telemarket/i.test(
            String(custom.call_outcome || custom.outcome || "")
          ) ||
          ROBOCALL_OR_SPAM_REGEX.test(combinedSummaryTranscript) ||
          (isInbound &&
            WRONG_NUMBER_NON_LEAD_REGEX.test(combinedSummaryTranscript) &&
            !/\b(house|home|property|listing|buying|selling|realtor|real estate)\b/i.test(
              combinedSummaryTranscript
            )));

      const callerAskedToStop =
        !isRobocallOrSpam &&
        !isBadNumberOrFax &&
        VOICE_DNC_REGEX.test(combinedSummaryTranscript);

      const wasTransferredToTeam =
        !isRobocallOrSpam &&
        !isBadNumberOrFax &&
        /transfer/i.test(disconnectReason) &&
        !/lender|pre-approv|loan|financing/i.test(combinedSummaryTranscript);

      const wasTransferredToLender =
        !isRobocallOrSpam &&
        !isBadNumberOrFax &&
        (custom.call_outcome === "Lender Transfer" ||
          custom.outcome === "Lender Transfer" ||
          (/transfer/i.test(disconnectReason) &&
            /lender|pre-approv|loan|financing/i.test(
              combinedSummaryTranscript
            )) ||
          (/lender|pre-approv/i.test(summary) &&
            /transfer|connect|routed/i.test(summary)));

      const userLines = transcript
        .split("\n")
        .filter((l) => /^User:/i.test(l.trim()))
        .map((l) => l.replace(/^User:\s*/i, "").trim())
        .join(" ");

      const isDeadAir =
        !isRobocallOrSpam &&
        !isBadNumberOrFax &&
        !inVoicemail &&
        !wasTransferredToLender &&
        !wasTransferredToTeam &&
        (/inactivity|no_answer|dial_no_answer|dial_busy/i.test(
          disconnectReason
        ) ||
          /\b(user did not respond|caller did not respond|no response from the caller|remained silent|hung up without speaking)\b/i.test(
            summary
          ) ||
          transcript.length < 25 ||
          userLines.length === 0);

      const explicitlyWantsOffer =
        !isRobocallOrSpam &&
        !isBadNumberOrFax &&
        /\b(submit|write|make|place|draft|put in)\s+(an?\s+)?(purchase\s+)?offer\b|\bready to (make|submit|write)\s+(an?\s+)?offer\b/i.test(
          combinedSummaryTranscript
        );

      const requestedOrBookedTour =
        !isRobocallOrSpam &&
        !isBadNumberOrFax &&
        /\b(booked|scheduled|confirmed|set up|agreed to|wants to schedule)\s+(a\s+)?(private\s+)?(tour|showing|appointment)\b|\b(private tour|showing)\?\s*\n*User:\s*(sure|yes|yeah|yep|okay|please|definitely)\b/i.test(
          combinedSummaryTranscript
        );

      const callerIsAgent =
        !isRobocallOrSpam &&
        !isBadNumberOrFax &&
        ((/\b(i'?m a real estate agent|i am a real estate agent|buyer'?s agent|calling for a client|my client|my buyer)\b/i.test(
          `${custom.caller_role || ""} ${custom.lead_role || ""} ${transcript}`
        ) ||
          /\bagent\b/i.test(
            String(custom.caller_role || custom.lead_role || "")
          )) &&
          !/not an agent|looking for myself|calling for myself/i.test(
            transcript
          ));

      const callerDeclinedCallback =
        /\b(no,?\s*i'?m fine|i'?m fine,?\s*thank you|that covers it|no thank you|no callback)\b/i.test(
          transcript
        );

      const isPropertyInquiry =
        !isRobocallOrSpam &&
        !isBadNumberOrFax &&
        isInbound &&
        !isDeadAir &&
        /\b(property|listing|house|home|street|ave|avenue|road|drive|lane|way|court|blvd|details|info)\b/i.test(
          combinedSummaryTranscript
        );

      const rawCustomOutcome = custom.call_outcome || custom.outcome || "";
      const outcome = callerAskedToStop
        ? "Do Not Call (Opt-Out)"
        : isBadNumberOrFax
        ? "Bad Number / Fax"
        : isRobocallOrSpam
        ? "Spam / Robocall"
        : wasTransferredToLender
        ? "Lender Transfer"
        : wasTransferredToTeam
        ? "Warm Transfer"
        : rawCustomOutcome &&
          rawCustomOutcome !== "Offer Ready" &&
          rawCustomOutcome !== "Hot Appointment"
        ? rawCustomOutcome
        : inVoicemail
        ? "Voicemail + SMS"
        : isDeadAir
        ? "Missed / Silent Call"
        : explicitlyWantsOffer
        ? "Offer Ready"
        : callerIsAgent
        ? "Agent Listing Inquiry"
        : requestedOrBookedTour
        ? "Tour Requested"
        : isPropertyInquiry
        ? "Property Inquiry"
        : "Nurture Drip";

      // Ensure ALL scheduled follow-up times land inside 9 AM – 7 PM on a non-holiday!
      const nowMs = Date.now();
      const safeScheduleIn = (offsetMs: number) =>
        getNextAllowedOutreachIso(new Date(nowMs + offsetMs), tz);

      const nextStep =
        outcome === "Do Not Call (Opt-Out)"
          ? {
              label: "Archived / Do Not Call (Requested Removal)",
              channel: "None",
              scheduled_at: null,
              status: "stopped",
            }
          : outcome === "Bad Number / Fax"
          ? {
              label: "Archived / DNC (Undeliverable / Fax / Disconnected)",
              channel: "None",
              scheduled_at: null,
              status: "stopped",
            }
          : outcome === "Spam / Robocall"
          ? {
              label: "Blocked — Robocall / Spam (No Follow-Up)",
              channel: "None",
              scheduled_at: null,
              status: "stopped",
            }
          : outcome === "Warm Transfer"
          ? {
              label: "Transferred Live to Client Concierge",
              channel: "Call",
              scheduled_at: null,
              status: "completed",
            }
          : outcome === "Agent Listing Inquiry"
          ? callerDeclinedCallback
            ? {
                label: "Answered on Call (No Callback Needed)",
                channel: "None",
                scheduled_at: null,
                status: "completed",
              }
            : {
                label: "Concierge Follow-Up with Agent",
                channel: "Call",
                scheduled_at: safeScheduleIn(30 * 60 * 1000),
                status: "scheduled",
              }
          : outcome === "Tour Requested" || outcome === "Hot Appointment"
          ? {
              label: "Confirm Showing Slot with Lead",
              channel: "Agent",
              scheduled_at: safeScheduleIn(15 * 60 * 1000),
              status: "scheduled",
            }
          : outcome === "Offer Ready"
          ? {
              label: "Send OperDeal Offer Package",
              channel: "Agent",
              scheduled_at: safeScheduleIn(2 * 60 * 60 * 1000),
              status: "scheduled",
            }
          : outcome === "Lender Transfer"
          ? {
              label: "Follow Up on Pre-Approval",
              channel: "SMS",
              scheduled_at: safeScheduleIn(24 * 60 * 60 * 1000),
              status: "scheduled",
            }
          : outcome === "Voicemail + SMS"
          ? {
              label: "AI Follow-Up Call & SMS Check-In",
              channel: "SMS",
              scheduled_at: safeScheduleIn(24 * 60 * 60 * 1000),
              status: "scheduled",
            }
          : outcome === "Missed / Silent Call"
          ? {
              label: "AI Conversion SMS Follow-Up",
              channel: "SMS",
              scheduled_at: safeScheduleIn(24 * 60 * 60 * 1000),
              status: "scheduled",
            }
          : outcome === "Property Inquiry"
          ? {
              label: "Concierge Follow-Up Call / Text",
              channel: "SMS",
              scheduled_at: safeScheduleIn(30 * 60 * 1000),
              status: "scheduled",
            }
          : {
              label: "AI Nurture SMS Check-In",
              channel: "SMS",
              scheduled_at: safeScheduleIn(24 * 60 * 60 * 1000),
              status: "scheduled",
            };

      const finalCallStatus = isRobocallOrSpam
        ? "spam"
        : isBadNumberOrFax
        ? "failed"
        : inVoicemail
        ? "voicemail"
        : outcome === "Lender Transfer" || outcome === "Warm Transfer"
        ? "transferred"
        : "completed";

      const extractedCallerName = isRobocallOrSpam
        ? ""
        : cleanName(custom.caller_name || custom.full_name || custom.name) ||
          extractCallerNameFromTranscript(transcript, summary);

      const extractedAddress = isRobocallOrSpam
        ? ""
        : cleanLocation(
            custom.property_address ||
              custom.location ||
              extractAddressFromTranscript(transcript, summary)
          );

      const confirmedRole = inferConfirmedRoleFromCall(
        custom,
        transcript,
        summary
      );

      // Handle Robocall / Spam cleanly
      if (isRobocallOrSpam) {
        if (tenantId && leadPhoneOnCall) {
          const digits10 = leadPhoneOnCall.replace(/\D/g, "").slice(-10);
          const { data: existingSpamLead } = await supabase
            .from("leads")
            .select("id, notes, qualification_data")
            .eq("tenant_id", tenantId)
            .or(`phone.eq.${leadPhoneOnCall},phone.ilike.%${digits10}`)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (existingSpamLead?.id) {
            leadId = existingSpamLead.id;
            const nowIso = new Date().toISOString();
            const stamp = new Date().toLocaleString("en-US", {
              timeZone: tz,
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            });
            const spamNote = `[${stamp} • AUTO-BLOCKED ROBOCALL / SPAM] Removed from nurture drip & moved to Archived / DNC. (${summary})`;

            await supabase
              .from("leads")
              .update({
                status: "Archived / DNC",
                tag: "Spam / Robocall",
                outreach_track: "paused",
                opted_out: true,
                sms_opted_out: true,
                opted_out_at: nowIso,
                opt_out_channel: "AI Spam Filter",
                opt_out_reason: "Automated robocall / spam detected",
                qualification_score: 0,
                intent_score: 0,
                last_call_status: "Spam / Robocall",
                last_call_summary: summary,
                last_activity_label: "Archived / DNC: Spam / Robocall",
                last_activity_at: nowIso,
                qualification_data: {
                  ...(existingSpamLead.qualification_data || {}),
                  dnc: true,
                  dnc_reason: "Automated robocall / spam detected",
                  is_spam_robocall: true,
                  ai_paused: true,
                  routing_lane: "ARCHIVED_DNC",
                  next_step: nextStep,
                  summary,
                },
                notes: [spamNote, existingSpamLead.notes || ""]
                  .filter(Boolean)
                  .join("\n"),
              })
              .eq("id", existingSpamLead.id);
          }
        }
      }

      // Resolve existing lead (including for Bad Number / Fax or Opt-Out so we archive it out of Nurture!)
      let lead: any = null;
      if (!callerIsAgent && !isRobocallOrSpam) {
        if (leadId) {
          const { data } = await supabase
            .from("leads")
            .select("*")
            .eq("id", leadId)
            .maybeSingle();
          lead = data;
        }

        if (!lead && tenantId && leadPhoneOnCall) {
          const digits10 = leadPhoneOnCall.replace(/\D/g, "").slice(-10);
          const { data: matchedLeads } = await supabase
            .from("leads")
            .select("*")
            .eq("tenant_id", tenantId)
            .or(`phone.eq.${leadPhoneOnCall},phone.ilike.%${digits10}`)
            .order("created_at", { ascending: false })
            .limit(1);

          if (matchedLeads && matchedLeads.length > 0) {
            lead = matchedLeads[0];
            leadId = lead.id;
          }
        }

        if (!lead && tenantId && isInbound && !isBadNumberOrFax) {
          const displayCallerName =
            extractedCallerName ||
            (leadPhoneOnCall
              ? `Inbound Caller (${leadPhoneOnCall})`
              : "Inbound Caller");

          const parsedBudget =
            Number(String(custom.budget || "").replace(/[^0-9]/g, "")) || 0;

          const initialScore = callerAskedToStop
            ? 0
            : outcome === "Tour Requested" ||
              outcome === "Hot Appointment" ||
              outcome === "Offer Ready"
            ? 88
            : outcome === "Property Inquiry" ||
              outcome === "Lender Transfer" ||
              outcome === "Warm Transfer"
            ? 75
            : 60;

          const initialStage = callerAskedToStop
            ? "Archived / DNC"
            : outcome === "Offer Ready"
            ? "Active Offers"
            : outcome === "Tour Requested" || outcome === "Hot Appointment"
            ? "Property Tours"
            : "Contacted";

          // Default unconfirmed inbound callers to "Unclassified" instead of dumping everyone into "Buyer"
          const resolvedRole = confirmedRole || "Unclassified";

          const baseLeadPayload: Record<string, any> = {
            tenant_id: tenantId,
            full_name: displayCallerName,
            phone: leadPhoneOnCall || null,
            email: custom.email || null,
            location: extractedAddress || null,
            estimated_value: parsedBudget,
            lead_role: resolvedRole,
            status: initialStage,
            tag: callerAskedToStop ? "Do Not Call" : "Inbound Call",
            source: "AI Inbound Call",
            added_via: "AI Inbound Call",
            qualification_score: initialScore,
            intent_score: initialScore,
            last_contacted_at: new Date().toISOString(),
          };

          let { data: createdLead, error: createErr } = await supabase
            .from("leads")
            .insert([baseLeadPayload])
            .select()
            .single();

          if (createErr && !createdLead) {
            const minimalRetry = await supabase
              .from("leads")
              .insert([
                {
                  tenant_id: tenantId,
                  full_name: displayCallerName,
                  phone: leadPhoneOnCall || null,
                  status: initialStage,
                  tag: callerAskedToStop ? "Do Not Call" : "Inbound Call",
                },
              ])
              .select()
              .single();
            createdLead = minimalRetry.data;
          }

          if (createdLead) {
            lead = createdLead;
            leadId = createdLead.id;
          }
        }
      } else if (
        callerIsAgent &&
        !isRobocallOrSpam &&
        tenantId &&
        isInbound &&
        leadPhoneOnCall
      ) {
        const digits10 = leadPhoneOnCall.replace(/\D/g, "").slice(-10);
        const { data: existingAgent } = await supabase
          .from("leads")
          .select("id, notes, qualification_data")
          .eq("tenant_id", tenantId)
          .or(`phone.eq.${leadPhoneOnCall},phone.ilike.%${digits10}`)
          .limit(1)
          .maybeSingle();

        const agentDisplay =
          extractedCallerName || `Buyer's Agent (${leadPhoneOnCall})`;
        const stamp = new Date().toLocaleString("en-US", {
          timeZone: tz,
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
        const agentNote = `[${stamp} • Buyer's Agent Inquiry] ${summary}`;
        const agentQual = {
          ...(existingAgent?.qualification_data || {}),
          is_cobroke_agent: true,
          ai_paused: true,
          next_step: nextStep,
        };

        if (existingAgent?.id) {
          await supabase
            .from("leads")
            .update({
              ...(extractedCallerName
                ? { full_name: extractedCallerName }
                : {}),
              lead_role: "Buyer's Agent",
              status: "Co-Broke / Agent",
              tag: "Buyer's Agent",
              ...(extractedAddress ? { location: extractedAddress } : {}),
              outreach_track: "paused",
              qualification_data: agentQual,
              last_contacted_at: new Date().toISOString(),
              last_activity_label: "Buyer's Agent Inquiry",
              last_activity_at: new Date().toISOString(),
              notes: [agentNote, existingAgent.notes || ""]
                .filter(Boolean)
                .join("\n"),
            })
            .eq("id", existingAgent.id);
        } else {
          await supabase.from("leads").insert([
            {
              tenant_id: tenantId,
              full_name: agentDisplay,
              phone: leadPhoneOnCall,
              location: extractedAddress || null,
              lead_role: "Buyer's Agent",
              status: "Co-Broke / Agent",
              tag: "Buyer's Agent",
              source: "AI Inbound Call",
              added_via: "Buyer's Agent Call",
              outreach_track: "paused",
              qualification_data: agentQual,
              last_contacted_at: new Date().toISOString(),
              last_activity_label: "Buyer's Agent Inquiry",
              last_activity_at: new Date().toISOString(),
              notes: agentNote,
            },
          ]);
        }
        leadId = null;
      }

      // Upsert / update call_logs row
      if (callLogId) {
        await supabase
          .from("call_logs")
          .update({
            lead_id: callerIsAgent
              ? null
              : leadId || existingLog?.lead_id || null,
            retell_call_id: call.call_id || null,
            status: finalCallStatus,
            outcome,
            duration_seconds: durationSec,
            transcript,
            summary,
            recording_url: call.recording_url || null,
            extracted_data: {
              ...custom,
              caller_name: extractedCallerName || custom.caller_name || null,
              confirmed_role: confirmedRole,
              is_cobroke_agent: callerIsAgent,
              is_spam_robocall: isRobocallOrSpam,
              is_bad_number: isBadNumberOrFax,
              dnc_requested: callerAskedToStop,
              next_step: nextStep,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", callLogId);
      } else if (tenantId) {
        const { data: insertedLog } = await supabase
          .from("call_logs")
          .insert([
            {
              tenant_id: tenantId,
              lead_id: callerIsAgent ? null : leadId || null,
              retell_call_id: call.call_id || null,
              phone_dialed: leadPhoneOnCall || call.from_number || "Caller",
              status: finalCallStatus,
              outcome,
              duration_seconds: durationSec,
              transcript,
              summary,
              recording_url: call.recording_url || null,
              extracted_data: {
                ...custom,
                caller_name: extractedCallerName || custom.caller_name || null,
                confirmed_role: confirmedRole,
                is_cobroke_agent: callerIsAgent,
                is_spam_robocall: isRobocallOrSpam,
                is_bad_number: isBadNumberOrFax,
                dnc_requested: callerAskedToStop,
                next_step: nextStep,
              },
            },
          ])
          .select("id")
          .single();
        if (insertedLog?.id) callLogId = insertedLog.id;
      }

      // Increment Partner Lender referrals_count
      if (!alreadyProcessed && outcome === "Lender Transfer" && tenantId) {
        let targetLender: any = null;
        if (partnerLenderId) {
          const { data } = await supabase
            .from("partner_lenders")
            .select("id, referrals_count")
            .eq("id", partnerLenderId)
            .maybeSingle();
          targetLender = data;
        }
        if (!targetLender) {
          const { data } = await supabase
            .from("partner_lenders")
            .select("id, referrals_count")
            .eq("tenant_id", tenantId)
            .eq("is_active", true)
            .order("referrals_count", { ascending: true })
            .limit(1)
            .maybeSingle();
          targetLender = data;
        }
        if (targetLender?.id) {
          await supabase
            .from("partner_lenders")
            .update({
              referrals_count: Number(targetLender.referrals_count || 0) + 1,
            })
            .eq("id", targetLender.id);
        }
      }

      // Real-Time Voice Billing (Master Account only)
      if (
        !alreadyProcessed &&
        !payload.simulated &&
        tenant &&
        !tenant.retell_api_key &&
        durationMs > 0
      ) {
        const billedMinutes = Math.max(1, Math.ceil(durationMs / 60000));
        const remainingIncluded = Math.max(
          0,
          (tenant.included_voice_minutes ?? 150) -
            (tenant.used_voice_minutes ?? 0)
        );
        const minutesFromIncluded = Math.min(billedMinutes, remainingIncluded);
        const overageMinutes = billedMinutes - minutesFromIncluded;
        const overageCostCents = overageMinutes * 30;

        await supabase
          .from("tenants")
          .update({
            used_voice_minutes:
              (tenant.used_voice_minutes ?? 0) + minutesFromIncluded,
            voice_credits_cents: Math.max(
              0,
              (tenant.voice_credits_cents ?? 0) - overageCostCents
            ),
          })
          .eq("id", tenant.id);
      }

      // Update Lead Profile (Handles real leads, Voice Opt-Outs, AND Bad Number / Fax auto-archiving!)
      if (lead && leadId && !callerIsAgent && !isRobocallOrSpam) {
        const nowIso = new Date().toISOString();
        const canTextRightNow = canContactLeadNow(new Date(), tz).allowed;
        const fromPhone =
          formatE164(
            tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER
          ) || "";
        const toLeadPhone = formatE164(lead.phone) || "";
        const agentName = String(tenant?.agent_name || "").trim();
        const brokerageName = String(
          tenant?.brokerage || tenant?.name || "our real estate team"
        ).trim();
        const assistantName = String(
          tenant?.ai_assistant_name || "Alex"
        ).trim();
        const humanIntro = agentName
          ? `this is ${assistantName} with ${agentName}'s team at ${brokerageName}`
          : `this is ${assistantName} over at ${brokerageName}`;

        const rawLeadName = String(lead.full_name || lead.name || "").trim();
        const isGenericLeadName = /^(sms lead|inbound caller)/i.test(
          rawLeadName
        );
        const updatedFullName =
          isGenericLeadName && extractedCallerName
            ? extractedCallerName
            : lead.full_name;

        const firstName =
          !rawLeadName || isGenericLeadName
            ? extractedCallerName?.split(" ")[0] || "there"
            : rawLeadName.split(" ")[0];

        const shouldArchiveToDnc = callerAskedToStop || isBadNumberOrFax;
        const dncReasonText = callerAskedToStop
          ? "Lead requested Do Not Call / opt-out during phone call"
          : isBadNumberOrFax
          ? `Undeliverable / Fax / Disconnected Number (${
              disconnectReason || summary
            })`
          : "";

        const callTextForFulfillment = `${summary}\n${transcript}`;
        const fulfillment =
          !inVoicemail &&
          !isDeadAir &&
          !shouldArchiveToDnc &&
          !alreadyProcessed
            ? await runAutonomousFulfillment({
                supabase,
                tenant,
                lead,
                messageText: callTextForFulfillment,
              })
            : null;

        const hasCriteria = Boolean(
          fulfillment?.criteria &&
            (fulfillment.criteria.zipCode ||
              fulfillment.criteria.city ||
              fulfillment.criteria.address ||
              fulfillment.criteria.minBeds ||
              fulfillment.criteria.maxPrice)
        );

        const prevQual = lead.qualification_data || {};
        const nextQual = {
          ...prevQual,
          ...(confirmedRole
            ? { lead_role_confirmed: true, asset_type: confirmedRole }
            : {}),
          ...(extractedAddress ? { location: extractedAddress } : {}),
          ...(custom.budget ? { budget: custom.budget } : {}),
          ...(custom.financing_status
            ? { financing_status: custom.financing_status }
            : {}),
          ...(custom.timeline ? { timeline: custom.timeline } : {}),
          ...(hasCriteria
            ? {
                saved_search: {
                  ...(prevQual.saved_search || {}),
                  ...fulfillment?.criteria,
                  updated_at: nowIso,
                },
              }
            : {}),
          ...(shouldArchiveToDnc
            ? {
                dnc: true,
                dnc_reason: dncReasonText,
                dnc_at: nowIso,
                ai_paused: true,
                revival_queue: {
                  sms_status: "stopped",
                  email_status: "stopped",
                },
              }
            : {}),
          routing_lane: shouldArchiveToDnc
            ? "ARCHIVED_DNC"
            : outcome === "Offer Ready"
            ? "OPERDEAL_OFFER"
            : outcome === "Tour Requested" ||
              outcome === "Hot Appointment" ||
              outcome === "Warm Transfer" ||
              fulfillment?.shouldEscalateAgent
            ? "HUMAN_CALL_NOW"
            : outcome === "Lender Transfer"
            ? "LENDER_WARM_TRANSFER"
            : "NURTURE_DRIP",
          next_step: nextStep,
          routing_reason: summary,
          summary,
        };

        let nextScore = shouldArchiveToDnc
          ? 0
          : Number(lead.qualification_score ?? lead.intent_score ?? 50);
        if (!shouldArchiveToDnc) {
          if (
            outcome === "Tour Requested" ||
            outcome === "Hot Appointment" ||
            outcome === "Offer Ready"
          ) {
            nextScore = Math.max(nextScore, 88);
          } else if (
            outcome === "Lender Transfer" ||
            outcome === "Warm Transfer" ||
            outcome === "Property Inquiry"
          ) {
            nextScore = Math.max(nextScore, 75);
          } else if (!inVoicemail && !isDeadAir) {
            nextScore = Math.max(nextScore, 60);
          }
        }

        let nextStage = lead.status || "New Leads";
        if (shouldArchiveToDnc) {
          nextStage = "Archived / DNC";
        } else if (outcome === "Offer Ready" && nextStage !== "Closed Deals") {
          nextStage = "Active Offers";
        } else if (
          (outcome === "Tour Requested" ||
            outcome === "Hot Appointment" ||
            fulfillment?.escalationReason === "APPOINTMENT_SET") &&
          (nextStage === "New Leads" || nextStage === "Contacted")
        ) {
          nextStage = "Property Tours";
        } else if (nextStage === "New Leads") {
          nextStage = "Contacted";
        }

        const prevHistory = Array.isArray(lead.conversation_history)
          ? lead.conversation_history
          : [];
        const callLabel = isInbound ? "Inbound AI Call" : "AI Call";

        const nextHistory = [
          ...prevHistory,
          {
            role: "assistant",
            content: `[${callLabel} - ${outcome}] ${summary}`,
            timestamp: nowIso,
          },
        ];

        // Stop any active workflow enrollments immediately if moved to DNC
        if (shouldArchiveToDnc) {
          await supabase
            .from("workflow_enrollments")
            .update({ status: "stopped", updated_at: nowIso })
            .eq("lead_id", leadId)
            .eq("status", "active");
        }

        // A) Autonomous Post-Call SMS Delivery (Only if allowed hours & NOT DNC/Bad Number)
        if (
          !alreadyProcessed &&
          !shouldArchiveToDnc &&
          canTextRightNow &&
          !payload.simulated &&
          tenant?.automation_enabled !== false &&
          fulfillment?.handledAutonomously &&
          fulfillment.reply &&
          ["VALUATION", "SOLD_COMPS", "ACTIVE_LISTINGS"].includes(
            fulfillment.intent
          ) &&
          !lead.sms_opted_out &&
          !lead.opted_out &&
          toLeadPhone &&
          fromPhone
        ) {
          const personalizedReply = `Hi ${firstName}, ${humanIntro}! ${fulfillment.reply}`;
          const sent = await sendTwilioSms({
            to: toLeadPhone,
            from: fromPhone,
            body: `${personalizedReply}\n\n(Reply STOP to opt out)`,
          });

          if (sent) {
            nextHistory.push({
              role: "assistant",
              content: personalizedReply,
              timestamp: nowIso,
            });
            await supabase.from("lead_messages").insert([
              {
                lead_id: leadId,
                direction: "OUTBOUND",
                body: `[Post-Call Auto-Fulfillment] ${personalizedReply}`,
              },
            ]);
          }
        }

        const resolvedLocation =
          extractedAddress ||
          cleanLocation(
            fulfillment?.criteria.address ||
              fulfillment?.criteria.city ||
              fulfillment?.criteria.zipCode
          ) ||
          lead.location;

        const parsedBudget =
          Number(String(custom.budget || "").replace(/[^0-9]/g, "")) ||
          fulfillment?.criteria.maxPrice ||
          lead.estimated_value ||
          0;

        const stamp = new Date().toLocaleString("en-US", {
          timeZone: tz,
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });

        const newCallNoteLine = callerAskedToStop
          ? `[${stamp} • DO NOT CALL (Voice Opt-Out)] Lead asked not to be contacted — moved to Archived / DNC. (${summary})`
          : isBadNumberOrFax
          ? `[${stamp} • UNDELIVERABLE / BAD NUMBER] Call failed or reached fax/disconnected tone — moved to Archived / DNC. (${summary})`
          : `[${stamp} • ${callLabel} (${outcome})] ${summary}`;

        const combinedNotes = [newCallNoteLine, lead.notes || ""]
          .filter(Boolean)
          .join("\n");

        const dncTag = callerAskedToStop
          ? "Do Not Call"
          : isBadNumberOrFax
          ? "Bad Number / Fax"
          : confirmedRole || lead.tag;

        const finalActivityLabel = callerAskedToStop
          ? "Archived / DNC: Voice Opt-Out"
          : isBadNumberOrFax
          ? "Archived / DNC: Bad Number / Fax"
          : `${callLabel}: ${outcome}`;

        const leadUpdatePayload: Record<string, any> = {
          full_name: updatedFullName,
          status: nextStage,
          tag: dncTag,
          location: resolvedLocation,
          ...(parsedBudget ? { estimated_value: parsedBudget } : {}),
          ...(confirmedRole ? { lead_role: confirmedRole } : {}),
          qualification_score: nextScore,
          intent_score: nextScore,
          qualification_data: nextQual,
          last_call_status: outcome,
          last_call_summary: summary,
          last_called_at: nowIso,
          last_contacted_at: nowIso,
          last_activity_label: finalActivityLabel,
          last_activity_at: nowIso,
          ...(shouldArchiveToDnc
            ? {
                opted_out: true,
                sms_opted_out: true,
                opted_out_at: nowIso,
                opt_out_channel: callerAskedToStop
                  ? "Voice Call"
                  : "Carrier / Line Check",
                opt_out_reason: dncReasonText,
                outreach_track: "paused",
              }
            : {}),
          notes: combinedNotes,
          conversation_history: nextHistory,
        };

        const { error: leadUpdateErr } = await supabase
          .from("leads")
          .update(leadUpdatePayload)
          .eq("id", leadId);

        if (leadUpdateErr) {
          await supabase
            .from("leads")
            .update({
              full_name: updatedFullName,
              status: nextStage,
              tag: dncTag,
              location: resolvedLocation,
              ...(parsedBudget ? { estimated_value: parsedBudget } : {}),
              qualification_score: nextScore,
              qualification_data: nextQual,
              ...(shouldArchiveToDnc ? { sms_opted_out: true } : {}),
              notes: combinedNotes,
              conversation_history: nextHistory,
              last_contacted_at: nowIso,
            })
            .eq("id", leadId);
        }

        // B1) Outbound Voicemail Auto-SMS Fallback (Only within Business Hours & non-holiday!)
        let voicemailSmsSent = false;
        if (
          !alreadyProcessed &&
          !shouldArchiveToDnc &&
          canTextRightNow &&
          !isInbound &&
          inVoicemail &&
          !payload.simulated &&
          tenant?.automation_enabled !== false &&
          !lead.sms_opted_out &&
          !lead.opted_out &&
          toLeadPhone &&
          fromPhone
        ) {
          const areaHint = resolvedLocation ? ` around ${resolvedLocation}` : "";
          const followUpSms = `Hi ${firstName}! ${
            humanIntro.charAt(0).toUpperCase() + humanIntro.slice(1)
          }. I just left you a quick voicemail${
            agentName ? ` for ${agentName}` : ""
          } — are you thinking about buying, selling, or staying put${areaHint} this year? (Reply STOP to opt out)`;

          voicemailSmsSent = await sendTwilioSms({
            to: toLeadPhone,
            from: fromPhone,
            body: followUpSms,
          });

          if (voicemailSmsSent) {
            await supabase.from("lead_messages").insert([
              {
                lead_id: leadId,
                direction: "OUTBOUND",
                body: `[Voicemail Auto-SMS] ${followUpSms}`,
              },
            ]);
          }
        }

        // B2) Inbound Silent / Missed Call Instant Conversion SMS (Only within Business Hours)
        if (
          !alreadyProcessed &&
          !shouldArchiveToDnc &&
          canTextRightNow &&
          isInbound &&
          isDeadAir &&
          !payload.simulated &&
          tenant?.automation_enabled !== false &&
          !lead.sms_opted_out &&
          !lead.opted_out &&
          toLeadPhone &&
          fromPhone
        ) {
          const missedCallSms = `Hi there! ${
            humanIntro.charAt(0).toUpperCase() + humanIntro.slice(1)
          }. Sorry we didn't catch you clearly when you just called in! Were you calling about one of our properties for sale, or looking to buy or sell in the area? Feel free to text me right here! (Reply STOP to opt out)`;

          const sent = await sendTwilioSms({
            to: toLeadPhone,
            from: fromPhone,
            body: missedCallSms,
          });

          if (sent) {
            await supabase.from("lead_messages").insert([
              {
                lead_id: leadId,
                direction: "OUTBOUND",
                body: `[Inbound Missed-Audio Auto-SMS] ${missedCallSms}`,
              },
            ]);
          }
        }

        // C) Strict Agent Escalation
        if (!alreadyProcessed && !shouldArchiveToDnc && tenant) {
          const escalationReason =
            fulfillment?.escalationReason ||
            (outcome === "Tour Requested" || outcome === "Hot Appointment"
              ? "APPOINTMENT_SET"
              : undefined);

          if (escalationReason) {
            await escalateToAgentOnlyWhenNeeded({
              supabase,
              tenant,
              lead: {
                ...lead,
                status: nextStage,
                qualification_data: nextQual,
              },
              reason: escalationReason,
              detail: summary,
              channel: "Voice Call",
            });
          } else if (outcome === "Offer Ready" && tenantId) {
            const { data: existingTask } = await supabase
              .from("tasks")
              .select("id")
              .eq("tenant_id", tenantId)
              .eq("lead_id", leadId)
              .eq("task_type", "OperDeal Handoff")
              .eq("completed", false)
              .maybeSingle();

            if (!existingTask) {
              await supabase.from("tasks").insert([
                {
                  tenant_id: tenantId,
                  lead_id: leadId,
                  title: `OperDeal Offer Package: ${
                    updatedFullName || "Lead"
                  } - ${summary.slice(0, 80)}`,
                  task_type: "OperDeal Handoff",
                  priority: "High",
                  due_date: safeScheduleIn(2 * 60 * 60 * 1000),
                  assigned_to_email:
                    meta.userEmail ||
                    lead.assigned_agent_email ||
                    tenant?.agent_alert_email ||
                    null,
                  created_by_email: "ai-call-center@operreach.com",
                  is_clearclose_handoff: true,
                  completed: false,
                },
              ]);
            }
          }
        }
      }

      // 3. Roll up Session Progress (Outbound Dialer Sessions)
      if (sessionId) {
        const { data: allLogs } = await supabase
          .from("call_logs")
          .select("status, outcome")
          .eq("session_id", sessionId);

        if (allLogs && allLogs.length > 0) {
          const finishedStatuses = new Set([
            "completed",
            "voicemail",
            "transferred",
            "spam",
            "failed",
          ]);
          const completedCalls = allLogs.filter((l) =>
            finishedStatuses.has(l.status)
          ).length;
          const connectedCount = allLogs.filter(
            (l) => l.status === "completed" || l.status === "transferred"
          ).length;
          const voicemailCount = allLogs.filter(
            (l) => l.status === "voicemail"
          ).length;
          const hotHandoffsCount = allLogs.filter(
            (l) =>
              l.outcome === "Tour Requested" ||
              l.outcome === "Hot Appointment" ||
              l.outcome === "Offer Ready" ||
              l.outcome === "Lender Transfer" ||
              l.outcome === "Warm Transfer"
          ).length;

          const { data: currentSess } = await supabase
            .from("call_sessions")
            .select("total_leads, lead_ids")
            .eq("id", sessionId)
            .maybeSingle();

          const remainingQueuedWaves = Array.isArray(currentSess?.lead_ids)
            ? currentSess.lead_ids.length
            : 0;
          const isDone =
            remainingQueuedWaves === 0 && completedCalls >= allLogs.length;

          const { data: updatedSession } = await supabase
            .from("call_sessions")
            .update({
              completed_calls: completedCalls,
              connected_count: connectedCount,
              voicemail_count: voicemailCount,
              sms_sent_count: voicemailCount,
              hot_handoffs_count: hotHandoffsCount,
              status: isDone ? "completed" : "running",
              completed_at: isDone ? new Date().toISOString() : null,
            })
            .eq("id", sessionId)
            .select()
            .single();

          if (isDone && updatedSession && !updatedSession.summary_notified) {
            await supabase
              .from("call_sessions")
              .update({ summary_notified: true })
              .eq("id", sessionId);

            const agentEmail = meta.userEmail || tenant?.agent_alert_email || "";
            if (agentEmail && process.env.RESEND_API_KEY) {
              await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  from:
                    process.env.RESEND_FROM_EMAIL ||
                    "OperReach Call Center <concierge@operreach.com>",
                  to: [agentEmail],
                  subject: `AI Dialer Session Complete: ${hotHandoffsCount} Hot Handoffs (${updatedSession.name})`,
                  html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;">
                    <h2 style="margin-bottom:8px;">AI Call Center Session Complete</h2>
                    <p style="color:#4b5563;font-size:14px;">Session: <strong>${updatedSession.name}</strong></p>
                    <ul style="line-height:1.8;font-size:14px;">
                      <li><strong>Total Leads Dialed:</strong> ${allLogs.length}</li>
                      <li><strong>Live Conversations:</strong> ${connectedCount}</li>
                      <li><strong>Voicemails Left:</strong> ${voicemailCount}</li>
                      <li><strong>Hot Handoffs / Transfers:</strong> ${hotHandoffsCount}</li>
                    </ul>
                    <p style="font-size:13px;color:#6b7280;">Open OperReach &rarr; AI Call Center or Tasks to review transcripts and jump on your appointments.</p>
                  </div>`,
                }),
              }).catch(() => null);
            }
          }
        }
      }

      return NextResponse.json({
        received: true,
        outcome,
        leadId,
        callLogId,
        tenantId,
      });
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Call webhook error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

function cleanName(val: unknown): string {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || /^(unknown|caller|n\/a|none|prospect|inbound caller)/i.test(s)) {
    return "";
  }
  return s;
}

function extractCallerNameFromTranscript(
  transcript: string,
  summary: string
): string {
  if (transcript) {
    const lines = transcript
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    for (let i = 0; i < lines.length - 1; i++) {
      if (
        /^Agent:/i.test(lines[i]) &&
        /\b(full name|your name|who am i speaking with|who do i have the pleasure)\b/i.test(
          lines[i]
        ) &&
        /^User:/i.test(lines[i + 1])
      ) {
        const rawReply = lines[i + 1]
          .replace(/^User:\s*/i, "")
          .replace(
            /^(uh+|um+|yeah|yes|sure|it'?s|this is|my name is|i'?m|i am)\s+/i,
            ""
          )
          .replace(/^(it'?s|this is|my name is|i'?m|i am)\s+/i, "")
          .split(/[.,!?]/)[0]
          .trim();

        const words = rawReply.split(/\s+/).filter(Boolean);
        if (
          words.length >= 1 &&
          words.length <= 4 &&
          words.every((w) => /^[A-Za-z'-]{2,}$/.test(w)) &&
          !/^(yes|no|sure|okay|calling|about|buy|sell|buyer|seller)$/i.test(
            words[0]
          )
        ) {
          return words
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(" ");
        }
      }
    }
  }

  if (summary) {
    const summaryMatch = summary.match(
      /\b(?:caller|user|buyer|seller|agent)\s+([A-Z][a-z]+\s+[A-Z][a-z]+)\b/
    );
    if (summaryMatch?.[1]) {
      return summaryMatch[1].trim();
    }
  }

  return "";
}

function extractAddressFromTranscript(
  transcript: string,
  summary: string
): string {
  const combined = `${transcript}\n${summary}`;
  const addrMatch = combined.match(
    /\b(\d{1,6}\s+[A-Za-z0-9.\s]{2,35}?\s+(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Boulevard|Blvd|Way|Circle|Cir|Place|Pl|Trail|Trl|Parkway|Pkwy))\b/i
  );
  return addrMatch?.[1]?.trim() || "";
}

function cleanLocation(val: unknown): string {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s) return "";
  return s.split(/[.\n]/)[0].trim().slice(0, 80);
}