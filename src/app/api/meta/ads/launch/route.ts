import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const GRAPH_VERSION = "v21.0";
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      tenantId,
      listingId,
      dailyBudgetDollars = 15,
      headline,
      primaryText,
      destinationUrl,
      metaAccessToken: overrideToken,
      metaAdAccountId: overrideAdAccount,
      metaPageId: overridePageId,
      saveCredentials = false,
      pausedOnLaunch = false,
    } = body;

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const [{ data: tenant }, { data: listing }] = await Promise.all([
      tenantId
        ? supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle()
        : Promise.resolve({ data: null }),
      listingId
        ? supabase.from("listings").select("*").eq("id", listingId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const accessToken = (
      overrideToken ||
      tenant?.meta_access_token ||
      tenant?.facebook_access_token ||
      process.env.META_SYSTEM_USER_TOKEN ||
      ""
    ).trim();

    const rawAdAccount = (
      overrideAdAccount ||
      tenant?.meta_ad_account_id ||
      process.env.META_AD_ACCOUNT_ID ||
      ""
    ).trim();

    const pageId = (
      overridePageId ||
      tenant?.meta_page_id ||
      tenant?.facebook_page_id ||
      process.env.META_PAGE_ID ||
      ""
    ).trim();

    if (
      saveCredentials &&
      tenantId &&
      (overrideToken || overrideAdAccount || overridePageId)
    ) {
      await supabase
        .from("tenants")
        .update({
          ...(overrideToken ? { meta_access_token: overrideToken.trim() } : {}),
          ...(overrideAdAccount
            ? { meta_ad_account_id: overrideAdAccount.trim() }
            : {}),
          ...(overridePageId ? { meta_page_id: overridePageId.trim() } : {}),
        })
        .eq("id", tenantId);
    }

    if (!accessToken || !rawAdAccount || !pageId) {
      return NextResponse.json(
        {
          needsCredentials: true,
          error:
            "Enter your Meta Access Token, Ad Account ID (act_...), and Facebook Page ID once below to launch FB & IG ads directly from OperReach.",
        },
        { status: 400 }
      );
    }

    const adAccountId = rawAdAccount.startsWith("act_")
      ? rawAdAccount
      : `act_${rawAdAccount}`;

    const targetUrl =
      destinationUrl ||
      (listing?.id
        ? `${SITE_URL}/p/${listing.id}`
        : `${SITE_URL}/valuation/${tenantId}`);
    const adHeadline =
      headline ||
      (listing?.address
        ? `Just Listed: ${listing.address}`
        : "Free Local Home Value Estimate");
    const adBody =
      primaryText ||
      (listing?.address
        ? `Unlock all property photos, pricing details, and private showing times for ${listing.address}.`
        : "See what your property is worth in today's market with recent neighborhood comparable sales.");
    const campaignStatus = pausedOnLaunch ? "PAUSED" : "ACTIVE";
    const dailyBudgetCents = Math.max(
      500,
      Math.round(Number(dailyBudgetDollars || 15) * 100)
    );

    // 1. Create Special Ad Category (HOUSING) Campaign
    const campRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${adAccountId}/campaigns`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `OperReach • ${adHeadline}`.slice(0, 120),
          objective: "OUTCOME_TRAFFIC",
          status: campaignStatus,
          special_ad_categories: ["HOUSING"],
          special_ad_category_country: ["US"],
          access_token: accessToken,
        }),
      }
    );
    const campData = await campRes.json();
    if (!campRes.ok || !campData.id) {
      return NextResponse.json(
        {
          error:
            campData?.error?.error_user_msg ||
            campData?.error?.message ||
            "Meta API rejected campaign creation.",
        },
        { status: 400 }
      );
    }

    // 2. Create Housing-Compliant Ad Set (15mi radius or US geo)
    const targeting: Record<string, any> =
      listing?.latitude && listing?.longitude
        ? {
            geo_locations: {
              custom_locations: [
                {
                  latitude: Number(listing.latitude),
                  longitude: Number(listing.longitude),
                  radius: 15,
                  distance_unit: "mile",
                },
              ],
            },
          }
        : {
            geo_locations: { countries: ["US"] },
          };

    const adSetRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${adAccountId}/adsets`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `OperReach FB+IG Housing Set • ${
            listing?.address || "Lead Gen"
          }`.slice(0, 120),
          campaign_id: campData.id,
          daily_budget: dailyBudgetCents,
          billing_event: "IMPRESSIONS",
          optimization_goal: "LINK_CLICKS",
          bid_strategy: "LOWEST_COST_WITHOUT_CAP",
          destination_type: "WEBSITE",
          targeting,
          status: campaignStatus,
          access_token: accessToken,
        }),
      }
    );
    const adSetData = await adSetRes.json();
    if (!adSetRes.ok || !adSetData.id) {
      return NextResponse.json(
        {
          error:
            adSetData?.error?.error_user_msg ||
            adSetData?.error?.message ||
            "Meta Campaign created, but Ad Set failed.",
          campaignId: campData.id,
        },
        { status: 400 }
      );
    }

    // 3. Create Ad Creative Linking Directly to Your OperReach Capture Page
    const linkData: Record<string, any> = {
      link: targetUrl,
      message: adBody,
      name: adHeadline,
      call_to_action: {
        type: "LEARN_MORE",
        value: { link: targetUrl },
      },
    };
    if (listing?.image_url) {
      linkData.picture = listing.image_url;
    }

    const creativeRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${adAccountId}/adcreatives`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Creative • ${adHeadline}`.slice(0, 100),
          object_story_spec: {
            page_id: pageId,
            link_data: linkData,
          },
          access_token: accessToken,
        }),
      }
    );
    const creativeData = await creativeRes.json();
    if (!creativeRes.ok || !creativeData.id) {
      return NextResponse.json(
        {
          error:
            creativeData?.error?.error_user_msg ||
            creativeData?.error?.message ||
            "Meta Ad Set created, but Ad Creative failed (ensure image URL is publicly reachable).",
          campaignId: campData.id,
          adSetId: adSetData.id,
        },
        { status: 400 }
      );
    }

    // 4. Create the Live Facebook + Instagram Ad
    const adRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${adAccountId}/ads`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Ad • ${adHeadline}`.slice(0, 100),
          adset_id: adSetData.id,
          creative: { creative_id: creativeData.id },
          status: campaignStatus,
          access_token: accessToken,
        }),
      }
    );
    const adData = await adRes.json();
    if (!adRes.ok || !adData.id) {
      return NextResponse.json(
        {
          error:
            adData?.error?.error_user_msg ||
            adData?.error?.message ||
            "Failed to finalize Meta Ad.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      campaignId: campData.id,
      adSetId: adSetData.id,
      adId: adData.id,
      status: campaignStatus,
      dailyBudgetDollars,
      destinationUrl: targetUrl,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Meta API launch error" },
      { status: 500 }
    );
  }
}