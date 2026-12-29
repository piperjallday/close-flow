import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const callInbound = body.call_inbound || body;
    const toPhone = formatE164(callInbound.to_number || "") || "";
    const fromPhone = formatE164(callInbound.from_number || "") || "";
    const toDigits10 = toPhone.replace(/\D/g, "").slice(-10);

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: tenants } = await supabase
      .from("tenants")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(100);

    const list = tenants || [];
    let tenant =
      (toDigits10 &&
        list.find((t: any) =>
          [
            t.mainline_phone_number,
            t.retell_phone_number,
            t.twilio_phone_number,
            t.mainline_config?.existing_main_number,
          ]
            .filter(Boolean)
            .some((n: string) => String(n).replace(/\D/g, "").endsWith(toDigits10))
        )) ||
      list[0] ||
      null;

    const cfg = tenant?.mainline_config || {};
    const agentName = tenant?.agent_name || "our real estate team";
    const brokerage = (tenant?.brokerage || tenant?.name || "").replace(/RE\/?MAX/gi, "Remax");
    const businessDisplay =
      cfg.business_display_name ||
      (brokerage ? `${agentName} with ${brokerage}` : agentName);

    const greeting =
      (cfg.custom_greeting || "").trim().replace(/RE\/?MAX/gi, "Remax") ||
      `Thank you for calling ${businessDisplay}, how can I help you?`;

    // Filter ONLY active team members so deactivated/removed staff are never mentioned or called
    const activeRoster = Array.isArray(cfg.team_roster)
      ? cfg.team_roster.filter((m: any) => m && m.active !== false && m.name)
      : [];

    const fallbackPrimary = {
      id: "owner",
      name: agentName,
      role: "Lead Agent",
      phone:
        tenant?.agent_transfer_phone || tenant?.agent_alert_phone || "",
      email: tenant?.agent_alert_email || "",
      handles: "Sellers, complex negotiations, and direct requests",
    };

    const effectiveRoster =
      activeRoster.length > 0 ? activeRoster : [fallbackPrimary];

    const rosterSummary = effectiveRoster
      .map(
        (m: any) =>
          `- ${m.name} (${m.role || "Team Member"}): handles ${
            m.handles || "general inquiries"
          }${m.phone ? ` | Direct Transfer Number: ${m.phone}` : ""}`
      )
      .join("\n");

    const keypadOptions = Array.isArray(cfg.keypad_options)
      ? cfg.keypad_options
      : [];
    const keypadPrompt =
      keypadOptions.length > 0
        ? keypadOptions
            .map((k: any) => `Press or say ${k.digit} for ${k.label}`)
            .join(", ")
        : "Press or say 1 for buying or selling, 2 for listing questions, or 0 for immediate team assistance";

    return NextResponse.json({
      call_inbound: {
        ...(tenant?.mainline_retell_agent_id
          ? { override_agent_id: tenant.mainline_retell_agent_id }
          : {}),
        dynamic_variables: {
          tenant_id: tenant?.id || "",
          caller_phone: fromPhone,
          business_name: businessDisplay.replace(/RE\/?MAX/gi, "Remax"),
          owner_name: agentName,
          owner_transfer_phone: formatE164(tenant?.agent_transfer_phone || tenant?.agent_alert_phone) || "",
          custom_greeting: greeting,
          confidence_threshold: String(cfg.confidence_threshold_pct ?? 80),
          team_roster_instructions: rosterSummary,
          primary_contact_name: effectiveRoster[0]?.name || agentName,
          keypad_menu_script: keypadPrompt,
        },
        metadata: {
          tenantId: tenant?.id || null,
          isMainlineTriage: true,
        },
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Inbound triage init failed" },
      { status: 500 }
    );
  }
}