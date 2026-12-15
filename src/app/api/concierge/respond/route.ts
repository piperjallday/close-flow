import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

type RoutingLane =
  | "AI_SMS_QUALIFY"
  | "LENDER_WARM_TRANSFER"
  | "NURTURE_DRIP"
  | "HUMAN_CALL_NOW"
  | "OPERDEAL_OFFER";

function isPlaceholder(val?: string | null): boolean {
  const clean = (val || "").trim().toLowerCase();
  return (
    !clean ||
    clean === "unknown" ||
    clean === "n/a" ||
    clean === "none" ||
    clean === "tbd" ||
    clean === "pending" ||
    clean === "pending..."
  );
}

function cleanExtractedLocation(raw: string): string {
  return raw
    .replace(/\b(seller|buyer|new|lead|contacted|unclassified)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function extractKnownLocation(lead: any, userTranscript: string): string {
  const savedLoc =
    lead?.qualification_data?.location ||
    lead?.qualification_data?.propertyAddress ||
    lead?.property_address ||
    lead?.location;
  if (!isPlaceholder(savedLoc) && String(savedLoc).trim().length > 2) {
    return cleanExtractedLocation(String(savedLoc));
  }

  // Search user messages first so notes/tags like "Seller" don't pollute the address
  const addressMatch =
    userTranscript.match(
      /\b\d{1,6}\s+[A-Za-z0-9.\-'\s]{2,40}\b(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Boulevard|Way|Pl|Place|Cir|Circle|Ter|Terrace|Pkwy|Parkway)\b(?:,?\s*[A-Za-z]{2,20}(?:\s+[A-Za-z]{2,20})?(?:,?\s*[A-Z]{2})?(?:\s*\d{5})?)?/i
    ) ||
    userTranscript.match(
      /\b(?:in|around|near)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2})\b/
    );

  if (addressMatch) {
    return cleanExtractedLocation(addressMatch[1] || addressMatch[0]);
  }
  return "";
}

function extractKnownBudget(lead: any, transcript: string): string {
  const saved = lead?.qualification_data?.budget || lead?.price_range;
  if (!isPlaceholder(saved)) return String(saved).trim();
  if (lead?.estimated_value && Number(lead.estimated_value) > 0) {
    return `$${Number(lead.estimated_value).toLocaleString()}`;
  }

  const match = transcript.match(
    /(?:\$|under\s+|around\s+|up\s+to\s+|budget\s+(?:is|of)\s+)?\b(\d{2,3}(?:,\d{3})+|\d+(?:\.\d+)?\s*(?:k|m|million))\b/i
  );
  if (!match) return "";
  const raw = match[0].trim();
  return raw.startsWith("$")
    ? raw
    : `$${raw.replace(/^(under|around|up to|budget is|budget of)\s+/i, "")}`;
}

function extractKnownFinancing(lead: any, transcript: string): string {
  const saved =
    lead?.qualification_data?.financing_status ||
    lead?.financing_status ||
    lead?.financing;
  if (!isPlaceholder(saved)) return String(saved).trim();

  const lower = transcript.toLowerCase();
  if (/cash buyer|all cash|paying cash|\bcash\b/.test(lower)) return "Cash";
  if (
    /not pre-approv|no lender|need a lender|need pre-approval|haven't talked to a lender|havent talked to a lender|not yet pre/.test(
      lower
    )
  ) {
    return "Needs Pre-Approval";
  }
  if (/pre-approv|preapprov|already approved|have a lender/.test(lower)) {
    return "Pre-Approved";
  }
  if (/va loan|\bva\b/.test(lower)) return "VA Loan";
  if (/fha loan|\bfha\b/.test(lower)) return "FHA Loan";
  if (/conventional/.test(lower)) return "Conventional";
  if (/mortgage|financing|loan/.test(lower) && /need|no\b|not yet/.test(lower)) {
    return "Needs Pre-Approval";
  }
  return "";
}

