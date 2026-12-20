import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const GRAPH_VERSION = "v21.0";

async function resolveWorkspace() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Unauthorized", status: 401 };

  let tenantId = "";
  const { data: byId } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  tenantId = byId?.tenant_id || "";
  if (!tenantId && user.email) {
    const { data: byEmail } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || "";
  }

  if (!tenantId) return { error: "Workspace tenant not found.", status: 404 };

  const db =
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY
        )
      : supabase;

  const { data: tenant } = await db
    .from("tenants")
    .select("*")
    .eq("id", tenantId)
    .maybeSingle();

  return { tenantId, tenant, db, userEmail: user.email || "" };
}

async function resolveCoordinates(
  db: any,
  listingId: string | null,
  locationLabel: string
): Promise<{ lat: number; lng: number }> {
  // 1. Check if listing already has coordinates
  if (listingId) {
    const { data: listing } = await db
      .from("listings")
      .select("latitude, longitude")
      .eq("id", listingId)
      .maybeSingle();
    if (
      listing &&
      Number.isFinite(Number(listing.latitude)) &&
      Number.isFinite(Number(listing.longitude))
    ) {
      return {
        lat: Number(listing.latitude),
        lng: Number(listing.longitude),
      };
    }
  }

  // 2. Geocode locationLabel via OpenStreetMap Nominatim
  if (locationLabel.trim()) {
    try {
      const geoUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
        locationLabel.trim()
      )}`;
      const res = await fetch(geoUrl, {
        headers: { "User-Agent": "OperReach-AdStudio/1.0" },
      });
      if (res.ok) {
        const hits = await res.json();
        if (hits?.[0]?.lat && hits?.[0]?.lon) {
          return {
            lat: Number(hits[0].lat),
            lng: Number(hits[0].lon),
          };
        }
      }
    } catch {
      // Fall through to default coordinates
    }
  }

  // 3. Fallback coordinates (Jacksonville, FL)
  return { lat: 30.3322, lng: -81.6557 };
}

async function publishToMetaMarketingApi(params: {
  accessToken: string;
  adAccountId: string;
  pageId: string;
  instagramId?: string | null;
  campaignName: string;
  totalBudgetCents: number;
  durationDays: number;
  radiusMiles: number;
  lat: number;
  lng: number;
  headline: string;
  primaryText: string;
  destinationUrl: string;
  imageUrl?: string | null;
}) {
  const cleanActId = params.adAccountId.replace(/^act_/, "");
  const actPath = `act_${cleanActId}`;
  const initialStatus =
    process.env.META_LAUNCH_PAUSED === "true" ? "PAUSED" : "ACTIVE";

  // 1. Create Special Ad Category (HOUSING) Campaign
  const campBody = new URLSearchParams();
  campBody.set("name", params.campaignName);
  campBody.set("objective", "OUTCOME_TRAFFIC");
  campBody.set("status", initialStatus);
  campBody.set("special_ad_categories", JSON.stringify(["HOUSING"]));
  campBody.set("special_ad_category_country", JSON.stringify(["US"]));
  campBody.set("is_adset_budget_sharing_enabled", "false");
  campBody.set("access_token", params.accessToken);

  const campRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${actPath}/campaigns`,
    { method: "POST", body: campBody }
  );
  const campData = await campRes.json();
  if (!campRes.ok || !campData.id) {
    throw new Error(
      campData?.error?.error_user_msg ||
        campData?.error?.message ||
        "Meta rejected campaign creation."
    );
  }
  const metaCampaignId: string = campData.id;

  // 2. Create Fair-Housing Compliant Ad Set (15+ mile pin drop, no age/gender/zip restrictions)
  const safeRadius = Math.max(15, Math.min(50, Number(params.radiusMiles) || 15));
  const startTimeIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const endTimeIso = new Date(
    Date.now() + Math.max(1, params.durationDays) * 86400 * 1000
  ).toISOString();

  const targeting = {
    geo_locations: {
      custom_locations: [
        {
          latitude: Number(params.lat.toFixed(5)),
          longitude: Number(params.lng.toFixed(5)),
          radius: safeRadius,
          distance_unit: "mile",
        },
      ],
    },
  };

  const adSetBody = new URLSearchParams();
  adSetBody.set("name", `${params.campaignName} — ${safeRadius}mi Housing Set`);
  adSetBody.set("campaign_id", metaCampaignId);
  adSetBody.set("lifetime_budget", String(params.totalBudgetCents));
  adSetBody.set("start_time", startTimeIso);
  adSetBody.set("end_time", endTimeIso);
  adSetBody.set("billing_event", "IMPRESSIONS");
  adSetBody.set("optimization_goal", "LINK_CLICKS");
  adSetBody.set("bid_strategy", "LOWEST_COST_WITHOUT_CAP");
  adSetBody.set("targeting", JSON.stringify(targeting));
  adSetBody.set("status", initialStatus);
  adSetBody.set("access_token", params.accessToken);

  const adSetRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${actPath}/adsets`,
    { method: "POST", body: adSetBody }
  );
  const adSetData = await adSetRes.json();
  if (!adSetRes.ok || !adSetData.id) {
    throw new Error(
      adSetData?.error?.error_user_msg ||
        adSetData?.error?.message ||
        "Meta rejected Ad Set targeting or budget."
    );
  }
  const metaAdSetId: string = adSetData.id;

  // 3. Create Link Ad Creative attached to Agent's Facebook Page (+ optional Instagram account)
  const linkData: Record<string, any> = {
    message: params.primaryText,
    link: params.destinationUrl,
    name: params.headline,
    call_to_action: {
      type: "LEARN_MORE",
      value: { link: params.destinationUrl },
    },
  };
  if (params.imageUrl && /^https?:\/\//i.test(params.imageUrl)) {
    linkData.picture = params.imageUrl;
  }

  const objectStorySpec: Record<string, any> = {
    page_id: params.pageId,
    link_data: linkData,
  };
  if (params.instagramId) {
    objectStorySpec.instagram_actor_id = params.instagramId;
  }

  const creativeBody = new URLSearchParams();
  creativeBody.set("name", `${params.campaignName} — Creative`);
  creativeBody.set("object_story_spec", JSON.stringify(objectStorySpec));
  creativeBody.set("access_token", params.accessToken);

  const creativeRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${actPath}/adcreatives`,
    { method: "POST", body: creativeBody }
  );
  const creativeData = await creativeRes.json();
  if (!creativeRes.ok || !creativeData.id) {
    throw new Error(
      creativeData?.error?.error_user_msg ||
        creativeData?.error?.message ||
        "Meta rejected Ad Creative (check Facebook Page permissions or image URL)."
    );
  }
  const metaCreativeId: string = creativeData.id;

  // 4. Create Ad
  const adBody = new URLSearchParams();
  adBody.set("name", `${params.campaignName} — Ad`);
  adBody.set("adset_id", metaAdSetId);
  adBody.set("creative", JSON.stringify({ creative_id: metaCreativeId }));
  adBody.set("status", initialStatus);
  adBody.set("access_token", params.accessToken);

  const adRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${actPath}/ads`,
    { method: "POST", body: adBody }
  );
  const adData = await adRes.json();
  if (!adRes.ok || !adData.id) {
    throw new Error(
      adData?.error?.error_user_msg ||
        adData?.error?.message ||
        "Meta rejected final Ad creation."
    );
  }

  return {
    metaCampaignId,
    metaAdSetId,
    metaCreativeId,
    metaAdId: adData.id as string,
    status: initialStatus === "PAUSED" ? "PAUSED" : "IN_REVIEW",
  };
}

export async function POST(req: NextRequest) {
  const ctx = await resolveWorkspace();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const { tenantId, tenant, db } = ctx;
  const body = await req.json();

  const listingId: string | null = body.listingId || null;
  const name: string = String(body.name || "OperReach Housing Lead Ad").trim();
  const leadTargetType: "Buyer" | "Seller" =
    body.leadTargetType === "Seller" ? "Seller" : "Buyer";
  const budgetDollars = Math.max(15, Number(body.budgetDollars) || 35);
  const durationDays = Math.max(1, Number(body.durationDays) || 7);
  const radiusMiles = Math.max(15, Number(body.radiusMiles) || 15);
  const locationLabel = String(body.locationLabel || "Jacksonville, FL").trim();
  const headline = String(body.headline || "Tap to View Property Details").trim();
  const primaryText = String(
    body.primaryText || "Tap below to view photos, pricing, and tour times."
  ).trim();
  const destinationUrl = String(
    body.destinationUrl || "https://operreach.com"
  ).trim();
  const imageUrl: string | null = body.imageUrl || null;

  const totalChargedCents = Math.round(budgetDollars * 100);
  const marginPct = Number(tenant?.ad_bank_margin_pct ?? 20);

  // Determine whether agent connected their own Meta Ad Account
  const agentToken: string | null = tenant?.meta_access_token || null;
  const agentAdAccountId: string | null =
    body.metaAdAccountId || tenant?.meta_ad_account_id || null;
  const agentPageId: string | null =
    body.metaPageId || tenant?.meta_page_id || null;
  const agentInstagramId: string | null =
    body.metaInstagramId || tenant?.meta_instagram_id || null;

  const useDirectAgentMeta = Boolean(
    agentToken && agentAdAccountId && agentPageId
  );

  // Master agency fallback credentials (optional)
  const masterToken = process.env.META_SYSTEM_USER_TOKEN || null;
  const masterAdAccount = process.env.META_MASTER_AD_ACCOUNT_ID || null;
  const masterPageId = agentPageId || process.env.META_MASTER_PAGE_ID || null;
  const useMasterMeta = Boolean(
    !useDirectAgentMeta && masterToken && masterAdAccount && masterPageId
  );

  try {
    // MODE A: Direct Agent Facebook Ad Account (Listings-to-Leads model — Meta bills agent directly)
    if (useDirectAgentMeta) {
      const coords = await resolveCoordinates(db, listingId, locationLabel);
      const published = await publishToMetaMarketingApi({
        accessToken: agentToken!,
        adAccountId: agentAdAccountId!,
        pageId: agentPageId!,
        instagramId: agentInstagramId,
        campaignName: name,
        totalBudgetCents: totalChargedCents,
        durationDays,
        radiusMiles,
        lat: coords.lat,
        lng: coords.lng,
        headline,
        primaryText,
        destinationUrl,
        imageUrl,
      });

      const { data: campaign, error: insertErr } = await db
        .from("ad_campaigns")
        .insert([
          {
            tenant_id: tenantId,
            listing_id: listingId,
            name,
            lead_target_type: leadTargetType,
            total_charged_cents: totalChargedCents,
            media_spend_cents: totalChargedCents,
            platform_fee_cents: 0,
            duration_days: durationDays,
            radius_miles: radiusMiles,
            location_label: locationLabel,
            headline,
            primary_text: primaryText,
            destination_url: destinationUrl,
            image_url: imageUrl,
            status: published.status,
            billing_mode: "direct_meta",
            meta_ad_account_id: agentAdAccountId!.replace(/^act_/, ""),
            meta_page_id: agentPageId,
            meta_instagram_id: agentInstagramId,
            meta_campaign_id: published.metaCampaignId,
            meta_adset_id: published.metaAdSetId,
            meta_creative_id: published.metaCreativeId,
            meta_ad_id: published.metaAdId,
          },
        ])
        .select()
        .single();

      if (insertErr) throw new Error(insertErr.message);

      return NextResponse.json({
        success: true,
        billingMode: "direct_meta",
        balanceCents: Number(tenant?.ad_bank_balance_cents || 0),
        campaign,
      });
    }

    // MODE B: Prepaid Ad Bank Wallet Mode
    const currentBalance = Number(tenant?.ad_bank_balance_cents || 0);
    if (currentBalance < totalChargedCents) {
      return NextResponse.json(
        {
          error: `Connect your Facebook Ad Account above, or add at least $${(
            (totalChargedCents - currentBalance) /
            100
          ).toFixed(2)} to your Prepaid Ad Bank to launch this $${budgetDollars} campaign.`,
        },
        { status: 400 }
      );
    }

    const platformFeeCents = Math.round((totalChargedCents * marginPct) / 100);
    const mediaSpendCents = totalChargedCents - platformFeeCents;

    let metaResult: {
      metaCampaignId: string | null;
      metaAdSetId: string | null;
      metaCreativeId: string | null;
      metaAdId: string | null;
      status: string;
    } = {
      metaCampaignId: null,
      metaAdSetId: null,
      metaCreativeId: null,
      metaAdId: null,
      status: "QUEUED_AD_BANK",
    };

    if (useMasterMeta) {
      const coords = await resolveCoordinates(db, listingId, locationLabel);
      const published = await publishToMetaMarketingApi({
        accessToken: masterToken!,
        adAccountId: masterAdAccount!,
        pageId: masterPageId!,
        instagramId: agentInstagramId,
        campaignName: name,
        totalBudgetCents: mediaSpendCents,
        durationDays,
        radiusMiles,
        lat: coords.lat,
        lng: coords.lng,
        headline,
        primaryText,
        destinationUrl,
        imageUrl,
      });
      metaResult = published;
    }

    const nextBalance = currentBalance - totalChargedCents;

    const { error: balErr } = await db
      .from("tenants")
      .update({ ad_bank_balance_cents: nextBalance })
      .eq("id", tenantId);
    if (balErr) throw new Error(balErr.message);

    const { data: campaign, error: campErr } = await db
      .from("ad_campaigns")
      .insert([
        {
          tenant_id: tenantId,
          listing_id: listingId,
          name,
          lead_target_type: leadTargetType,
          total_charged_cents: totalChargedCents,
          media_spend_cents: mediaSpendCents,
          platform_fee_cents: platformFeeCents,
          duration_days: durationDays,
          radius_miles: radiusMiles,
          location_label: locationLabel,
          headline,
          primary_text: primaryText,
          destination_url: destinationUrl,
          image_url: imageUrl,
          status: metaResult.status,
          billing_mode: "ad_bank",
          meta_ad_account_id: masterAdAccount
            ? masterAdAccount.replace(/^act_/, "")
            : null,
          meta_page_id: masterPageId,
          meta_campaign_id: metaResult.metaCampaignId,
          meta_adset_id: metaResult.metaAdSetId,
          meta_creative_id: metaResult.metaCreativeId,
          meta_ad_id: metaResult.metaAdId,
        },
      ])
      .select()
      .single();

    if (campErr) throw new Error(campErr.message);

    const { data: transaction } = await db
      .from("ad_bank_transactions")
      .insert([
        {
          tenant_id: tenantId,
          amount_cents: -totalChargedCents,
          balance_after_cents: nextBalance,
          tx_type: "CAMPAIGN_SPEND",
          description: `Ad Launch: ${name}`,
        },
      ])
      .select()
      .single();

    return NextResponse.json({
      success: true,
      billingMode: "ad_bank",
      balanceCents: nextBalance,
      campaign,
      transaction,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to launch campaign." },
      { status: 500 }
    );
  }
}