import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function getAdmin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

async function resolveTenant() {
  const serverSupabase = await createServerSupabase();
  const {
    data: { user },
  } = await serverSupabase.auth.getUser();
  if (!user) return null;

  const admin = getAdmin();
  let tenantId: string | null = null;

  const { data: profile } = await admin
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();
  tenantId = profile?.tenant_id || null;

  if (!tenantId && user.email) {
    const { data: byEmail } = await admin
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || null;
  }

  if (!tenantId) return null;

  const { data: tenant } = await admin
    .from("tenants")
    .select("*")
    .eq("id", tenantId)
    .maybeSingle();

  return { tenant, user };
}

export async function GET() {
  try {
    const ctx = await resolveTenant();
    if (!ctx?.tenant) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = getAdmin();
    const { data: campaigns } = await admin
      .from("ad_campaigns")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .order("created_at", { ascending: false })
      .limit(50);

    return NextResponse.json({ campaigns: campaigns || [] });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to load campaigns" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await resolveTenant();
    if (!ctx?.tenant) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const totalDollars = Math.max(15, Number(body.budgetDollars) || 35);
    const totalChargedCents = Math.round(totalDollars * 100);
    const currentBalance = Number(ctx.tenant.ad_bank_balance_cents || 0);

    if (currentBalance < totalChargedCents) {
      return NextResponse.json(
        {
          error: `Insufficient Ad Bank balance ($${(
            currentBalance / 100
          ).toFixed(2)} available, $${totalDollars.toFixed(
            2
          )} required). Top up your Ad Bank first.`,
        },
        { status: 402 }
      );
    }

    const marginPct = Number(ctx.tenant.ad_bank_margin_pct ?? 20);
    const platformFeeCents = Math.round(totalChargedCents * (marginPct / 100));
    const metaMediaBudgetCents = totalChargedCents - platformFeeCents;
    const newBalance = currentBalance - totalChargedCents;

    const durationDays = Math.max(3, Math.min(30, Number(body.durationDays) || 7));
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + durationDays * 86400000);

    const admin = getAdmin();

    // 1. Insert campaign
    const { data: campaign, error: campErr } = await admin
      .from("ad_campaigns")
      .insert([
        {
          tenant_id: ctx.tenant.id,
          listing_id: body.listingId || null,
          name: String(body.name || "Branded Property Lead Campaign").trim(),
          objective: "Lead Ads",
          lead_target_type: body.leadTargetType === "Seller" ? "Seller" : "Buyer",
          status: "ACTIVE",
          location_label: String(body.locationLabel || "Jacksonville, FL").trim(),
          radius_miles: Math.max(15, Number(body.radiusMiles) || 15),
          budget_type: "Lifetime",
          total_charged_cents: totalChargedCents,
          meta_media_budget_cents: metaMediaBudgetCents,
          platform_fee_cents: platformFeeCents,
          headline: String(body.headline || "").trim(),
          primary_text: String(body.primaryText || "").trim(),
          destination_url: String(body.destinationUrl || "").trim() || null,
          image_url: String(body.imageUrl || "").trim() || null,
          starts_at: startsAt.toISOString(),
          ends_at: endsAt.toISOString(),
        },
      ])
      .select()
      .single();

    if (campErr || !campaign) {
      throw campErr || new Error("Could not create campaign");
    }

    // 2. Deduct Ad Bank balance
    await admin
      .from("tenants")
      .update({ ad_bank_balance_cents: newBalance })
      .eq("id", ctx.tenant.id);

    // 3. Record ledger transaction
    const { data: tx } = await admin
      .from("ad_bank_transactions")
      .insert([
        {
          tenant_id: ctx.tenant.id,
          campaign_id: campaign.id,
          tx_type: "CAMPAIGN_CHARGE",
          amount_cents: -totalChargedCents,
          balance_after_cents: newBalance,
          description: `Launched "${campaign.name}" ($${(
            metaMediaBudgetCents / 100
          ).toFixed(2)} media + $${(platformFeeCents / 100).toFixed(2)} platform)`,
        },
      ])
      .select()
      .single();

    return NextResponse.json({
      success: true,
      campaign,
      balanceCents: newBalance,
      transaction: tx,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to launch campaign" },
      { status: 500 }
    );
  }
}