function extractKnownTimeline(lead: any, transcript: string): string {
  const savedTimeline = lead?.qualification_data?.timeline || lead?.timeline;
  if (!isPlaceholder(savedTimeline)) return String(savedTimeline).trim();

  const match = transcript.match(
    /(immediately|asap|right away|soon|under 30 days|within 30 days|30[–-]60 days|within 3 months|3[–-]6 months|6\+?\s*months|next year|this month|next month|this year|just looking|just exploring|\b\d+\s*(?:days|weeks|months)\b)/i
  );
  return match ? match[0].trim() : "";
}

function detectMeetingFormat(
  transcript: string
): "In-Person" | "Google Meet / Zoom" | "Phone Call" | "" {
  const inPersonIdx = Math.max(
    transcript.lastIndexOf("in person"),
    transcript.lastIndexOf("in-person")
  );
  const videoIdx = Math.max(
    transcript.lastIndexOf("google"),
    transcript.lastIndexOf("zoom"),
    transcript.lastIndexOf("video")
  );
  const phoneIdx = Math.max(
    transcript.lastIndexOf("phone call"),
    transcript.lastIndexOf("over the phone"),
    transcript.lastIndexOf("by phone"),
    transcript.lastIndexOf("call me"),
    /\bphone\b/.test(transcript) ? transcript.lastIndexOf("phone") : -1
  );

  const maxIdx = Math.max(inPersonIdx, videoIdx, phoneIdx);
  if (maxIdx === -1) return "";
  if (maxIdx === inPersonIdx) return "In-Person";
  if (maxIdx === videoIdx) return "Google Meet / Zoom";
  return "Phone Call";
}

