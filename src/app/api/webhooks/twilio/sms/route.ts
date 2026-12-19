import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import {
  runAutonomousFulfillment,
  escalateToAgentOnlyWhenNeeded,
  sendTwilioSms,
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
    ? `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(message)}</Message></Response>`
    : `<?xml version="1.0" encoding="UTF-8"?><Response/>`;
  return new NextResponse(xml, {
    status: 200,
    headers: { "Content-Type": "text/xml" },
  });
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

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    // 1. Resolve tenant by Twilio number (exact or last 10 digits), then fallback to first workspace
    const toDigits10 = toPhone.replace(/\D/g, "").slice(-10);
    let { data: tenant } = await supabase
      .from("tenants")
      .select("*")
      .or(
        toDigits10
          ? `twilio_phone_number.eq.${toPhone},twilio_phone_number.ilike.%${toDigits10}`
          : `twilio_phone_number.eq.${toPhone}`
      )
      .limit(1)
      .maybeSingle();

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

    if (!lead) {
      let { data: createdLead, error: insertErr } = await supabase
        .from("leads")
        .insert([
          {
            tenant_id: tenant.id,
            full_name: `SMS Lead (${fromPhone})`,
            phone: fromPhone,
            source: "Inbound SMS",
            lead_source: "Inbound SMS",
            status: "New Leads",
            tag: "Inbound SMS",
            qualification_score: 50,
            intent_score: 50,
            tcpa_consent: true,
            tcpa_consent_at: now,
            sms_opted_out: false,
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
              full_name: `SMS Lead (${fromPhone})`,
              phone: fromPhone,
              source: "Inbound SMS",
              status: "New Leads",
              tag: "Inbound SMS",
              qualification_score: 50,
              intent_score: 50,
            },
          ])
          .select()
          .single();
        createdLead = retry.data;
      }

      lead = createdLead;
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

    // 3. If a human agent already took over this lead, stay silent and forward to agent
    if (
      lead?.qualification_data?.ai_paused &&
      !/^(start|unstop)$/i.test(incomingBody)
    ) {
      const agentPhone = formatE164(tenant.agent_alert_phone) || "";
      if (agentPhone && toPhone) {
        await sendTwilioSms({
          to: agentPhone,
          from: toPhone,
          body: `[Reply from ${lead.full_name || fromPhone}]: "${incomingBody.slice(0, 140)}"`,
        });
      }
      return twimlResponse();
    }

    // 4. Run Autonomous Fulfillment (Valuations, Sold Comps, Buyer Criteria, Appointments, Human Handoff, Opt-Out)
    const fulfillment = await runAutonomousFulfillment({
      supabase,
      tenant,
      lead,
      messageText: incomingBody,
    });

    if (fulfillment.intent === "OPT_OUT" && lead?.id) {
      await supabase
        .from("leads")
        .update({
          sms_opted_out: true,
          qualification_data: {
            ...(lead.qualification_data || {}),
            opted_out: true,
          },
        })
        .eq("id", lead.id);
    }

    // Bump intent score when a lead proactively texts an address, valuation request, or buyer criteria
    const currentScore = Number(
      lead?.qualification_score ?? lead?.intent_score ?? 50
    );
    const autonomousScore =
      fulfillment.intent === "APPOINTMENT_SET" ||
      fulfillment.intent === "HUMAN_REQUESTED"
        ? Math.max(currentScore, 90)
        : fulfillment.intent === "VALUATION"
        ? Math.max(currentScore, fulfillment.criteria.address ? 72 : 60)
        : fulfillment.intent === "SOLD_COMPS" ||
          fulfillment.intent === "ACTIVE_LISTINGS"
        ? Math.max(currentScore, 65)
        : Math.max(currentScore, 50);

    const currentStage = lead?.status || "New Leads";
    const nextAutonomousStage =
      fulfillment.intent === "APPOINTMENT_SET" &&
      (currentStage === "New Leads" || currentStage === "Contacted")
        ? "Property Tours"
        : currentStage === "New Leads"
        ? "Contacted"
        : currentStage;

    let replyText = fulfillment.reply || "";

    // Save extracted search criteria (zip/beds/price/sold-vs-active) for automated drips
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
        ...(fulfillment.intent === "VALUATION" ? { asset_type: "Seller" } : {}),
        ...(fulfillment.intent === "ACTIVE_LISTINGS"
          ? { asset_type: "Buyer" }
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

      await supabase
        .from("leads")
        .update({
          status: nextAutonomousStage,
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
          last_contacted_at: now,
          ...(fulfillment.handledAutonomously && replyText
            ? {
                conversation_history: [
                  ...prevHistory,
                  { role: "user", content: incomingBody, timestamp: now },
                  { role: "assistant", content: replyText, timestamp: now },
                ],
              }
            : {}),
        })
        .eq("id", lead.id);
    } else if (fulfillment.handledAutonomously && replyText && lead?.id) {
      const prevHistory = Array.isArray(lead.conversation_history)
        ? lead.conversation_history
        : [];
      await supabase
        .from("leads")
        .update({
          status: nextAutonomousStage,
          qualification_score: autonomousScore,
          intent_score: autonomousScore,
          last_contacted_at: now,
          conversation_history: [
            ...prevHistory,
            { role: "user", content: incomingBody, timestamp: now },
            { role: "assistant", content: replyText, timestamp: now },
          ],
        })
        .eq("id", lead.id);
    }

    // 5. If not a special fulfillment request, hand off to the v2 Reach AI Concierge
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