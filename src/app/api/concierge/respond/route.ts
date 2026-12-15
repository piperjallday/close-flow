import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function extractKnownLocation(lead: any, transcript: string): string {
  const savedLoc =
    lead?.qualification_data?.location ||
    lead?.qualification_data?.propertyAddress ||
    lead?.property_address ||
    lead?.location;
  if (savedLoc && String(savedLoc).trim().length > 2) {
    return String(savedLoc).trim();
  }

  const combined = `${lead?.notes || ""} ${transcript}`;
  const addressMatch =
    combined.match(
      /\b\d{1,6}\s+[A-Za-z0-9.\-'\s]{2,45}\b(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Boulevard|Way|Pl|Place|Cir|Circle|Ter|Terrace|Pkwy|Parkway)\b(?:,?\s*[A-Za-z\s]{2,25}(?:,?\s*[A-Z]{2})?(?:\s*\d{5})?)?/i
    ) ||
    combined.match(/\b(?:in|around|near)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2})\b/);

  if (addressMatch) {
    return (addressMatch[1] || addressMatch[0]).trim();
  }
  return "";
}

function extractKnownBudget(lead: any, transcript: string): string {
  const saved = lead?.qualification_data?.budget || lead?.price_range;
  if (saved && String(saved).trim()) return String(saved).trim();

  const match = transcript.match(
    /(?:\$|under\s+|around\s+|up\s+to\s+|budget\s+(?:is|of)\s+)?\b(\d{2,3}(?:,\d{3})+|\d+(?:\.\d+)?\s*(?:k|m|million))\b/i
  );
  if (!match) return "";
  const raw = match[0].trim();
  return raw.startsWith("$") ? raw : `$${raw.replace(/^(under|around|up to|budget is|budget of)\s+/i, "")}`;
}

function extractKnownFinancing(lead: any, transcript: string): string {
  const saved = lead?.qualification_data?.financing_status || lead?.financing_status;
  if (saved && String(saved).trim()) return String(saved).trim();

  const lower = transcript.toLowerCase();
  if (/cash buyer|all cash|paying cash|\bcash\b/.test(lower)) return "Cash";
  if (/pre-approv|preapprov|already approved|have a lender/.test(lower)) {
    if (/not pre-approv|no lender|need pre-approval|haven't talked|not yet/.test(lower)) {
      return "Needs Pre-Approval";
    }
    return "Pre-Approved";
  }
  if (/va loan|\bva\b/.test(lower)) return "VA Loan";
  if (/fha loan|\bfha\b/.test(lower)) return "FHA Loan";
  if (/conventional/.test(lower)) return "Conventional";
  if (/need a lender|not pre-approv|no lender|haven't talked to a lender/.test(lower)) {
    return "Needs Pre-Approval";
  }
  return "";
}

