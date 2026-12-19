import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

function getAdmin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

async function resolveCallerTenantId(): Promise<{
  tenantId: string | null;
  userEmail: string | null;
}> {
  const serverSupabase = await createServerSupabase();
  const {
    data: { user },
  } = await serverSupabase.auth.getUser();
  if (!user) return { tenantId: null, userEmail: null };

  const admin = getAdmin();
  const { data: profile } = await admin
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.tenant_id) {
    return { tenantId: profile.tenant_id, userEmail: user.email || null };
  }

  if (user.email) {
    const { data: byEmail } = await admin
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    if (byEmail?.tenant_id) {
      return { tenantId: byEmail.tenant_id, userEmail: user.email };
    }
  }
  return { tenantId: null, userEmail: user.email || null };
}

export async function GET() {
  try {
    const { tenantId } = await resolveCallerTenantId();
    if (!tenantId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = getAdmin();
    const { data: tenant } = await admin
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .maybeSingle();

    return NextResponse.json({
      tenantId,
      addonActive: Boolean(tenant?.mainline_addon_active),
      mainlinePhoneNumber: tenant?.mainline_phone_number || "",
      agentName: tenant?.agent_name || "",
      brokerage: tenant?.brokerage || tenant?.name || "",
      config: tenant?.mainline_config || {},
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to load mainline settings" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const { tenantId } = await resolveCallerTenantId();
    if (!tenantId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { mainlinePhoneNumber, config } = body;

    // Clean & E.164 format every team member's transfer phone before saving
    const sanitizedRoster = Array.isArray(config?.team_roster)
      ? config.team_roster.map((m: any) => ({
          id: m.id || crypto.randomUUID(),
          name: String(m.name || "").trim(),
          role: String(m.role || "Team Member").trim(),
          phone: formatE164(m.phone || "") || String(m.phone || "").trim(),
          email: String(m.email || "").trim(),
          handles: String(m.handles || "General inquiries").trim(),
          active: m.active !== false,
        }))
      : [];

    const nextConfig = {
      ...(config || {}),
      existing_main_number:
        formatE164(config?.existing_main_number || "") ||
        String(config?.existing_main_number || "").trim(),
      team_roster: sanitizedRoster,
    };

    const admin = getAdmin();
    const { error } = await admin
      .from("tenants")
      .update({
        ...(typeof mainlinePhoneNumber === "string"
          ? {
              mainline_phone_number:
                formatE164(mainlinePhoneNumber) || mainlinePhoneNumber.trim(),
            }
          : {}),
        mainline_config: nextConfig,
      })
      .eq("id", tenantId);

    if (error) throw error;

    return NextResponse.json({
      success: true,
      config: nextConfig,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to save mainline config" },
      { status: 500 }
    );
  }
}

// POST: Buy / Provision a Dedicated Local AI Mainline Number via Retell API
export async function POST(request: Request) {
  try {
    const { tenantId, userEmail } = await resolveCallerTenantId();
    if (!tenantId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const areaCode = Number(String(body.areaCode || "904").replace(/\D/g, "").slice(0, 3));

    const admin = getAdmin();
    const { data: tenant } = await admin
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .maybeSingle();

    // Monetization Gate: Require active Mainline Add-On subscription (owner/admin workspace bypasses or activates)
    const isOwnerWorkspace =
      Boolean(tenant?.mainline_addon_active) ||
      /frankie|guerrido/i.test(String(userEmail || ""));

    if (!isOwnerWorkspace) {
      return NextResponse.json(
        {
          requiresUpgrade: true,
          error:
            "AI Mainline Receptionist & Dedicated Local Number is a $39/mo add-on. Activate the add-on in Billing to provision your dedicated number.",
        },
        { status: 402 }
      );
    }

    const retellKey =
      tenant?.retell_api_key || process.env.RETELL_API_KEY || "";
    const mainlineAgentId =
      tenant?.mainline_retell_agent_id ||
      process.env.RETELL_MAINLINE_AGENT_ID ||
      tenant?.retell_inbound_agent_id ||
      process.env.RETELL_INBOUND_AGENT_ID ||
      "";

    if (!retellKey || !mainlineAgentId) {
      return NextResponse.json(
        {
          error:
            "RETELL_API_KEY and RETELL_MAINLINE_AGENT_ID (or RETELL_INBOUND_AGENT_ID) must be configured in Vercel to auto-purchase numbers.",
        },
        { status: 400 }
      );
    }

    const createRes = await fetch(
      "https://api.retellai.com/create-phone-number",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${retellKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          area_code: areaCode || 904,
          inbound_agent_id: mainlineAgentId,
          inbound_webhook_url: `${SITE_URL}/api/call-center/triage/inbound`,
          nickname: `OperReach Mainline • ${tenant?.brokerage || tenant?.name || tenantId}`,
        }),
      }
    );

    const numData = await createRes.json();
    if (!createRes.ok || !numData.phone_number) {
      return NextResponse.json(
        {
          error:
            numData?.message ||
            numData?.error_message ||
            `Could not provision (${areaCode}) number — try a nearby area code.`,
        },
        { status: 400 }
      );
    }

    await admin
      .from("tenants")
      .update({
        mainline_addon_active: true,
        mainline_phone_number: numData.phone_number,
        mainline_retell_agent_id: mainlineAgentId,
      })
      .eq("id", tenantId);

    return NextResponse.json({
      success: true,
      phoneNumber: numData.phone_number,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Number provisioning failed" },
      { status: 500 }
    );
  }
}