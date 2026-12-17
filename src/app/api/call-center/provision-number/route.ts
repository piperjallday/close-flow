import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    const { tenantId, areaCode } = await request.json();

    if (!tenantId) {
      return NextResponse.json({ error: "tenantId is required." }, { status: 400 });
    }

    const retellKey = process.env.RETELL_API_KEY;
    const masterAgentId = process.env.RETELL_MASTER_AGENT_ID;

    if (!retellKey || !masterAgentId) {
      return NextResponse.json(
        { error: "Master Retell credentials are not configured on the server." },
        { status: 500 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    // Prevent double-buying if they already have a number
    const { data: tenant } = await supabase
      .from("tenants")
      .select("id, name, retell_from_number")
      .eq("id", tenantId)
      .single();

    if (tenant?.retell_from_number) {
      return NextResponse.json({
        success: true,
        phoneNumber: tenant.retell_from_number,
        message: "You already have an active AI phone number.",
      });
    }

    // Buy a new number from Retell & bind it to your Master ISA Agent
    const cleanAreaCode = areaCode ? Number(String(areaCode).replace(/\D/g, "").slice(0, 3)) : undefined;

    const retellRes = await fetch("https://api.retellai.com/create-phone-number", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${retellKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...(cleanAreaCode && cleanAreaCode >= 200 ? { area_code: cleanAreaCode } : {}),
        outbound_agent_id: masterAgentId,
        inbound_agent_id: process.env.RETELL_INBOUND_AGENT_ID || masterAgentId,
        nickname: `${tenant?.name || "Tenant"} (${tenantId.slice(0, 8)})`,
      }),
    });

    if (!retellRes.ok) {
      const errText = await retellRes.text();
      return NextResponse.json(
        { error: `Could not provision number for area code ${cleanAreaCode || "any"}: ${errText}` },
        { status: 400 }
      );
    }

    const data = await retellRes.json();
    const newNumber = data.phone_number; // Already in E.164 (+1...)

    // Save to tenant record
    await supabase
      .from("tenants")
      .update({
        retell_from_number: newNumber,
        retell_agent_id: masterAgentId,
      })
      .eq("id", tenantId);

    return NextResponse.json({
      success: true,
      phoneNumber: newNumber,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to provision AI number";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}