function extractKnownTimeline(lead: any, transcript: string): string {
  const savedTimeline = lead?.qualification_data?.timeline || lead?.timeline;
  if (savedTimeline && String(savedTimeline).trim()) {
    return String(savedTimeline).trim();
  }
  const match = transcript.match(
    /(immediately|asap|right away|under 30 days|within 30 days|30[–-]60 days|within 3 months|3[–-]6 months|6 months|this month|next month|this year|just looking|just exploring|\b\d+\s*(?:days|weeks|months)\b)/i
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

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { leadId, tenantId, message, history = [], startOutreach = false } = body;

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

    const activeTenantId = tenantId || lead?.tenant_id;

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
          .select("full_name, company, phone")
          .eq("tenant_id", activeTenantId)
          .eq("is_active", true)
          .limit(1),
      ]);

    const brokerageName =
      tenant?.brokerage ||
      ownerProfile?.brokerage ||
      tenant?.name ||
      "our real estate team";
    const partnerLender = lenders?.[0] || null;
    const firstName = (lead?.full_name || lead?.name || "there").split(" ")[0];

    // Mode 1: Proactive AI Opening Outreach
    if (startOutreach) {
      const openingReply = `Hi ${firstName}! Thanks for reaching out to ${brokerageName}. Are you currently looking to buy, sell, or both—and what area or price range are you focused on?`;
      const existingHistory = Array.isArray(lead?.conversation_history)
        ? lead.conversation_history
        : [];
      const updatedHistory = [
        ...existingHistory,
        {
          role: "assistant",
          content: openingReply,
          timestamp: new Date().toISOString(),
        },
      ];

      await supabase
        .from("leads")
        .update({
          status: lead?.status === "New Leads" ? "Contacted" : lead?.status,
          conversation_history: updatedHistory,
          last_contacted_at: new Date().toISOString(),
        })
        .eq("id", leadId);

      return NextResponse.json({
        reply: openingReply,
        brokerageName,
        qualification_score: Number(lead?.qualification_score ?? lead?.intent_score ?? 20),
        status: lead?.status === "New Leads" ? "Contacted" : lead?.status,
        qualificationData: lead?.qualification_data || {},
        conversation_history: updatedHistory,
        autoConvertMode: "AI_HANDLING",
      });
    }

    // Mode 2: Inbound Prospect Reply -> Qualify & Convert
    const userMessagesOnly = [
      ...history
        .filter((m: any) => m.role === "user")
        .map((m: any) => m.content || ""),
      message,
    ].join(" ");

    const userWithNotes = `${userMessagesOnly} ${lead?.notes || ""}`;
    const fullLowerTranscript = [
      userWithNotes,
      lead?.lead_source || lead?.source || "",
      JSON.stringify(lead?.qualification_data || {}),
    ]
      .join(" ")
      .toLowerCase();

    const lowerUserOnly = userMessagesOnly.toLowerCase();
    const lowerMessage = message.toLowerCase();

    const knownLocation = extractKnownLocation(lead, userWithNotes);
    const knownBudget = extractKnownBudget(lead, userWithNotes);
    const knownFinancing = extractKnownFinancing(lead, userWithNotes);
    const knownTimeline = extractKnownTimeline(lead, userWithNotes);
    const meetingFormat = detectMeetingFormat(lowerUserOnly);

    const alreadyBookedTime =
      /tomorrow|today|this weekend|next week|saturday|sunday|monday|tuesday|wednesday|thursday|friday|\b\d{1,2}\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\b|morning|afternoon|evening/.test(
        lowerUserOnly
      );

    const isSeller =
      /sell|selling|valuation|home value|worth|list my|listing my|equity|cma|owner valuation/.test(
        fullLowerTranscript
      );
    const isBuyer =
      /buy|buying|tour|showing|pre-approv|preapprov|mortgage|bedroom|\b\d\s*bd\b|\b\d\s*bed|looking for a home|house hunt|property capture/.test(
        fullLowerTranscript
      );

    let roleTag = lead?.qualification_data?.asset_type || "Unclassified";
    if (isBuyer && isSeller) roleTag = "Buyer + Seller";
    else if (isSeller) roleTag = "Seller";
    else if (isBuyer) roleTag = "Buyer";

    let score = Number(lead?.qualification_score ?? lead?.intent_score ?? 20);
    if (roleTag !== "Unclassified") score = Math.max(score, 40);
    if (knownLocation) score = Math.max(score, 55);
    if (knownBudget) score = Math.max(score, 70);
    if (knownFinancing) score = Math.max(score, 80);
    if (knownTimeline) score = Math.max(score, 85);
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
      isBuyer && knownFinancing === "Needs Pre-Approval";

    let aiReply = "";

    if (process.env.OPENAI_API_KEY) {
      const systemPrompt = `You are a top-producing, warm, conversational real estate ISA (AI Concierge) for ${brokerageName}.
Lead Name: ${firstName}
Detected Role: ${roleTag}
KNOWN FACTS (DO NOT RE-ASK):
- Location / Area: ${knownLocation || "Unknown"}
- Budget / Price Range: ${knownBudget || "Unknown"}
- Financing / Pre-Approval: ${knownFinancing || "Unknown"}
- Timeline: ${knownTimeline || "Unknown"}
- Meeting Format: ${meetingFormat || "Not chosen yet"}
- Day/Time Booked: ${alreadyBookedTime ? "Yes" : "No"}
- Partner Lender: ${
        partnerLender
          ? `${partnerLender.full_name} at ${partnerLender.company} (${partnerLender.phone})`
          : "None"
      }

CONVERSION PLAYBOOK:
1. Sound like a helpful, sharp local real estate pro—never robotic or pushy.
2. Acknowledge what the lead just said first, then ask ONLY ONE natural qualifying question at a time in this order:
   - Missing Location? Ask which neighborhood/area or address.
   - Missing Budget? Ask their target price range so you can send the best matches.
   - Missing Financing (for buyers)? Ask if they're paying cash or already pre-approved (if they need pre-approval and a Partner Lender is listed, offer a warm intro).
   - Missing Timeline? Ask when they're hoping to move.
3. DO NOT push for a phone call, Zoom, or in-person meeting until you know at least their Budget AND (Financing or Timeline), UNLESS they explicitly ask to tour or speak now.
4. Keep replies to 2 short, friendly sentences max. Refer to the agent as "someone from our team".`;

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
            temperature: 0.45,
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

    // Smart LPMAMA fallback if OPENAI_API_KEY is not set
    if (!aiReply) {
      if (roleTag === "Unclassified") {
        aiReply = `Thanks for reaching out, ${firstName}! Are you looking to buy a home, sell your current property, or both?`;
      } else if (roleTag.includes("Seller")) {
        if (!knownLocation) {
          aiReply = `I'd love to help with that, ${firstName}! What is the street address of the property you're thinking about selling?`;
        } else if (!knownTimeline) {
          aiReply = `Got it—we have ${knownLocation} pulled up! What's your ideal timeline for selling, and are you planning to buy your next place too?`;
        } else if (!meetingFormat) {
          aiReply = `That helps a lot, ${firstName}. Someone from our team can pull recent comps for ${knownLocation}—would you prefer a quick phone call, an in-person walkthrough, or a Zoom call to review them?`;
        } else if (!alreadyBookedTime) {
          aiReply = `Sounds good—we'll set up a ${meetingFormat.toLowerCase()} for ${knownLocation}. What day and time works best for you?`;
        } else {
          aiReply = `You're all set, ${firstName}! Someone from our team has your ${meetingFormat.toLowerCase()} noted for ${knownLocation} and will confirm shortly.`;
        }
      } else {
        // Buyer progressive qualification
        if (!knownLocation) {
          aiReply = `Exciting, ${firstName}! Which neighborhoods or areas are at the top of your list?`;
        } else if (!knownBudget) {
          aiReply = `Great choice—${knownLocation} has some solid options right now! What target price range are you hoping to stay around so I can narrow down the best matches?`;
        } else if (!knownFinancing) {
          aiReply = `Got it, around ${knownBudget} in ${knownLocation}. Are you planning to pay cash, or are you already pre-approved with a lender?`;
        } else if (needsLenderWarmTransfer && partnerLender && !knownTimeline) {
          aiReply = `No problem at all—our partner lender ${partnerLender.full_name} at ${partnerLender.company} (${partnerLender.phone}) can get you pre-approved fast. When are you hoping to move?`;
        } else if (!knownTimeline) {
          aiReply = `Awesome—having ${knownFinancing.toLowerCase()} puts you in a strong spot! When are you hoping to be in your new place?`;
        } else if (!meetingFormat) {
          aiReply = `We have everything we need to pull the best ${knownBudget} homes in ${knownLocation} for your ${knownTimeline} timeline. Would you like to connect with someone from our team via phone call, in-person tour, or Google Meet / Zoom?`;
        } else if (!alreadyBookedTime) {
          aiReply = `Perfect—let's get that ${meetingFormat.toLowerCase()} on the books. What day and time works best for you?`;
        } else {
          aiReply = `You're all set, ${firstName}! Someone from our team has your ${meetingFormat.toLowerCase()} noted and will follow up shortly with top ${knownLocation} matches.`;
        }
      }
    }

    let nextStatus = lead?.status || "New Leads";
    if (wantsOffer && nextStatus !== "Closed Deals") {
      nextStatus = "Fav Offers";
    } else if (
      (wantsTour || (alreadyBookedTime && meetingFormat)) &&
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
      ...(lead?.qualification_data || {}),
      ...(roleTag !== "Unclassified" ? { asset_type: roleTag } : {}),
      ...(knownLocation ? { location: knownLocation } : {}),
      ...(knownBudget ? { budget: knownBudget } : {}),
      ...(knownTimeline ? { timeline: knownTimeline } : {}),
      ...(knownFinancing ? { financing_status: knownFinancing } : {}),
      summary: `${roleTag} • ${knownLocation || "Area TBD"} • ${
        knownBudget || "Budget TBD"
      }${knownFinancing ? ` • ${knownFinancing}` : ""}`,
    };

    await supabase
      .from("leads")
      .update({
        tag: roleTag !== "Unclassified" ? roleTag : lead?.tag,
        qualification_score: score,
        intent_score: score,
        status: nextStatus,
        qualification_data: updatedQualData,
        conversation_history: updatedHistory,
        notes: updatedQualData.summary,
        last_contacted_at: new Date().toISOString(),
      })
      .eq("id", leadId);

    // Auto-Convert: ONLY create a human task when an offer is requested, a meeting is booked, or a human is requested
    let escalatedTask: any = null;
    const escalationType = wantsOffer
      ? "OFFER"
      : (alreadyBookedTime && meetingFormat) || wantsHuman
      ? "HUMAN"
      : null;

    if (escalationType && activeTenantId && nextStatus !== "Closed Deals") {
      const taskType =
        escalationType === "OFFER"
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
          lead?.assigned_agent_email || ownerProfile?.email || "";
        const leadDisplay = lead?.full_name || lead?.name || "Lead";
        const taskTitle =
          escalationType === "OFFER"
            ? `OperDeal Offer Package: ${leadDisplay}${
                knownLocation ? ` — ${knownLocation}` : ""
              }`
            : wantsHuman
            ? `Human Handoff Requested: ${leadDisplay}`
            : `${meetingFormat} Booked: ${leadDisplay}${
                knownLocation ? ` (${knownLocation})` : ""
              }`;

        const hoursAhead = escalationType === "OFFER" ? 24 : 4;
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
              is_clearclose_handoff: escalationType === "OFFER",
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
      classification: roleTag,
      qualification_score: score,
      intent_score: score,
      status: nextStatus,
      qualificationData: updatedQualData,
      conversation_history: updatedHistory,
      lenderRouted: needsLenderWarmTransfer,
      autoConvertMode: escalationType ? "ESCALATED_TO_HUMAN" : "AI_HANDLING",
      escalatedTask,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "AI Concierge error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}