function getNextRequiredStep(params: {
  roleTag: string;
  knownLocation: string;
  knownBudget: string;
  knownFinancing: string;
  knownTimeline: string;
  meetingFormat: string;
  alreadyBookedTime: boolean;
  isLongTermNurture: boolean;
  declinedMeeting: boolean;
}): { key: string; instruction: string } {
  const {
    roleTag,
    knownLocation,
    knownBudget,
    knownFinancing,
    knownTimeline,
    meetingFormat,
    alreadyBookedTime,
    isLongTermNurture,
    declinedMeeting,
  } = params;

  if (declinedMeeting) {
    return {
      key: "declined_nurture",
      instruction:
        "They declined a call/meeting right now. Respect their preference warmly, let them know you will send occasional updates via text/email with zero pressure, and invite them to reply anytime.",
    };
  }

  if (roleTag === "Unclassified") {
    return {
      key: "role",
      instruction:
        "Ask whether they are looking to buy a home, sell their current property, or both.",
    };
  }

  if (roleTag.includes("Seller") && !roleTag.includes("Buyer")) {
    if (!knownLocation) {
      return {
        key: "location",
        instruction:
          "Ask for the street address of the property they are thinking of selling.",
      };
    }
    if (!knownTimeline) {
      return {
        key: "timeline",
        instruction:
          "Ask their ideal timeline for selling and whether they are also planning to buy next.",
      };
    }
    if (isLongTermNurture) {
      return {
        key: "nurture",
        instruction:
          "Let them know you will send occasional neighborhood market updates with zero pressure.",
      };
    }
    if (!meetingFormat) {
      return {
        key: "meeting_format",
        instruction:
          "Offer to review recent comparable sales for their home and ask whether they prefer a quick phone call, an in-person walkthrough, or a Google Meet / Zoom call with someone from our team.",
      };
    }
    if (!alreadyBookedTime) {
      return {
        key: "meeting_time",
        instruction: `Ask what day and time works best for their ${meetingFormat}.`,
      };
    }
    return {
      key: "confirmed",
      instruction:
        "Confirm their appointment details and let them know someone from our team will follow up shortly.",
    };
  }

  // Buyer (or Buyer + Seller) strict LPMAMA progression
  if (!knownLocation) {
    return {
      key: "location",
      instruction: "Ask which neighborhood, city, or area they are focusing on.",
    };
  }
  if (!knownBudget) {
    return {
      key: "budget",
      instruction:
        "Ask what target price range or budget they want to stay around.",
    };
  }
  if (!knownFinancing) {
    return {
      key: "financing",
      instruction:
        "Ask whether they are planning to pay cash or are already pre-approved with a lender (or need a local lender intro). Do NOT ask about timeline or meetings yet.",
    };
  }
  if (!knownTimeline) {
    return {
      key: "timeline",
      instruction: "Ask when they are hoping to move or close.",
    };
  }
  if (isLongTermNurture) {
    return {
      key: "nurture",
      instruction:
        "Acknowledge their longer timeline and let them know you will keep them on automated alerts with zero pressure until they are ready.",
    };
  }
  if (!meetingFormat) {
    return {
      key: "meeting_format",
      instruction:
        "Now that you have their location, budget, financing, and timeline, ask if they prefer a quick phone call, in-person tour, or Google Meet / Zoom call with someone from our team.",
    };
  }
  if (!alreadyBookedTime) {
    return {
      key: "meeting_time",
      instruction: `Ask what day and time works best for their ${meetingFormat}.`,
    };
  }
  return {
    key: "confirmed",
    instruction:
      "Confirm their appointment details and let them know someone from our team will follow up shortly.",
  };
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      leadId,
      tenantId,
      message,
      history = [],
      startOutreach = false,
    } = body;

    if (!leadId || (!message && !startOutreach)) {
      return NextResponse.json(
        { error: "leadId and message (or startOutreach) are required" },
        { status: 400 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: lead } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .single();

    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const activeTenantId = tenantId || lead.tenant_id;

    const [{ data: tenant }, { data: ownerProfile }, { data: lenders }] =
      await Promise.all([
        supabase
          .from("tenants")
          .select("*")
          .eq("id", activeTenantId)
          .maybeSingle(),
        supabase
          .from("users")
          .select("*")
          .eq("tenant_id", activeTenantId)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("partner_lenders")
          .select("id, full_name, company, phone, referrals_count")
          .eq("tenant_id", activeTenantId)
          .eq("is_active", true)
          .order("referrals_count", { ascending: true })
          .limit(1),
      ]);

    const brokerageName =
      tenant?.brokerage ||
      ownerProfile?.brokerage ||
      tenant?.name ||
      "our real estate team";
    const partnerLender = lenders?.[0] || null;
    const firstName = (lead.full_name || lead.name || "there").split(" ")[0];

    // =========================================================================
    // MODE 1: ZERO-CLICK AUTO-OUTREACH ON LEAD RECEIPT (Idempotent)
    // =========================================================================
    if (startOutreach) {
      const existingHistory = Array.isArray(lead.conversation_history)
        ? lead.conversation_history
        : [];

      if (existingHistory.length > 0) {
        return NextResponse.json({
          alreadyStarted: true,
          brokerageName,
          routingLane: lead.qualification_data?.routing_lane || "AI_SMS_QUALIFY",
          conversation_history: existingHistory,
          qualificationData: lead.qualification_data || {},
          qualification_score: Number(
            lead.qualification_score ?? lead.intent_score ?? 20
          ),
          status: lead.status,
        });
      }

      const initLocation = extractKnownLocation(lead, lead.notes || "");
      const initBudget = extractKnownBudget(lead, lead.notes || "");
      const openingReply = initLocation
        ? `Hi ${firstName}! Thanks for connecting with ${brokerageName}. I saw you're looking around ${initLocation}${
            initBudget ? ` near ${initBudget}` : ""
          }—are you planning to pay cash or already pre-approved with a lender?`
        : `Hi ${firstName}! Thanks for reaching out to ${brokerageName}. Are you looking to buy, sell, or both—and what area are you focused on?`;

      const updatedHistory = [
        {
          role: "assistant",
          content: openingReply,
          timestamp: new Date().toISOString(),
        },
      ];

      const initQualData = {
        ...(lead.qualification_data || {}),
        ...(initLocation ? { location: initLocation } : {}),
        ...(initBudget ? { budget: initBudget } : {}),
        routing_lane: "AI_SMS_QUALIFY" as RoutingLane,
        routing_reason: "Auto-started AI text qualification on lead receipt.",
      };

      const nextStatus =
        lead.status === "New Leads" ? "Contacted" : lead.status;

      await supabase
        .from("leads")
        .update({
          status: nextStatus,
          qualification_data: initQualData,
          conversation_history: updatedHistory,
          last_contacted_at: new Date().toISOString(),
        })
        .eq("id", leadId);

      return NextResponse.json({
        reply: openingReply,
        brokerageName,
        routingLane: "AI_SMS_QUALIFY",
        qualification_score: Number(
          lead.qualification_score ?? lead.intent_score ?? 20
        ),
        status: nextStatus,
        qualificationData: initQualData,
        conversation_history: updatedHistory,
        autoConvertMode: "AI_HANDLING",
      });
    }

    // =========================================================================
    // MODE 2: INBOUND PROSPECT REPLY -> STRICT QUALIFY + AUTOMATIC ROUTING
    // =========================================================================
    const userMessagesOnly = [
      ...history
        .filter((m: any) => m.role === "user")
        .map((m: any) => m.content || ""),
      message,
    ].join(" ");

    const fullLowerTranscript = [
      userMessagesOnly,
      lead.notes || "",
      lead.lead_source || lead.source || "",
      JSON.stringify(lead.qualification_data || {}),
    ]
      .join(" ")
      .toLowerCase();

    const lowerUserOnly = userMessagesOnly.toLowerCase();
    const lowerMessage = message.trim().toLowerCase();

    const knownLocation = extractKnownLocation(lead, userMessagesOnly);
    const knownBudget = extractKnownBudget(lead, userMessagesOnly);
    const knownFinancing = extractKnownFinancing(lead, userMessagesOnly);
    const knownTimeline = extractKnownTimeline(lead, userMessagesOnly);
    const meetingFormat = detectMeetingFormat(lowerUserOnly);

    const alreadyBookedTime =
      /tomorrow|today|this weekend|next week|saturday|sunday|monday|tuesday|wednesday|thursday|friday|\b\d{1,2}\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\b|morning|afternoon|evening/.test(
        lowerUserOnly
      );

    const isSeller =
      /\bsell\b|selling|valuation|home value|worth|list my|listing my|equity|cma|owner valuation/.test(
        fullLowerTranscript
      );
    const isBuyer =
      /\bbuy\b|buying|tour|showing|pre-approv|preapprov|mortgage|bedroom|\b\d\s*bd\b|\b\d\s*bed|looking for a home|house hunt|property capture/.test(
        fullLowerTranscript
      );

    let roleTag = lead.qualification_data?.asset_type || "Unclassified";
    if (isBuyer && isSeller) roleTag = "Buyer + Seller";
    else if (isSeller) roleTag = "Seller";
    else if (isBuyer) roleTag = "Buyer";

    const isSellerOnly =
      roleTag.includes("Seller") && !roleTag.includes("Buyer");

    const declinedMeeting =
      /^(no|nope|nah|not right now|not now|maybe later|later|no thanks|just email|just text)\b/.test(
        lowerMessage
      );

    const isLongTermNurture =
      declinedMeeting ||
      /just looking|just exploring|6\+?\s*months|next year|no rush|not in a hurry|maybe next year/.test(
        lowerUserOnly
      );

    let score = Number(lead.qualification_score ?? lead.intent_score ?? 20);
    if (roleTag !== "Unclassified") score = Math.max(score, 40);
    if (knownLocation) score = Math.max(score, 55);
    if (knownBudget) score = Math.max(score, 70);
    if (knownFinancing) score = Math.max(score, 80);
    if (knownTimeline && !isLongTermNurture) score = Math.max(score, 88);
    if (alreadyBookedTime && meetingFormat) score = Math.max(score, 95);

    const wantsTour =
      /tour|showing|see the home|walk through|schedule|appointment|saturday|sunday|tomorrow|\b\d{1,2}\s*(?:am|pm)\b/.test(
        lowerUserOnly
      );
    const wantsOffer =
      /write an offer|make an offer|submit an offer|put in an offer/.test(
        lowerUserOnly
      );
    const wantsHuman =
      /speak to (a |an )?(human|agent|person|someone)|talk to (a |an )?(human|agent|person)|real person|call me now/.test(
        lowerMessage
      );
    const needsLenderWarmTransfer =
      !isSellerOnly && knownFinancing === "Needs Pre-Approval";

    // Decide automatic routing lane
    let routingLane: RoutingLane = "AI_SMS_QUALIFY";
    let routingReason = "AI is actively qualifying via text.";

    if (wantsOffer) {
      routingLane = "OPERDEAL_OFFER";
      routingReason = "Lead is ready to write an offer — queued for OperDeal.";
    } else if ((alreadyBookedTime && meetingFormat) || wantsHuman) {
      routingLane = "HUMAN_CALL_NOW";
      routingReason = wantsHuman
        ? "Lead requested a human agent."
        : `Lead booked a ${meetingFormat} — human handoff ready.`;
    } else if (isLongTermNurture) {
      routingLane = "NURTURE_DRIP";
      routingReason = declinedMeeting
        ? "Lead declined a call right now — moved to zero-pressure automated nurture."
        : "Longer timeline — routed to automated email/SMS nurture drip (no human call needed yet).";
    } else if (needsLenderWarmTransfer) {
      routingLane = "LENDER_WARM_TRANSFER";
      routingReason = partnerLender
        ? `Buyer needs pre-approval — routed to partner lender ${partnerLender.full_name}.`
        : "Buyer needs pre-approval — AI continuing qualification.";
    }

    const nextStep = getNextRequiredStep({
      roleTag,
      knownLocation,
      knownBudget,
      knownFinancing,
      knownTimeline,
      meetingFormat,
      alreadyBookedTime,
      isLongTermNurture,
      declinedMeeting,
    });

    let aiReply = "";

    if (process.env.OPENAI_API_KEY) {
      const systemPrompt = `You are the AI Real Estate Concierge for ${brokerageName}.
Lead Name: ${firstName}
Detected Role: ${roleTag}
KNOWN FACTS (DO NOT RE-ASK):
- Location / Area: ${knownLocation || "Unknown"}
- Budget / Price Range: ${knownBudget || "Unknown"}
- Cash / Financing Status: ${knownFinancing || "Unknown"}
- Timeline: ${knownTimeline || "Unknown"}
- Meeting Format: ${meetingFormat || "Not chosen"}
- Day/Time Booked: ${alreadyBookedTime ? "Yes" : "No"}
- Partner Lender: ${
        partnerLender
          ? `${partnerLender.full_name} at ${partnerLender.company} (${partnerLender.phone})`
          : "None"
      }

STRICT SINGLE-STEP INSTRUCTION (YOU MUST FOLLOW THIS EXACTLY):
${nextStep.instruction}
${
  needsLenderWarmTransfer && partnerLender && nextStep.key === "timeline"
    ? `Also mention you can introduce them to our preferred lender ${partnerLender.full_name} at ${partnerLender.company} (${partnerLender.phone}) for a fast pre-approval.`
    : ""
}
RULES:
- Acknowledge what the lead just said warmly in 1 short sentence, then ask ONLY the required question above.
- Keep the entire reply to 2 short, natural sentences max.
- Refer to the agent as "someone from our team".`;

      const openaiRes = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            temperature: 0.35,
            messages: [
              { role: "system", content: systemPrompt },
              ...history.map((h: any) => ({
                role: h.role === "assistant" ? "assistant" : "user",
                content: h.content,
              })),
              { role: "user", content: message },
            ],
          }),
        }
      );

      const openaiData = await openaiRes.json();
      aiReply = openaiData?.choices?.[0]?.message?.content?.trim() || "";
    }

    // Deterministic LPMAMA fallback (Seller-aware + never loops on "no")
    if (!aiReply) {
      switch (nextStep.key) {
        case "declined_nurture":
          aiReply = `No problem at all, ${firstName}! I'll keep you on occasional market updates for ${
            knownLocation || "your area"
          } with zero pressure—just reply anytime you'd like to connect.`;
          break;
        case "role":
          aiReply = `Thanks for reaching out, ${firstName}! Are you looking to buy a home, sell your current property, or both?`;
          break;
        case "location":
          aiReply = isSellerOnly
            ? `I'd love to help with that, ${firstName}! What is the street address of the property you're thinking of selling?`
            : `Exciting, ${firstName}! Which neighborhoods or areas are at the top of your list?`;
          break;
        case "budget":
          aiReply = `Great choice—${knownLocation} has some solid options right now! What target price range are you hoping to stay around?`;
          break;
        case "financing":
          aiReply = `Got it, around ${knownBudget} in ${knownLocation}. Are you planning to pay cash, or are you already pre-approved with a lender?`;
          break;
        case "timeline":
          if (isSellerOnly) {
            aiReply = `Got it—we have ${knownLocation} pulled up! What's your ideal timeline for selling, and are you planning to buy your next place too?`;
          } else if (needsLenderWarmTransfer && partnerLender) {
            aiReply = `No problem at all—our partner lender ${partnerLender.full_name} at ${partnerLender.company} (${partnerLender.phone}) can get you pre-approved fast. When are you hoping to move?`;
          } else {
            aiReply = `Awesome—having ${knownFinancing.toLowerCase()} puts you in a strong spot! When are you hoping to move?`;
          }
          break;
        case "nurture":
          aiReply = `Totally fine, ${firstName}—no rush at all! I'll keep you on occasional updates for ${
            knownLocation || "your area"
          } so you can watch the market at your own pace, and just reply anytime you're ready.`;
          break;
        case "meeting_format":
          aiReply = isSellerOnly
            ? `That helps a lot, ${firstName}. Someone from our team can pull recent comparable sales for ${
                knownLocation || "your property"
              }—would you prefer a quick phone call, an in-person walkthrough, or a Google Meet / Zoom call?`
            : `We have everything we need to pull top ${
                knownBudget || ""
              } matches in ${
                knownLocation || "your area"
              }. Would you prefer a quick phone call, an in-person tour, or a Google Meet / Zoom call with someone from our team?`;
          break;
        case "meeting_time":
          aiReply = `Perfect—let's get that ${meetingFormat.toLowerCase()} on the books. What day and time works best for you?`;
          break;
        default:
          aiReply = `You're all set, ${firstName}! Someone from our team has your ${
            meetingFormat ? meetingFormat.toLowerCase() : "request"
          } noted and will follow up shortly.`;
      }
    }

    let nextStatus = lead.status || "New Leads";
    if (routingLane === "OPERDEAL_OFFER" && nextStatus !== "Closed Deals") {
      nextStatus = "Fav Offers";
    } else if (
      routingLane === "HUMAN_CALL_NOW" &&
      (nextStatus === "New Leads" || nextStatus === "Contacted")
    ) {
      nextStatus = "Property Tours";
    } else if (nextStatus === "New Leads") {
      nextStatus = "Contacted";
    }

    const baseHistory = Array.isArray(history) ? [...history] : [];
    const lastItem = baseHistory[baseHistory.length - 1];
    if (
      !lastItem ||
      lastItem.role !== "user" ||
      String(lastItem.content || "").trim() !== String(message).trim()
    ) {
      baseHistory.push({
        role: "user",
        content: message,
        timestamp: new Date().toISOString(),
      });
    }

    const updatedHistory = [
      ...baseHistory,
      {
        role: "assistant",
        content: aiReply,
        timestamp: new Date().toISOString(),
      },
    ];

    const updatedQualData = {
      ...(lead.qualification_data || {}),
      ...(roleTag !== "Unclassified" ? { asset_type: roleTag } : {}),
      ...(knownLocation ? { location: knownLocation } : {}),
      ...(knownBudget ? { budget: knownBudget } : {}),
      ...(knownTimeline ? { timeline: knownTimeline } : {}),
      ...(knownFinancing ? { financing_status: knownFinancing } : {}),
      routing_lane: routingLane,
      routing_reason: routingReason,
      summary: `${roleTag} • ${knownLocation || "Area TBD"} • ${
        knownBudget || "Budget TBD"
      }${knownFinancing ? ` • ${knownFinancing}` : ""}`,
    };

    const leadUpdate: Record<string, any> = {
      tag:
        routingLane === "NURTURE_DRIP"
          ? "Auto-Nurture"
          : roleTag !== "Unclassified"
          ? roleTag
          : lead.tag,
      qualification_score: score,
      intent_score: score,
      status: nextStatus,
      qualification_data: updatedQualData,
      conversation_history: updatedHistory,
      notes: updatedQualData.summary,
      last_contacted_at: new Date().toISOString(),
    };

    if (needsLenderWarmTransfer && partnerLender && !lead.assigned_lender_id) {
      leadUpdate.assigned_lender_id = partnerLender.id;
      leadUpdate.lender_routing_status = `Warm Transfer → ${partnerLender.full_name}`;
      await supabase
        .from("partner_lenders")
        .update({
          referrals_count: Number(partnerLender.referrals_count || 0) + 1,
        })
        .eq("id", partnerLender.id);
    }

    await supabase.from("leads").update(leadUpdate).eq("id", leadId);

    // Auto-Convert Escalation: ONLY create a human task for HUMAN_CALL_NOW or OPERDEAL_OFFER
    let escalatedTask: any = null;
    if (
      (routingLane === "OPERDEAL_OFFER" || routingLane === "HUMAN_CALL_NOW") &&
      activeTenantId &&
      nextStatus !== "Closed Deals"
    ) {
      const taskType =
        routingLane === "OPERDEAL_OFFER"
          ? "OperDeal Handoff"
          : wantsTour
          ? "Showing"
          : "Follow-Up";

      const { data: existingTask } = await supabase
        .from("tasks")
        .select("id, title, task_type")
        .eq("tenant_id", activeTenantId)
        .eq("lead_id", leadId)
        .eq("task_type", taskType)
        .eq("completed", false)
        .maybeSingle();

      if (!existingTask) {
        const ownerEmail =
          lead.assigned_agent_email || ownerProfile?.email || "";
        const leadDisplay = lead.full_name || lead.name || "Lead";
        const taskTitle =
          routingLane === "OPERDEAL_OFFER"
            ? `OperDeal Offer Package: ${leadDisplay}${
                knownLocation ? ` — ${knownLocation}` : ""
              }`
            : wantsHuman
            ? `Human Handoff Requested: ${leadDisplay}`
            : `${meetingFormat} Booked: ${leadDisplay}${
                knownLocation ? ` (${knownLocation})` : ""
              }`;

        const hoursAhead = routingLane === "OPERDEAL_OFFER" ? 24 : 4;
        const { data: created } = await supabase
          .from("tasks")
          .insert([
            {
              tenant_id: activeTenantId,
              lead_id: leadId,
              title: taskTitle,
              task_type: taskType,
              priority: "High",
              due_date: new Date(
                Date.now() + hoursAhead * 60 * 60 * 1000
              ).toISOString(),
              assigned_to_email: ownerEmail || null,
              created_by_email: "ai-concierge@operreach.com",
              is_clearclose_handoff: routingLane === "OPERDEAL_OFFER",
              completed: false,
            },
          ])
          .select("id, title, task_type, is_clearclose_handoff")
          .single();

        escalatedTask = created || null;
      }
    }

    return NextResponse.json({
      reply: aiReply,
      brokerageName,
      routingLane,
      routingReason,
      classification: roleTag,
      qualification_score: score,
      intent_score: score,
      status: nextStatus,
      qualificationData: updatedQualData,
      conversation_history: updatedHistory,
      lenderRouted: needsLenderWarmTransfer,
      autoConvertMode:
        routingLane === "OPERDEAL_OFFER" || routingLane === "HUMAN_CALL_NOW"
          ? "ESCALATED_TO_HUMAN"
          : "AI_HANDLING",
      escalatedTask,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "AI Concierge error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}