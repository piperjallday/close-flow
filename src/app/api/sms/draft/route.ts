import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runAiConcierge, ConciergeMessage } from "@/lib/concierge";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { leadId } = await request.json();
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required." }, { status: 400 });
    }

    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .single();

    if (leadErr || !lead) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }

    // Fetch workspace name & booking link
    let tenantQuery = supabase
      .from("tenants")
      .select("id, name, booking_url");

    const { data: tenant } = lead.tenant_id
      ? await tenantQuery.eq("id", lead.tenant_id).maybeSingle()
      : await tenantQuery.order("created_at", { ascending: true }).limit(1).maybeSingle();

    const workspaceName = tenant?.name || "OperReach Real Estate";
    const bookingUrl = tenant?.booking_url || "";
    const firstName = (lead.full_name || lead.name || "there").trim().split(" ")[0];

    // Pull recent SMS thread
    const { data: messages } = await supabase
      .from("lead_messages")
      .select("direction, body, created_at")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: true })
      .limit(12);

    const history: ConciergeMessage[] =
      messages && messages.length > 0
        ? messages.map((m) => ({
            role: m.direction === "INBOUND" ? "user" : "assistant",
            content: m.body,
            timestamp: m.created_at,
          }))
        : [
            {
              role: "user",
              content:
                lead.notes ||
                `Interested in ${lead.location || "local properties"} around ${
                  lead.estimated_value
                    ? `$${Number(lead.estimated_value).toLocaleString()}`
                    : "market value"
                }.`,
              timestamp: new Date().toISOString(),
            },
          ];

    // Ensure the last message looks like a user prompt so the AI writes an outbound reply
    if (history[history.length - 1]?.role === "assistant") {
      history.push({
        role: "user",
        content:
          "Write a brief, natural follow-up SMS checking in on my real estate search and offering a quick next step.",
        timestamp: new Date().toISOString(),
      });
    }

    let draft = "";
    try {
      const result = await runAiConcierge({
        workspaceName,
        leadName: firstName,
        history,
        sourceType: lead.lead_source || "CRM Follow-Up",
        existingData: lead.qualification_data || {
          location: lead.location || undefined,
          summary: lead.notes || undefined,
        },
        listingsContext: lead.location || "",
      });
      draft = (result?.reply || "").trim();
    } catch {
      // Clean deterministic fallback if OpenAI/AI key isn't set or times out
      const score = Number(lead.qualification_score ?? lead.intent_score ?? 50);
      const area = lead.location || "your target area";
      if (score >= 80 && bookingUrl) {
        draft = `Hi ${firstName}! Wanted to follow up on ${area}—do you have 10 mins for a quick call or tour? You can grab a time here: ${bookingUrl}`;
      } else {
        draft = `Hi ${firstName}, checking in from ${workspaceName}! Are you still looking around ${area}, or has your timeline shifted?`;
      }
    }

    // Append booking link for HOT leads if not already included
    const score = Number(lead.qualification_score ?? lead.intent_score ?? 50);
    if (score >= 80 && bookingUrl && !draft.includes(bookingUrl)) {
      draft = `${draft} Grab a time here if helpful: ${bookingUrl}`;
    }

    return NextResponse.json({ success: true, draft });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to generate AI draft";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}