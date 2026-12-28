import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  buildCongratsSmsText,
  checkDualAppSubscriptionEntitlement,
  CongratsMilestoneKey,
  formatPhoneE164,
  getOperReachAdminDb,
  isFounderWorkspace,
  pullDealsFromOperDeal,
} from "@/lib/operdealSync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function resolveAuthWorkspace() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized", status: 401 as const };

  const adminDb = getOperReachAdminDb();
  let tenantId = "";

  const { data: byId } = await adminDb
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();
  tenantId = byId?.tenant_id || "";

  if (!tenantId && user.email) {
    const { data: byEmail } = await adminDb
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || "";
  }

  if (!tenantId) return { error: "Workspace not found", status: 404 as const };

  const [{ data: tenant }, { data: teamUsers }] = await Promise.all([
    adminDb.from("tenants").select("*").eq("id", tenantId).maybeSingle(),
    adminDb.from("users").select("email").eq("tenant_id", tenantId),
  ]);

  const teamEmails = Array.from(
    new Set(
      [
        user.email || "",
        tenant?.agent_alert_email || "",
        tenant?.mainline_config?.operdeal_linked_email || "",
        ...(teamUsers || []).map((u: any) => String(u?.email || "")),
      ]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  );

  // Ensure founder tenant always persists is_unlimited = true
  if (isFounderWorkspace(tenant, teamEmails) && tenant && !tenant.is_unlimited) {
    await adminDb
      .from("tenants")
      .update({ is_unlimited: true })
      .eq("id", tenantId)
      .then(() => {}, () => {});
    tenant.is_unlimited = true;
  }

  return { user, tenantId, tenant, teamEmails, adminDb };
}

export async function GET() {
  const ctx = await resolveAuthWorkspace();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }
  const gate = checkDualAppSubscriptionEntitlement({
    tenant: ctx.tenant,
    workspaceEmails: ctx.teamEmails,
  });
  return NextResponse.json({
    ok: true,
    entitlement: gate,
    autoCongratsSms:
      ctx.tenant?.mainline_config?.operdeal_auto_congrats_sms !== false,
  });
}

