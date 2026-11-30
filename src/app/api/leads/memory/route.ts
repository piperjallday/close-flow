import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

interface ClientMemoryBrief {
  motivation_and_criteria: string;
  budget_and_financing: string;
  next_best_move: string;
  updated_at: string;
}

function buildFallbackMemory(lead: any, messages: any[]): ClientMemoryBrief {
  const qual = lead.qualification_data || {};
  const area = lead.location || qual.location || "target area TBD";
  const timeline = lead.timeline || qual.timeline || "flexible timeline";
  const latestNote = lead.notes ? String(lead.notes).split("\n")[0] : "";
  const lastInbound = [...messages]
    .reverse()
    .find((m) => m.direction === "INBOUND")?.body;

  const val = Number(lead.estimated_value || 0);
  const priceText =
    lead.price_range || (val > 0 ? `$${val.toLocaleString()}` : "Budget not confirmed yet");
  const financing = lead.financing || qual.financing || "Financing status unverified";

  return {
    motivation_and_criteria: `Looking around ${area} (${timeline}). ${
      latestNote
        ? `Latest note: ${latestNote.slice(0, 110)}`
        : lastInbound
        ? `Last text: "${lastInbound.slice(0, 90)}"`
        : "Needs quick discovery call on must-haves."
    }`,
    budget_and_financing: `${priceText} • ${String(financing).replace(/_/g, " ")}`,
    next_best_move:
      lead.status === "Property Tours" && !lead.agreement_signed
        ? "Get Showing Agreement signed before unlocking doors, then confirm tour route."
        : Number(lead.qualification_score ?? 50) >= 80
        ? "High intent — lock in a live showing or offer strategy call today."
        : "Send 2–3 matching properties in their price band to spark a reply.",
    updated_at: new Date().toISOString(),
  };
}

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

    const [{ data: lead, error: leadErr }, { data: messages }] = await Promise.all([
      supabase.from("leads").select("*").eq("id", leadId).single(),
      supabase
        .from("lead_messages")
        .select("direction, body, created_at")
        .eq("lead_id", leadId)
        .order("created_at", { ascending: true })
        .limit(15),
    ]);

    if (leadErr || !lead) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }

    let memory = buildFallbackMemory(lead, messages || []);

    // Upgrade with OpenAI structured 3-bullet synthesis when OPENAI_API_KEY is present
    if (process.env.OPENAI_API_KEY) {
      try {
        const transcript = (messages || [])
          .map((m) => `${m.direction === "INBOUND" ? "Buyer" : "Agent"}: ${m.body}`)
          .join("\n");

        const aiRes = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            temperature: 0.2,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content:
                  'You summarize a real estate CRM lead into JSON with exact keys: "motivation_and_criteria", "budget_and_financing", "next_best_move". Keep each value under 24 words, concrete, and actionable.',
              },
              {
                role: "user",
                content: `Lead: ${lead.full_name}\nLocation: ${lead.location || "N/A"}\nEst Value: ${lead.estimated_value || 0}\nStage: ${lead.status}\nAgreement Signed: ${Boolean(lead.agreement_signed)}\nNotes:\n${lead.notes || "None"}\nSMS Thread:\n${transcript || "None"}`,
              },
            ],
          }),
        });

        if (aiRes.ok) {
          const completion = await aiRes.json();
          const parsed = JSON.parse(
            completion.choices?.[0]?.message?.content || "{}"
          );
          if (parsed.motivation_and_criteria) {
            memory = {
              motivation_and_criteria: parsed.motivation_and_criteria,
              budget_and_financing:
                parsed.budget_and_financing || memory.budget_and_financing,
              next_best_move: parsed.next_best_move || memory.next_best_move,
              updated_at: new Date().toISOString(),
            };
          }
        }
      } catch {
        // Keep deterministic fallback if OpenAI call fails
      }
    }

    await supabase
      .from("leads")
      .update({ client_memory: memory })
      .eq("id", leadId);

    return NextResponse.json({ success: true, client_memory: memory });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to refresh Client Memory";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}