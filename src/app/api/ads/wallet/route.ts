import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";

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
    const { data: transactions } = await admin
      .from("ad_bank_transactions")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .order("created_at", { ascending: false })
      .limit(25);

    return NextResponse.json({
      balanceCents: Number(ctx.tenant.ad_bank_balance_cents || 0),
      lowAlertCents: Number(ctx.tenant.ad_bank_low_alert_cents ?? 1500),
      marginPct: Number(ctx.tenant.ad_bank_margin_pct ?? 20),
      autoReload: Boolean(ctx.tenant.ad_bank_auto_reload),
      transactions: transactions || [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to load Ad Bank" },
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

    const body = await request.json().catch(() => ({}));
    const amountDollars = Math.max(25, Math.min(2500, Number(body.amountDollars) || 50));
    const amountCents = Math.round(amountDollars * 100);
    const instantCredit = Boolean(body.instantCredit);

    const stripeKey = process.env.STRIPE_SECRET_KEY;

    // If Stripe is configured and caller is not requesting an owner/test credit, create a Stripe Checkout session
    if (stripeKey && !instantCredit) {
      const params = new URLSearchParams();
      params.append("mode", "payment");
      params.append("success_url", `${SITE_URL}/ads?topup=success&amount=${amountDollars}`);
      params.append("cancel_url", `${SITE_URL}/ads?topup=cancelled`);
      params.append("line_items[0][price_data][currency]", "usd");
      params.append(
        "line_items[0][price_data][product_data][name]",
        `OperReach Ad Bank Top-Up ($${amountDollars})`
      );
      params.append(
        "line_items[0][price_data][unit_amount]",
        String(amountCents)
      );
      params.append("line_items[0][quantity]", "1");
      params.append("metadata[type]", "ad_bank_topup");
      params.append("metadata[tenantId]", ctx.tenant.id);
      params.append("metadata[amountCents]", String(amountCents));

      const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      });
      const session = await stripeRes.json();
      if (!stripeRes.ok || !session.url) {
        return NextResponse.json(
          { error: session?.error?.message || "Stripe checkout failed" },
          { status: 400 }
        );
      }
      return NextResponse.json({ checkoutUrl: session.url });
    }

    // Instant credit (for owner testing or when Stripe key isn't set yet)
    const admin = getAdmin();
    const newBalance = Number(ctx.tenant.ad_bank_balance_cents || 0) + amountCents;

    await admin
      .from("tenants")
      .update({ ad_bank_balance_cents: newBalance })
      .eq("id", ctx.tenant.id);

    const { data: tx } = await admin
      .from("ad_bank_transactions")
      .insert([
        {
          tenant_id: ctx.tenant.id,
          tx_type: "TOP_UP",
          amount_cents: amountCents,
          balance_after_cents: newBalance,
          description: `Ad Bank Top-Up (+$${amountDollars.toFixed(2)})`,
        },
      ])
      .select()
      .single();

    return NextResponse.json({
      success: true,
      balanceCents: newBalance,
      transaction: tx,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Top-up failed" },
      { status: 500 }
    );
  }
}