export async function POST(req: NextRequest) {
  const ctx = await resolveAuthWorkspace();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const { tenantId, tenant, teamEmails, adminDb } = ctx;
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || "pull").trim();

  // 1. Toggle Auto-Congrats SMS setting (requires both apps subscribed)
  if (action === "toggle_auto_sms") {
    const gate = checkDualAppSubscriptionEntitlement({
      tenant,
      workspaceEmails: teamEmails,
    });
    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, code: gate.code, error: gate.error },
        { status: 403 }
      );
    }

    const enabled = Boolean(body?.enabled);
    const nextCfg = {
      ...(tenant?.mainline_config || {}),
      operdeal_auto_congrats_sms: enabled,
    };
    await adminDb
      .from("tenants")
      .update({ mainline_config: nextCfg })
      .eq("id", tenantId);

    return NextResponse.json({ ok: true, autoCongratsSms: enabled });
  }

  // 2. Manual or Stage-Change Congrats SMS Dispatch (requires both apps subscribed)
  if (action === "send_congrats") {
    const gate = checkDualAppSubscriptionEntitlement({
      tenant,
      workspaceEmails: teamEmails,
    });
    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, code: gate.code, error: gate.error },
        { status: 403 }
      );
    }

    const dealLeadId = String(body?.dealId || "").trim();
    const milestone: CongratsMilestoneKey =
      body?.milestone === "closed"
        ? "closed"
        : body?.milestone === "clear_to_close"
        ? "clear_to_close"
        : "under_contract";

    const { data: lead } = await adminDb
      .from("leads")
      .select("*")
      .eq("id", dealLeadId)
      .eq("tenant_id", tenantId)
      .maybeSingle();

    if (!lead) {
      return NextResponse.json({ error: "Deal not found." }, { status: 404 });
    }
    const toPhone = formatPhoneE164(lead.phone);
    if (!toPhone) {
      return NextResponse.json(
        { error: "Add a valid client phone number to this deal before texting." },
        { status: 400 }
      );
    }

    const sid = (process.env.TWILIO_ACCOUNT_SID || "").trim();
    const token = (process.env.TWILIO_AUTH_TOKEN || "").trim();
    const fromPhone = formatPhoneE164(
      tenant?.twilio_phone_number ||
        tenant?.mainline_phone_number ||
        tenant?.retell_from_number ||
        process.env.TWILIO_PHONE_NUMBER
    );
    if (!sid || !token || !fromPhone) {
      return NextResponse.json(
        { error: "Twilio sender phone is not configured on this workspace." },
        { status: 400 }
      );
    }

    const qual = (lead.qualification_data || {}) as Record<string, any>;
    const rawSide = String(qual.deal_side || lead.lead_role || "Buyer");
    const recipientSide: "Buyer" | "Seller" =
      /seller|listing/i.test(rawSide) ? "Seller" : "Buyer";
    const street = String(qual.property_address || lead.location || "your property")
      .split(",")[0]
      .trim();

    const smsBody = buildCongratsSmsText({
      milestone,
      recipientSide,
      clientFullName: lead.full_name || lead.name || "there",
      street,
      closingDate: qual.closing_date || "",
      agentName: String(tenant?.agent_name || "").trim(),
      workspaceName: String(tenant?.brokerage || tenant?.name || "our team").trim(),
    });

    const twilioRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: toPhone,
          From: fromPhone,
          Body: smsBody,
        }),
      }
    );

    if (!twilioRes.ok) {
      const errTxt = await twilioRes.text();
      return NextResponse.json(
        { error: `Twilio error: ${errTxt.slice(0, 180)}` },
        { status: 502 }
      );
    }

    const sentSet = new Set<string>(
      Array.isArray(qual.operdeal_congrats_sent)
        ? qual.operdeal_congrats_sent.map(String)
        : []
    );
    sentSet.add(`${milestone}:${recipientSide}`);

    const updatedQual = {
      ...qual,
      operdeal_congrats_sent: Array.from(sentSet),
      last_congrats_at: new Date().toISOString(),
    };

    await Promise.all([
      adminDb.from("lead_messages").insert([
        {
          lead_id: lead.id,
          direction: "OUTBOUND",
          body: `[OperDeal ${recipientSide} Congrats • ${milestone.replace(/_/g, " ")}] ${smsBody}`,
        },
      ]),
      adminDb
        .from("leads")
        .update({
          last_contacted_at: new Date().toISOString(),
          qualification_data: updatedQual,
        })
        .eq("id", lead.id),
    ]);

    return NextResponse.json({
      ok: true,
      sentTo: toPhone,
      recipientSide,
      milestone,
      qualification_data: updatedQual,
    });
  }

  // 3. Default: Pull live Web, iOS & Android deals (enforces 2-app paid subscription gate!)
  const syncResult = await pullDealsFromOperDeal({
    targetTenantId: tenantId,
    filterEmails: teamEmails,
  });

  if (!syncResult.ok && syncResult.code === "BOTH_APPS_SUBSCRIPTION_REQUIRED") {
    return NextResponse.json(
      {
        ok: false,
        code: syncResult.code,
        error: syncResult.error,
      },
      { status: 403 }
    );
  }

  const { data: deals } = await adminDb
    .from("leads")
    .select("*")
    .eq("tenant_id", tenantId)
    .in("status", ["Active Offers", "Fav Offers", "Closed Deals"])
    .order("created_at", { ascending: false });

  const normalizedDeals = (deals || []).map((d: any) => ({
    ...d,
    status: d.status === "Fav Offers" ? "Active Offers" : d.status,
  }));

  return NextResponse.json({
    ...syncResult,
    deals: normalizedDeals,
  });
}