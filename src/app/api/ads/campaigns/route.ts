import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const GRAPH_VERSION = "v21.0";

const ALLOWED_CTAS = new Set([
  "LEARN_MORE",
  "SIGN_UP",
  "DOWNLOAD",
  "APPLY_NOW",
]);

const LEAD_ACTION_TYPES = new Set([
  "lead",
  "onsite_conversion.lead_grouped",
  "offsite_conversion.fb_pixel_lead",
  "leadgen_grouped",
]);

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 10000
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveWorkspace() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Unauthorized", status: 401 };

  let tenantId = "";
  let userRole = "";

  const { data: byId } = await supabase
    .from("users")
    .select("tenant_id, role")
    .eq("id", user.id)
    .maybeSingle();

  tenantId = byId?.tenant_id || "";
  userRole = String(byId?.role || "").toLowerCase();

  if (!tenantId && user.email) {
    const { data: byEmail } = await supabase
      .from("users")
      .select("tenant_id, role")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = byEmail?.tenant_id || "";
    if (!userRole) userRole = String(byEmail?.role || "").toLowerCase();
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

  const [{ data: tenant }, { data: earliestUser }] = await Promise.all([
    db.from("tenants").select("*").eq("id", tenantId).maybeSingle(),
    db
      .from("users")
      .select("id")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);

  const isRestrictedRole = [
    "agent",
    "member",
    "assistant",
    "associate",
    "concierge",
    "staff",
  ].includes(userRole);

  const isOriginalOwner =
    Boolean(earliestUser?.id && earliestUser.id === user.id) ||
    Boolean(tenant?.owner_id && tenant.owner_id === user.id) ||
    userRole === "owner" ||
    userRole === "admin";

  const isWorkspaceAdmin = isOriginalOwner || !isRestrictedRole;

  return {
    tenantId,
    tenant,
    db,
    userEmail: user.email || "",
    isWorkspaceAdmin,
  };
}

function resolveCampaignAccessToken(campaign: any, tenant: any): string | null {
  if (campaign?.billing_mode === "ad_bank") {
    return (
      process.env.META_SYSTEM_USER_TOKEN || tenant?.meta_access_token || null
    );
  }
  return (
    tenant?.meta_access_token || process.env.META_SYSTEM_USER_TOKEN || null
  );
}

function parseInsightMetrics(insightRow: any) {
  const spendDollars = Number(insightRow?.spend || 0);
  const spendCents = Math.round(spendDollars * 100);
  const impressions = Number(insightRow?.impressions || 0);
  const reach = Number(insightRow?.reach || 0);
  const clicks = Number(insightRow?.clicks || 0);

  let leads = 0;
  if (Array.isArray(insightRow?.actions)) {
    const primaryLead = insightRow.actions.find(
      (a: any) => a?.action_type === "lead"
    );
    if (primaryLead) {
      leads = Number(primaryLead.value || 0);
    } else {
      for (const act of insightRow.actions) {
        if (LEAD_ACTION_TYPES.has(String(act?.action_type || ""))) {
          leads += Number(act?.value || 0);
        }
      }
    }
  }

  return { spendDollars, spendCents, impressions, reach, clicks, leads };
}

function sumInsightRows(rows: any[]) {
  return rows.reduce(
    (acc, row) => {
      const m = parseInsightMetrics(row);
      return {
        spendDollars: Number((acc.spendDollars + m.spendDollars).toFixed(2)),
        spendCents: acc.spendCents + m.spendCents,
        impressions: acc.impressions + m.impressions,
        reach: acc.reach + m.reach,
        clicks: acc.clicks + m.clicks,
        leads: acc.leads + m.leads,
      };
    },
    { spendDollars: 0, spendCents: 0, impressions: 0, reach: 0, clicks: 0, leads: 0 }
  );
}

function pickHigherMetrics(
  a: ReturnType<typeof parseInsightMetrics>,
  b: ReturnType<typeof parseInsightMetrics>
) {
  const spendDollars = Math.max(a.spendDollars, b.spendDollars);
  return {
    spendDollars,
    spendCents: Math.max(a.spendCents, b.spendCents),
    impressions: Math.max(a.impressions, b.impressions),
    reach: Math.max(a.reach, b.reach),
    clicks: Math.max(a.clicks, b.clicks),
    leads: Math.max(a.leads, b.leads),
  };
}

async function fetchEntityInsightsEdge(
  entityId: string,
  accessToken: string,
  datePreset: "maximum" | "today"
) {
  try {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
      entityId
    )}/insights?date_preset=${datePreset}&fields=spend,impressions,reach,clicks,actions&access_token=${encodeURIComponent(
      accessToken
    )}`;
    const res = await fetchWithTimeout(url, { cache: "no-store" }, 8000);
    const json = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(json?.data) && json.data.length > 0) {
      return sumInsightRows(json.data);
    }
  } catch {}
  return null;
}

async function fetchMetaCampaignLiveSnapshot(
  metaCampaignId: string,
  accessToken: string,
  metaAdSetId?: string | null,
  metaAdId?: string | null
) {
  const richFields =
    "status,effective_status,stop_time,insights.date_preset(maximum){spend,impressions,reach,clicks,actions},adsets.limit(10){id,status,effective_status,insights.date_preset(maximum){spend,impressions,reach,clicks,actions}},ads.limit(10){id,status,effective_status,insights.date_preset(maximum){spend,impressions,reach,clicks,actions}}";
  const basicFields =
    "status,effective_status,stop_time,insights.date_preset(maximum){spend,impressions,reach,clicks,actions}";

  const requestNode = async (fields: string) => {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
      metaCampaignId
    )}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(
      accessToken
    )}`;
    const res = await fetchWithTimeout(url, { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok && !json?.error, json };
  };

  let attempt = await requestNode(richFields);
  if (!attempt.ok) {
    attempt = await requestNode(basicFields);
  }
  if (!attempt.ok) {
    throw new Error(
      attempt.json?.error?.error_user_msg ||
        attempt.json?.error?.message ||
        "Unable to fetch Meta campaign insights."
    );
  }

  const json = attempt.json;
  let metrics = parseInsightMetrics(json?.insights?.data?.[0] || {});

  const adSetRows = (json?.adsets?.data || [])
    .map((s: any) => s?.insights?.data?.[0])
    .filter(Boolean);
  if (adSetRows.length > 0) {
    metrics = pickHigherMetrics(metrics, sumInsightRows(adSetRows));
  }

  const adRows = (json?.ads?.data || [])
    .map((a: any) => a?.insights?.data?.[0])
    .filter(Boolean);
  if (adRows.length > 0) {
    metrics = pickHigherMetrics(metrics, sumInsightRows(adRows));
  }

  // Brand-new same-day campaigns often return empty on campaign maximum rollup; check today & child edges
  if (metrics.impressions === 0 && metrics.spendCents === 0) {
    const fallbacks = await Promise.all([
      fetchEntityInsightsEdge(metaCampaignId, accessToken, "today"),
      metaAdSetId
        ? fetchEntityInsightsEdge(metaAdSetId, accessToken, "maximum")
        : Promise.resolve(null),
      metaAdId
        ? fetchEntityInsightsEdge(metaAdId, accessToken, "maximum")
        : Promise.resolve(null),
    ]);
    for (const fb of fallbacks) {
      if (fb) metrics = pickHigherMetrics(metrics, fb);
    }
  }

  const adStatuses: string[] = (json?.ads?.data || []).map((a: any) =>
    String(a?.effective_status || a?.status || "").toUpperCase()
  );
  const adSetStatuses: string[] = (json?.adsets?.data || []).map((s: any) =>
    String(s?.effective_status || s?.status || "").toUpperCase()
  );
  const campEffective = String(
    json?.effective_status || json?.status || "UNKNOWN"
  ).toUpperCase();

  let rawEffective = campEffective;
  if (
    campEffective !== "PAUSED" &&
    campEffective !== "ARCHIVED" &&
    campEffective !== "DELETED" &&
    campEffective !== "COMPLETED"
  ) {
    if (
      adStatuses.includes("DISAPPROVED") ||
      adSetStatuses.includes("DISAPPROVED")
    ) {
      rawEffective = "DISAPPROVED";
    } else if (
      adStatuses.some(
        (s) => s.includes("REVIEW") || s === "IN_PROCESS" || s === "PREAPPROVED"
      ) ||
      adSetStatuses.some((s) => s.includes("REVIEW") || s === "IN_PROCESS")
    ) {
      rawEffective = "PENDING_REVIEW";
    } else if (
      adStatuses.some((s) => s === "WITH_ISSUES" || s === "PENDING_BILLING_INFO") ||
      adSetStatuses.some((s) => s === "WITH_ISSUES" || s === "PENDING_BILLING_INFO")
    ) {
      rawEffective = "WITH_ISSUES";
    } else if (
      adStatuses.length > 0 &&
      adStatuses.every(
        (s) => s === "PAUSED" || s === "CAMPAIGN_PAUSED" || s === "ADSET_PAUSED"
      )
    ) {
      rawEffective = "PAUSED";
    }
  }

  const cplDollars =
    metrics.leads > 0
      ? Number((metrics.spendDollars / metrics.leads).toFixed(2))
      : 0;

  return {
    metaStatus: String(json?.status || "").toUpperCase(),
    effectiveStatus: rawEffective,
    campaignEffectiveStatus: campEffective,
    adEffectiveStatuses: adStatuses,
    spendCents: metrics.spendCents,
    spendDollars: metrics.spendDollars,
    impressions: metrics.impressions,
    reach: metrics.reach,
    clicks: metrics.clicks,
    leads: metrics.leads,
    cplDollars,
    syncedAt: new Date().toISOString(),
  };
}
async function resolveCoordinates(
  db: any,
  listingId: string | null,
  locationLabel: string
): Promise<{ lat: number; lng: number }> {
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

  const primaryLocation = locationLabel.split("•")[0]?.trim() || locationLabel;
  if (primaryLocation) {
    try {
      const geoUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
        primaryLocation
      )}`;
      const res = await fetchWithTimeout(geoUrl, {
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

  return { lat: 30.3322, lng: -81.6557 };
}

async function resolvePageAccessToken(
  userAccessToken: string,
  pageId: string,
  storedPageToken?: string | null
): Promise<string | null> {
  if (storedPageToken) return storedPageToken;
  try {
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,access_token&limit=50&access_token=${encodeURIComponent(
        userAccessToken
      )}`
    );
    const data = await res.json();
    const matched = (data?.data || []).find((p: any) => p.id === pageId);
    return matched?.access_token || null;
  } catch {
    return null;
  }
}

function normalizePropertyGalleryUrl(url: string, leadTargetType: "Buyer" | "Seller"): string {
  const clean = String(url || "").trim();
  if (leadTargetType !== "Buyer" || !clean) return clean;
  try {
    const parsed = new URL(clean);
    if (/^\/p\/[^/]+\/?$/i.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(/\/$/, "") + "/photos";
      return parsed.toString();
    }
  } catch {}
  return clean;
}

async function createMetaNativeInstantForm(params: {
  pageId: string;
  pageAccessToken: string;
  campaignName: string;
  leadTargetType: "Buyer" | "Seller";
  destinationUrl: string;
  privacyPolicyUrl: string;
  agentLabel?: string;
}): Promise<{ formId: string | null; fallbackNote: string | null }> {
  try {
    const stamp = new Date()
      .toISOString()
      .replace(/[-:T.Z]/g, "")
      .slice(0, 12);
    const formName = `OperReach ${params.leadTargetType} — ${params.campaignName.slice(
      0,
      36
    )} (${stamp})`;

    const finalDestUrl = normalizePropertyGalleryUrl(
      params.destinationUrl,
      params.leadTargetType
    );

    const buyerQuestions = [
      {
        type: "CUSTOM",
        key: "move_timeline",
        label: "When are you hoping to move?",
        options: [
          { value: "ASAP / 0-3 months", key: "asap_0_3" },
          { value: "3-6 months", key: "3_6_months" },
          { value: "6-12 months", key: "6_12_months" },
          { value: "Just browsing", key: "just_browsing" },
        ],
      },
      {
        type: "CUSTOM",
        key: "financing_status",
        label: "How are you planning to purchase?",
        options: [
          { value: "Pre-approved", key: "pre_approved" },
          { value: "Paying cash", key: "cash" },
          { value: "Still exploring lenders", key: "exploring" },
        ],
      },
      { type: "FULL_NAME" },
      { type: "PHONE" },
      { type: "EMAIL" },
    ];

    const sellerQuestions = [
      {
        type: "CUSTOM",
        key: "property_address",
        label: "What is the street address of your property?",
      },
      {
        type: "CUSTOM",
        key: "seller_intent",
        label: "What are you mainly looking for right now?",
        options: [
          { value: "Curious about current value", key: "curious_value" },
          { value: "Thinking of selling in 3-6 months", key: "selling_3_6" },
          { value: "Ready to sell soon", key: "ready_soon" },
        ],
      },
      { type: "FULL_NAME" },
      { type: "PHONE" },
      { type: "EMAIL" },
    ];

    const questions =
      params.leadTargetType === "Seller" ? sellerQuestions : buyerQuestions;

    const thankYouTitle =
      params.leadTargetType === "Seller"
        ? "Got Your Request — Pulling Local Comps Now!"
        : "Your Photos Are Unlocked! Tap Below to View";

    const thankYouBody =
      params.leadTargetType === "Seller"
        ? "Watch for a quick text from Alex in the next minute to confirm your property details, or tap below to view the valuation page."
        : "Tap below to open the full unlocked photo gallery & pricing right now — Alex also texted you a direct copy!";

    const teamName = params.agentLabel || "our real estate team";

    const buildBody = (includeHigherIntentAndDisclaimer: boolean) => {
      const fb = new URLSearchParams();
      fb.set("name", formName);
      fb.set("locale", "EN_US");
      fb.set("questions", JSON.stringify(questions));
      fb.set(
        "question_page_custom_headline",
        params.leadTargetType === "Seller"
          ? "Where should Alex text your home value report?"
          : "Where should Alex text the full photo gallery & pricing?"
      );
      if (includeHigherIntentAndDisclaimer) {
        fb.set("is_optimized_for_quality", "true");
        fb.set(
          "custom_disclaimer",
          JSON.stringify({
            title: "SMS & Call Consent",
            body: {
              text: `By submitting, you agree to receive automated and manual calls and texts from ${teamName} about your inquiry. Reply STOP anytime to opt out.`,
            },
          })
        );
      }
      fb.set(
        "privacy_policy",
        JSON.stringify({
          url: params.privacyPolicyUrl,
          link_text: "Privacy Policy & Data Deletion",
        })
      );
      fb.set("follow_up_action_url", finalDestUrl);
      fb.set(
        "thank_you_page",
        JSON.stringify({
          title: thankYouTitle,
          body: thankYouBody,
          button_type: "VIEW_WEBSITE",
          button_text:
            params.leadTargetType === "Seller"
              ? "View Valuation Tool"
              : "View All Photos & Price",
          website_url: finalDestUrl,
        })
      );
      fb.set("access_token", params.pageAccessToken);
      return fb;
    };

    let res = await fetchWithTimeout(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
        params.pageId
      )}/leadgen_forms`,
      { method: "POST", body: buildBody(true) }
    );
    let json = await res.json().catch(() => ({}));

    // Safe fallback if a specific Meta Page version rejects custom_disclaimer or quality flag
    if (!res.ok || !json?.id) {
      res = await fetchWithTimeout(
        `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
          params.pageId
        )}/leadgen_forms`,
        { method: "POST", body: buildBody(false) }
      );
      json = await res.json().catch(() => ({}));
    }

    if (res.ok && json?.id) {
      return { formId: String(json.id), fallbackNote: null };
    }

    const reason =
      json?.error?.error_user_msg ||
      json?.error?.message ||
      "Instant Form creation requires accepting Facebook Page Lead Ads Terms.";
    return { formId: null, fallbackNote: reason };
  } catch (err: any) {
    return {
      formId: null,
      fallbackNote: err?.message || "Could not create Meta Instant Form.",
    };
  }
}

async function renderAndStoreFlattenedBanner(params: {
  origin: string;
  db: any;
  tenantId: string;
  tenant: any;
  userEmail: string;
  rawImageUrl: string | null;
  extraMediaUrls?: string[];
  bannerTemplate: string;
  transition: string;
  bannerTitle: string;
  bannerSubtitle: string;
  bannerColor: string;
}): Promise<string | null> {
  const {
    origin,
    db,
    tenantId,
    tenant,
    userEmail,
    rawImageUrl,
    extraMediaUrls,
    bannerTemplate,
    transition,
    bannerTitle,
    bannerSubtitle,
    bannerColor,
  } = params;

  if (!rawImageUrl || !/^https?:\/\//i.test(rawImageUrl)) {
    return null;
  }
  if (!bannerTemplate || bannerTemplate === "none") {
    return rawImageUrl;
  }

  const renderUrl = new URL(`${origin}/api/ads/render-banner`);
  renderUrl.searchParams.set("template", bannerTemplate);
  renderUrl.searchParams.set("transition", transition);
  renderUrl.searchParams.set("imageUrl", rawImageUrl);
  if (extraMediaUrls?.[0]) {
    renderUrl.searchParams.set("imageUrl2", extraMediaUrls[0]);
  }
  if (extraMediaUrls?.[1]) {
    renderUrl.searchParams.set("imageUrl3", extraMediaUrls[1]);
  }
  renderUrl.searchParams.set("title", bannerTitle);
  renderUrl.searchParams.set("subtitle", bannerSubtitle);
  renderUrl.searchParams.set("color", bannerColor);
  renderUrl.searchParams.set(
    "agentName",
    tenant?.agent_name || userEmail.split("@")[0] || "Licensed Realtor"
  );
  renderUrl.searchParams.set(
    "brokerage",
    tenant?.brokerage || tenant?.name || ""
  );
  renderUrl.searchParams.set(
    "phone",
    tenant?.twilio_phone_number || tenant?.business_phone || ""
  );
  renderUrl.searchParams.set("email", userEmail);
  if (tenant?.agent_headshot_url) {
    renderUrl.searchParams.set("headshotUrl", tenant.agent_headshot_url);
  }
  if (tenant?.brokerage_logo_url) {
    renderUrl.searchParams.set("logoUrl", tenant.brokerage_logo_url);
  }

  try {
    const imgRes = await fetchWithTimeout(renderUrl.toString(), {}, 12000);
    if (!imgRes.ok) {
      return rawImageUrl;
    }
    const pngBuffer = Buffer.from(await imgRes.arrayBuffer());
    const storagePath = `${tenantId}/ad-banners/ad-${Date.now()}.png`;

    const { error: uploadErr } = await db.storage
      .from("branding")
      .upload(storagePath, pngBuffer, {
        contentType: "image/png",
        cacheControl: "31536000",
        upsert: true,
      });

    if (uploadErr) {
      return renderUrl.toString();
    }

    const { data: pub } = db.storage.from("branding").getPublicUrl(storagePath);
    return pub?.publicUrl || renderUrl.toString();
  } catch {
    return rawImageUrl;
  }
}

async function publishToMetaMarketingApi(params: {
  accessToken: string;
  pageAccessToken?: string | null;
  adAccountId: string;
  pageId: string;
  instagramId?: string | null;
  campaignName: string;
  leadTargetType: "Buyer" | "Seller";
  leadCaptureMode: string;
  privacyPolicyUrl: string;
  totalBudgetCents: number;
  durationDays: number;
  radiusMiles: number;
  lat: number;
  lng: number;
  headline: string;
  linkDescription: string;
  ctaType: string;
  primaryText: string;
  destinationUrl: string;
  imageUrl?: string | null;
  carouselUrls?: string[];
}) {
  const cleanActId = params.adAccountId.replace(/^act_/, "");
  const actPath = `act_${cleanActId}`;
  const initialStatus = "ACTIVE";
  const safeCta = ALLOWED_CTAS.has(params.ctaType)
    ? params.ctaType
    : "LEARN_MORE";

  let metaFormId: string | null = null;
  let instantFormNote: string | null = null;

  if (params.leadCaptureMode === "instant_form") {
    const resolvedPageToken = await resolvePageAccessToken(
      params.accessToken,
      params.pageId,
      params.pageAccessToken
    );

    if (resolvedPageToken) {
      const formResult = await createMetaNativeInstantForm({
        pageId: params.pageId,
        pageAccessToken: resolvedPageToken,
        campaignName: params.campaignName,
        leadTargetType: params.leadTargetType,
        destinationUrl: params.destinationUrl,
        privacyPolicyUrl: params.privacyPolicyUrl,
      });
      metaFormId = formResult.formId;
      instantFormNote = formResult.fallbackNote;
    } else {
      instantFormNote =
        "Page token unavailable for native form creation — launched with OperReach Capture Page link.";
    }
  }

  const useNativeLeadObjective = Boolean(metaFormId);

  const campBody = new URLSearchParams();
  campBody.set("name", params.campaignName);
  campBody.set(
    "objective",
    useNativeLeadObjective ? "OUTCOME_LEADS" : "OUTCOME_TRAFFIC"
  );
  campBody.set("status", initialStatus);
  campBody.set("special_ad_categories", JSON.stringify(["HOUSING"]));
  campBody.set("special_ad_category_country", JSON.stringify(["US"]));
  campBody.set("is_adset_budget_sharing_enabled", "false");
  campBody.set("access_token", params.accessToken);

  const campRes = await fetchWithTimeout(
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

  const safeRadius = Math.max(
    15,
    Math.min(50, Number(params.radiusMiles) || 15)
  );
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
  if (useNativeLeadObjective) {
    adSetBody.set("destination_type", "ON_AD");
    adSetBody.set("optimization_goal", "LEAD_GENERATION");
    adSetBody.set(
      "promoted_object",
      JSON.stringify({ page_id: params.pageId })
    );
  } else {
    adSetBody.set("optimization_goal", "LINK_CLICKS");
  }
  adSetBody.set("bid_strategy", "LOWEST_COST_WITHOUT_CAP");
  adSetBody.set("targeting", JSON.stringify(targeting));
  adSetBody.set("status", initialStatus);
  adSetBody.set("access_token", params.accessToken);

  const adSetRes = await fetchWithTimeout(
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

  const validCarousel = (params.carouselUrls || []).filter((u) =>
    /^https?:\/\//i.test(u)
  );

  const ctaValue = metaFormId
    ? { lead_gen_form_id: metaFormId }
    : { link: params.destinationUrl };

  const creativeLink = metaFormId ? "https://fb.me/" : params.destinationUrl;

  let linkData: Record<string, any>;
  if (validCarousel.length >= 2) {
    linkData = {
      message: params.primaryText,
      link: creativeLink,
      child_attachments: validCarousel.slice(0, 5).map((picUrl, index) => ({
        link: creativeLink,
        name:
          index === 0
            ? params.headline
            : `Photo ${index + 1} — ${params.headline}`,
        ...(params.linkDescription
          ? { description: params.linkDescription }
          : {}),
        picture: picUrl,
        call_to_action: {
          type: safeCta,
          value: ctaValue,
        },
      })),
    };
  } else {
    linkData = {
      message: params.primaryText,
      link: creativeLink,
      name: params.headline,
      ...(params.linkDescription
        ? { description: params.linkDescription }
        : {}),
      call_to_action: {
        type: safeCta,
        value: ctaValue,
      },
    };
    if (params.imageUrl && /^https?:\/\//i.test(params.imageUrl)) {
      linkData.picture = params.imageUrl;
    }
  }

  const cleanInstagramId = /^\d{5,}$/.test(
    String(params.instagramId || "").trim()
  )
    ? String(params.instagramId).trim()
    : null;

  const submitCreative = async (includeInstagram: boolean) => {
    const spec: Record<string, any> = {
      page_id: params.pageId,
      link_data: linkData,
    };
    if (includeInstagram && cleanInstagramId) {
      spec.instagram_actor_id = cleanInstagramId;
    }

    const creativeBody = new URLSearchParams();
    creativeBody.set("name", `${params.campaignName} — Creative`);
    creativeBody.set("object_story_spec", JSON.stringify(spec));
    creativeBody.set("access_token", params.accessToken);

    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${GRAPH_VERSION}/${actPath}/adcreatives`,
      { method: "POST", body: creativeBody }
    );
    const data = await res.json();
    return { ok: res.ok, data };
  };

  let creativeAttempt = await submitCreative(Boolean(cleanInstagramId));

  if (
    (!creativeAttempt.ok || !creativeAttempt.data?.id) &&
    cleanInstagramId &&
    /instagram_actor_id|instagram_user_id|instagram account/i.test(
      String(
        creativeAttempt.data?.error?.message ||
          creativeAttempt.data?.error?.error_user_msg ||
          ""
      )
    )
  ) {
    creativeAttempt = await submitCreative(false);
  }

  const creativeData = creativeAttempt.data;
  if (!creativeAttempt.ok || !creativeData?.id) {
    throw new Error(
      creativeData?.error?.error_user_msg ||
        creativeData?.error?.message ||
        "Meta rejected Ad Creative (check Facebook Page permissions or image URL)."
    );
  }
  const metaCreativeId: string = creativeData.id;

  const adBody = new URLSearchParams();
  adBody.set("name", `${params.campaignName} — Ad`);
  adBody.set("adset_id", metaAdSetId);
  adBody.set("creative", JSON.stringify({ creative_id: metaCreativeId }));
  adBody.set("status", initialStatus);
  adBody.set("access_token", params.accessToken);

  const adRes = await fetchWithTimeout(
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
    metaFormId,
    instantFormNote,
    status: "IN_REVIEW",
  };
}

// GET /api/ads/campaigns -> Sync live Meta status, spend, views/impressions, reach, clicks & leads
export async function GET(req: NextRequest) {
  const ctx = await resolveWorkspace();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const { tenantId, tenant, db } = ctx;
  const targetCampaignId = req.nextUrl.searchParams.get("campaignId");

  let query = db
    .from("ad_campaigns")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false })
    .limit(30);

  if (targetCampaignId) {
    query = query.eq("id", targetCampaignId);
  }

  const { data: campaigns, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = campaigns || [];
  const enriched = await Promise.all(
    rows.map(async (camp: any) => {
      if (!camp.meta_campaign_id) {
        return camp;
      }

      const token = resolveCampaignAccessToken(camp, tenant);
      if (!token) {
        return camp;
      }

      try {
        const live = await fetchMetaCampaignLiveSnapshot(
          String(camp.meta_campaign_id),
          token,
          camp.meta_adset_id ? String(camp.meta_adset_id) : null,
          camp.meta_ad_id ? String(camp.meta_ad_id) : null
        );

        let nextStatus = camp.status;
        if (live.effectiveStatus === "PAUSED" || live.metaStatus === "PAUSED") {
          nextStatus = "PAUSED";
        } else if (live.effectiveStatus === "ACTIVE") {
          nextStatus = "ACTIVE";
        } else if (
          live.effectiveStatus.includes("REVIEW") ||
          live.effectiveStatus === "PENDING_REVIEW" ||
          live.effectiveStatus === "WITH_ISSUES"
        ) {
          nextStatus = "IN_REVIEW";
        } else if (
          live.effectiveStatus === "ARCHIVED" ||
          live.effectiveStatus === "COMPLETED"
        ) {
          nextStatus = "COMPLETED";
        } else if (live.effectiveStatus === "DISAPPROVED") {
          nextStatus = "DISAPPROVED";
        }

        const budgetCapCents = Number(
          camp.media_spend_cents || camp.total_charged_cents || 0
        );
        const createdMs = camp.created_at
          ? new Date(camp.created_at).getTime()
          : 0;
        const durationMs = Number(camp.duration_days || 7) * 86400 * 1000;
        const isPastDuration =
          createdMs > 0 && Date.now() > createdMs + durationMs;
        const isBudgetSpent =
          budgetCapCents > 0 && live.spendCents >= budgetCapCents - 5;

        if ((isPastDuration || isBudgetSpent) && nextStatus !== "PAUSED") {
          nextStatus = "COMPLETED";
        }

        const nextImpressions = Math.max(
          Number(camp.impressions_count || 0),
          live.impressions
        );
        const nextReach = Math.max(Number(camp.reach_count || 0), live.reach);
        const nextClicks = Math.max(
          Number(camp.clicks_count || 0),
          live.clicks
        );
        const nextLeads = Math.max(Number(camp.leads_count || 0), live.leads);

        const metricsChanged =
          nextStatus !== camp.status ||
          nextImpressions !== Number(camp.impressions_count || 0) ||
          nextReach !== Number(camp.reach_count || 0) ||
          nextClicks !== Number(camp.clicks_count || 0) ||
          nextLeads !== Number(camp.leads_count || 0);

        if (metricsChanged) {
          const { error: fullUpdErr } = await db
            .from("ad_campaigns")
            .update({
              status: nextStatus,
              impressions_count: nextImpressions,
              reach_count: nextReach,
              clicks_count: nextClicks,
              leads_count: nextLeads,
            })
            .eq("id", camp.id)
            .eq("tenant_id", tenantId);

          if (fullUpdErr) {
            const { error: minUpdErr } = await db
              .from("ad_campaigns")
              .update({
                status: nextStatus,
                impressions_count: nextImpressions,
                leads_count: nextLeads,
              })
              .eq("id", camp.id)
              .eq("tenant_id", tenantId);

            if (minUpdErr && nextStatus && nextStatus !== camp.status) {
              await db
                .from("ad_campaigns")
                .update({ status: nextStatus })
                .eq("id", camp.id)
                .eq("tenant_id", tenantId);
            }
          }
        }

        return {
          ...camp,
          status: nextStatus,
          impressions_count: nextImpressions,
          reach_count: nextReach,
          clicks_count: nextClicks,
          leads_count: nextLeads,
          live_metrics: live,
        };
      } catch (syncErr: any) {
        return {
          ...camp,
          live_sync_error: syncErr?.message || "Sync unavailable",
        };
      }
    })
  );

  return NextResponse.json({
    success: true,
    syncedAt: new Date().toISOString(),
    campaigns: enriched,
  });
}

// PATCH /api/ads/campaigns -> Turn Ad ON/OFF OR Edit/Extend Budget, Dates & Copy (Admin Only)
export async function PATCH(req: NextRequest) {
  const ctx = await resolveWorkspace();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  if (!ctx.isWorkspaceAdmin) {
    return NextResponse.json(
      {
        error:
          "Admin Only: Only the workspace owner/admin can edit, extend, or toggle paid ad campaigns.",
      },
      { status: 403 }
    );
  }

  const { tenantId, tenant, db } = ctx;
  const body = await req.json();
  const campaignId = String(body.campaignId || "").trim();

  if (!campaignId) {
    return NextResponse.json(
      { error: "campaignId is required." },
      { status: 400 }
    );
  }

  const { data: camp, error: findErr } = await db
    .from("ad_campaigns")
    .select("*")
    .eq("id", campaignId)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (findErr || !camp) {
    return NextResponse.json(
      { error: "Campaign not found." },
      { status: 404 }
    );
  }

  // MODE A: Edit / Extend Budget, Duration, Name, Headline, or Primary Text
  if (body.mode === "edit") {
    const nextName = String(body.name || camp.name).trim();
    const nextBudgetDollars = Math.max(
      15,
      Number(body.budgetDollars) || Number(camp.total_charged_cents || 3500) / 100
    );
    const nextBudgetCents = Math.round(nextBudgetDollars * 100);
    const nextDurationDays = Math.max(
      1,
      Number(body.durationDays) || Number(camp.duration_days || 7)
    );
    const nextHeadline = String(body.headline ?? camp.headline ?? "").trim();
    const nextPrimaryText = String(
      body.primaryText ?? camp.primary_text ?? ""
    ).trim();
    const reactivate = Boolean(body.reactivate);

    const createdMs = camp.created_at
      ? new Date(camp.created_at).getTime()
      : Date.now();
    const minEndMs = Date.now() + 24 * 60 * 60 * 1000;
    const computedEndMs = Math.max(
      minEndMs,
      createdMs + nextDurationDays * 86400 * 1000
    );
    const nextEndTimeIso = new Date(computedEndMs).toISOString();

    if (camp.meta_campaign_id) {
      const token = resolveCampaignAccessToken(camp, tenant);
      if (token) {
        try {
          if (nextName !== camp.name || reactivate) {
            const campForm = new URLSearchParams();
            campForm.set("name", nextName);
            if (reactivate) campForm.set("status", "ACTIVE");
            campForm.set("access_token", token);
            const campRes = await fetchWithTimeout(
              `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
                String(camp.meta_campaign_id)
              )}`,
              { method: "POST", body: campForm }
            );
            const campJson = await campRes.json().catch(() => ({}));
            if (!campRes.ok || campJson?.error) {
              return NextResponse.json(
                {
                  error:
                    campJson?.error?.error_user_msg ||
                    campJson?.error?.message ||
                    "Meta rejected campaign edit.",
                },
                { status: 400 }
              );
            }
          }

          if (camp.meta_adset_id) {
            const adSetForm = new URLSearchParams();
            adSetForm.set("lifetime_budget", String(nextBudgetCents));
            adSetForm.set("end_time", nextEndTimeIso);
            if (reactivate) adSetForm.set("status", "ACTIVE");
            adSetForm.set("access_token", token);
            const adSetRes = await fetchWithTimeout(
              `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
                String(camp.meta_adset_id)
              )}`,
              { method: "POST", body: adSetForm }
            );
            const adSetJson = await adSetRes.json().catch(() => ({}));
            if (!adSetRes.ok || adSetJson?.error) {
              return NextResponse.json(
                {
                  error:
                    adSetJson?.error?.error_user_msg ||
                    adSetJson?.error?.message ||
                    "Meta rejected budget/date extension.",
                },
                { status: 400 }
              );
            }
          }
        } catch (metaErr: any) {
          return NextResponse.json(
            {
              error:
                metaErr?.name === "AbortError"
                  ? "Meta took too long to respond. Please try again."
                  : metaErr?.message || "Could not reach Meta to update ad.",
            },
            { status: 504 }
          );
        }
      }
    }

    let swappedFormId: string | null = null;
    let swappedCreativeId: string | null = null;
    let swappedDestUrl: string | null = null;

    if (Boolean(body.rebuildForm) && camp.meta_ad_id) {
      const token = resolveCampaignAccessToken(camp, tenant);
      const pageId =
        camp.meta_page_id ||
        tenant?.meta_page_id ||
        process.env.META_MASTER_PAGE_ID ||
        "";
      const adAccRaw =
        camp.meta_ad_account_id ||
        tenant?.meta_ad_account_id ||
        process.env.META_MASTER_AD_ACCOUNT_ID ||
        "";
      const actPath = adAccRaw
        ? adAccRaw.startsWith("act_")
          ? adAccRaw
          : `act_${adAccRaw}`
        : "";

      if (!token || !pageId || !actPath) {
        return NextResponse.json(
          { error: "Missing Meta Page or Ad Account credentials to rebuild Instant Form." },
          { status: 400 }
        );
      }

      const pageToken = await resolvePageAccessToken(
        token,
        pageId,
        tenant?.meta_page_access_token || null
      );
      if (!pageToken) {
        return NextResponse.json(
          { error: "Could not resolve Facebook Page access token to create upgraded form." },
          { status: 400 }
        );
      }

      const origin =
        process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || req.nextUrl.origin;
      const targetRole: "Buyer" | "Seller" =
        camp.lead_target_type === "Seller" ? "Seller" : "Buyer";

      let baseDest = String(camp.destination_url || `${origin}`).trim();
      if (targetRole === "Buyer" && camp.listing_id) {
        const { data: lst } = await db
          .from("listings")
          .select("id, slug")
          .eq("id", camp.listing_id)
          .maybeSingle();
        if (lst) {
          baseDest = `${origin}/p/${lst.slug || lst.id}/photos`;
        }
      }
      baseDest = normalizePropertyGalleryUrl(baseDest, targetRole);
      swappedDestUrl = baseDest;

      const formRes = await createMetaNativeInstantForm({
        pageId,
        pageAccessToken: pageToken,
        campaignName: nextName,
        leadTargetType: targetRole,
        destinationUrl: baseDest,
        privacyPolicyUrl: `${origin}/data-deletion`,
        agentLabel: tenant?.agent_name || tenant?.brokerage || tenant?.name || "our team",
      });

      if (!formRes.formId) {
        return NextResponse.json(
          { error: formRes.fallbackNote || "Meta rejected new Instant Form creation." },
          { status: 400 }
        );
      }

      const mediaList: string[] = Array.isArray(camp.media_urls)
        ? camp.media_urls.filter((u: any) => typeof u === "string" && /^https?:\/\//i.test(u))
        : camp.image_url && /^https?:\/\//i.test(camp.image_url)
        ? [camp.image_url]
        : [];

      const safeCta = String(camp.cta_type || "LEARN_MORE");
      const ctaValue = { lead_gen_form_id: formRes.formId };
      const creativeLink = "https://fb.me/";

      let linkData: Record<string, any>;
      if (mediaList.length >= 2) {
        linkData = {
          message: nextPrimaryText,
          link: creativeLink,
          child_attachments: mediaList.slice(0, 5).map((picUrl, idx) => ({
            link: creativeLink,
            name: idx === 0 ? nextHeadline : `Photo ${idx + 1} — ${nextHeadline}`,
            ...(camp.link_description ? { description: camp.link_description } : {}),
            picture: picUrl,
            call_to_action: { type: safeCta, value: ctaValue },
          })),
        };
      } else {
        linkData = {
          message: nextPrimaryText,
          link: creativeLink,
          name: nextHeadline,
          ...(camp.link_description ? { description: camp.link_description } : {}),
          call_to_action: { type: safeCta, value: ctaValue },
          ...(mediaList[0] ? { picture: mediaList[0] } : {}),
        };
      }

      const spec: Record<string, any> = { page_id: pageId, link_data: linkData };
      const cleanIg = String(camp.meta_instagram_id || tenant?.meta_instagram_id || "").trim();
      if (/^\d{5,}$/.test(cleanIg)) {
        spec.instagram_actor_id = cleanIg;
      }

      const postCreative = async (includeIg: boolean) => {
        const s = { ...spec };
        if (!includeIg) delete s.instagram_actor_id;
        const cb = new URLSearchParams();
        cb.set("name", `${nextName} — Upgraded Form Creative`);
        cb.set("object_story_spec", JSON.stringify(s));
        cb.set("access_token", token);
        const r = await fetchWithTimeout(
          `https://graph.facebook.com/${GRAPH_VERSION}/${actPath}/adcreatives`,
          { method: "POST", body: cb }
        );
        return { ok: r.ok, data: await r.json().catch(() => ({})) };
      };

      let crAttempt = await postCreative(Boolean(spec.instagram_actor_id));
      if (!crAttempt.ok && spec.instagram_actor_id) {
        crAttempt = await postCreative(false);
      }
      if (!crAttempt.ok || !crAttempt.data?.id) {
        return NextResponse.json(
          {
            error:
              crAttempt.data?.error?.error_user_msg ||
              crAttempt.data?.error?.message ||
              "Created form, but Meta rejected swapping Ad Creative.",
          },
          { status: 400 }
        );
      }

      const swapBody = new URLSearchParams();
      swapBody.set("creative", JSON.stringify({ creative_id: crAttempt.data.id }));
      if (reactivate) swapBody.set("status", "ACTIVE");
      swapBody.set("access_token", token);
      const swapRes = await fetchWithTimeout(
        `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
          String(camp.meta_ad_id)
        )}`,
        { method: "POST", body: swapBody }
      );
      const swapJson = await swapRes.json().catch(() => ({}));
      if (!swapRes.ok || swapJson?.error) {
        return NextResponse.json(
          {
            error:
              swapJson?.error?.error_user_msg ||
              swapJson?.error?.message ||
              "Meta rejected attaching new form creative to live Ad.",
          },
          { status: 400 }
        );
      }

      swappedFormId = formRes.formId;
      swappedCreativeId = String(crAttempt.data.id);
    }

    const { data: updated, error: updErr } = await db
      .from("ad_campaigns")
      .update({
        name: nextName,
        total_charged_cents: nextBudgetCents,
        media_spend_cents: nextBudgetCents,
        duration_days: nextDurationDays,
        headline: nextHeadline,
        primary_text: nextPrimaryText,
        ...(swappedFormId ? { meta_form_id: swappedFormId, lead_capture_mode: "instant_form" } : {}),
        ...(swappedCreativeId ? { meta_creative_id: swappedCreativeId } : {}),
        ...(swappedDestUrl ? { destination_url: swappedDestUrl } : {}),
        ...(reactivate ? { status: "ACTIVE" } : {}),
      })
      .eq("id", campaignId)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, campaign: updated });
  }

  // MODE B: Toggle ON / OFF
  const desiredAction =
    String(body.action || body.status || "PAUSED").toUpperCase() === "ACTIVE"
      ? "ACTIVE"
      : "PAUSED";

  if (camp.meta_campaign_id) {
    const token = resolveCampaignAccessToken(camp, tenant);
    if (!token) {
      return NextResponse.json(
        {
          error:
            "Facebook access token missing. Reconnect your Facebook Ad Account above.",
        },
        { status: 400 }
      );
    }

    const updateEntityStatus = async (entityId: string, required: boolean) => {
      const form = new URLSearchParams();
      form.set("status", desiredAction);
      form.set("access_token", token);
      const res = await fetchWithTimeout(
        `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
          entityId
        )}`,
        { method: "POST", body: form }
      );
      const json = await res.json();
      if (!res.ok || json?.error) {
        if (required) {
          throw new Error(
            json?.error?.error_user_msg ||
              json?.error?.message ||
              `Meta failed to set campaign status to ${desiredAction}.`
          );
        }
      }
    };

    try {
      await updateEntityStatus(String(camp.meta_campaign_id), true);
      if (camp.meta_adset_id) {
        await updateEntityStatus(String(camp.meta_adset_id), false);
      }
      if (camp.meta_ad_id) {
        await updateEntityStatus(String(camp.meta_ad_id), false);
      }
    } catch (err: any) {
      return NextResponse.json(
        { error: err?.message || "Failed to update status on Meta." },
        { status: 500 }
      );
    }
  }

  const { data: updated, error: updErr } = await db
    .from("ad_campaigns")
    .update({ status: desiredAction })
    .eq("id", campaignId)
    .eq("tenant_id", tenantId)
    .select()
    .single();

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    status: desiredAction,
    campaign: updated,
  });
}

// DELETE /api/ads/campaigns?campaignId=... -> Delete campaign on Meta & Supabase (Admin Only)
export async function DELETE(req: NextRequest) {
  const ctx = await resolveWorkspace();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  if (!ctx.isWorkspaceAdmin) {
    return NextResponse.json(
      {
        error:
          "Admin Only: Only the workspace owner/admin can delete ad campaigns.",
      },
      { status: 403 }
    );
  }

  const { tenantId, tenant, db } = ctx;
  const campaignId = req.nextUrl.searchParams.get("campaignId") || "";

  if (!campaignId) {
    return NextResponse.json(
      { error: "campaignId is required." },
      { status: 400 }
    );
  }

  const { data: camp } = await db
    .from("ad_campaigns")
    .select("*")
    .eq("id", campaignId)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!camp) {
    return NextResponse.json(
      { error: "Campaign not found." },
      { status: 404 }
    );
  }

  if (camp.meta_campaign_id) {
    const token = resolveCampaignAccessToken(camp, tenant);
    if (token) {
      try {
        const form = new URLSearchParams();
        form.set("status", "DELETED");
        form.set("access_token", token);
        await fetchWithTimeout(
          `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
            String(camp.meta_campaign_id)
          )}`,
          { method: "POST", body: form }
        );
      } catch {
        // Proceed with local removal even if already deleted in Meta Ads Manager
      }
    }
  }

  const { error: delErr } = await db
    .from("ad_campaigns")
    .delete()
    .eq("id", campaignId)
    .eq("tenant_id", tenantId);

  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, deletedId: campaignId });
}

export async function POST(req: NextRequest) {
  const ctx = await resolveWorkspace();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  if (!ctx.isWorkspaceAdmin) {
    return NextResponse.json(
      {
        error:
          "Admin Only: Only the workspace owner/admin can publish paid ad campaigns.",
      },
      { status: 403 }
    );
  }

  const { tenantId, tenant, db, userEmail } = ctx;
  const body = await req.json();
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || req.nextUrl.origin;

  const listingId: string | null = body.listingId || null;
  const name: string = String(body.name || "OperReach Housing Lead Ad").trim();
  const listingStatusBadge: string = String(
    body.listingStatusBadge || "Just Listed"
  ).trim();
  const bannerTemplate: string = String(
    body.bannerTemplate || "classic_ribbon"
  ).trim();
  const bannerTitle: string = String(
    body.bannerTitle || `${listingStatusBadge.toUpperCase()}!`
  ).trim();
  const bannerSubtitle: string = String(
    body.bannerSubtitle || "TAP BELOW FOR ALL PHOTOS, DETAILS & MORE!"
  ).trim();
  const bannerColor: string = String(
    body.bannerColor || tenant?.brand_color || "#dc2626"
  ).trim();

  const leadTargetType: "Buyer" | "Seller" =
    body.leadTargetType === "Seller" ? "Seller" : "Buyer";
  const leadCaptureMode: string = String(
    body.leadCaptureMode || "instant_form"
  );
  const privacyPolicyUrl: string =
    String(body.privacyPolicyUrl || "").trim() || `${origin}/data-deletion`;
  const ctaType: string = String(body.ctaType || "LEARN_MORE");
  const linkDescription: string = String(body.linkDescription ?? "").trim();
  const budgetType: string = body.budgetType === "daily" ? "daily" : "lifetime";

  const budgetDollars = Math.max(15, Number(body.budgetDollars) || 35);
  const durationDays = Math.max(1, Number(body.durationDays) || 7);
  const radiusMiles = Math.max(15, Number(body.radiusMiles) || 15);
  const locationLabel = String(body.locationLabel || "Jacksonville, FL").trim();
  const headline = String(body.headline || "Tap to View Now 👉").trim();
  const primaryText = String(
    body.primaryText || "Tap below to view photos, pricing, and tour times."
  ).trim();
  const destinationUrl = String(
    body.destinationUrl || "https://operreach.com"
  ).trim();
  const rawImageUrl: string | null = body.imageUrl || null;
  const rawMediaUrls: string[] = Array.isArray(body.mediaUrls)
    ? body.mediaUrls.filter((u: any) => typeof u === "string" && u.trim())
    : rawImageUrl
    ? [rawImageUrl]
    : [];

  const totalChargedCents = Math.round(budgetDollars * 100);
  const marginPct = Number(tenant?.ad_bank_margin_pct ?? 20);

  const agentToken: string | null = tenant?.meta_access_token || null;
  const agentPageAccessToken: string | null =
    tenant?.meta_page_access_token || null;
  const agentAdAccountId: string | null =
    tenant?.meta_ad_account_id || body.metaAdAccountId || null;
  const agentPageId: string | null =
    tenant?.meta_page_id || body.metaPageId || null;
  const agentInstagramId: string | null =
    tenant?.meta_instagram_id || body.metaInstagramId || null;

  const useDirectAgentMeta = Boolean(
    agentToken && agentAdAccountId && agentPageId
  );

  const masterToken = process.env.META_SYSTEM_USER_TOKEN || null;
  const masterAdAccount = process.env.META_MASTER_AD_ACCOUNT_ID || null;
  const masterPageId = agentPageId || process.env.META_MASTER_PAGE_ID || null;
  const useMasterMeta = Boolean(
    !useDirectAgentMeta && masterToken && masterAdAccount && masterPageId
  );

  try {
    const flattenedHeroUrl = await renderAndStoreFlattenedBanner({
      origin,
      db,
      tenantId,
      tenant,
      userEmail,
      rawImageUrl: rawMediaUrls[0] || rawImageUrl,
      extraMediaUrls: rawMediaUrls.slice(1, 3),
      bannerTemplate,
      transition: listingStatusBadge,
      bannerTitle,
      bannerSubtitle,
      bannerColor,
    });

    const finalCarouselUrls =
      rawMediaUrls.length >= 2 && bannerTemplate !== "photo_collage"
        ? [flattenedHeroUrl || rawMediaUrls[0], ...rawMediaUrls.slice(1, 5)]
        : flattenedHeroUrl
        ? [flattenedHeroUrl]
        : rawMediaUrls;

    if (useDirectAgentMeta) {
      const coords = await resolveCoordinates(db, listingId, locationLabel);
      const published = await publishToMetaMarketingApi({
        accessToken: agentToken!,
        pageAccessToken: agentPageAccessToken,
        adAccountId: agentAdAccountId!,
        pageId: agentPageId!,
        instagramId: agentInstagramId,
        campaignName: name,
        leadTargetType,
        leadCaptureMode,
        privacyPolicyUrl,
        totalBudgetCents: totalChargedCents,
        durationDays,
        radiusMiles,
        lat: coords.lat,
        lng: coords.lng,
        headline,
        linkDescription,
        ctaType,
        primaryText,
        destinationUrl,
        imageUrl: flattenedHeroUrl,
        carouselUrls: finalCarouselUrls,
      });

      const { data: campaign, error: insertErr } = await db
        .from("ad_campaigns")
        .insert([
          {
            tenant_id: tenantId,
            listing_id: listingId,
            name,
            listing_status_badge: listingStatusBadge,
            banner_template: bannerTemplate,
            lead_target_type: leadTargetType,
            lead_capture_mode: published.metaFormId
              ? "instant_form"
              : "landing_page",
            meta_form_id: published.metaFormId,
            cta_type: ctaType,
            link_description: linkDescription,
            budget_type: budgetType,
            total_charged_cents: totalChargedCents,
            media_spend_cents: totalChargedCents,
            platform_fee_cents: 0,
            duration_days: durationDays,
            radius_miles: radiusMiles,
            location_label: locationLabel,
            headline,
            primary_text: primaryText,
            destination_url: destinationUrl,
            image_url: flattenedHeroUrl,
            media_urls: finalCarouselUrls,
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
        renderedBannerUrl: flattenedHeroUrl,
        metaFormId: published.metaFormId,
        instantFormNote: published.instantFormNote,
        balanceCents: Number(tenant?.ad_bank_balance_cents || 0),
        campaign,
      });
    }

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
      metaFormId: string | null;
      instantFormNote: string | null;
      status: string;
    } = {
      metaCampaignId: null,
      metaAdSetId: null,
      metaCreativeId: null,
      metaAdId: null,
      metaFormId: null,
      instantFormNote: null,
      status: "QUEUED_AD_BANK",
    };

    if (useMasterMeta) {
      const coords = await resolveCoordinates(db, listingId, locationLabel);
      const published = await publishToMetaMarketingApi({
        accessToken: masterToken!,
        pageAccessToken: agentPageAccessToken,
        adAccountId: masterAdAccount!,
        pageId: masterPageId!,
        instagramId: agentInstagramId,
        campaignName: name,
        leadTargetType,
        leadCaptureMode,
        privacyPolicyUrl,
        totalBudgetCents: mediaSpendCents,
        durationDays,
        radiusMiles,
        lat: coords.lat,
        lng: coords.lng,
        headline,
        linkDescription,
        ctaType,
        primaryText,
        destinationUrl,
        imageUrl: flattenedHeroUrl,
        carouselUrls: finalCarouselUrls,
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
          listing_status_badge: listingStatusBadge,
          banner_template: bannerTemplate,
          lead_target_type: leadTargetType,
          lead_capture_mode: leadCaptureMode,
          meta_form_id: metaResult.metaFormId,
          cta_type: ctaType,
          link_description: linkDescription,
          budget_type: budgetType,
          total_charged_cents: totalChargedCents,
          media_spend_cents: mediaSpendCents,
          platform_fee_cents: platformFeeCents,
          duration_days: durationDays,
          radius_miles: radiusMiles,
          location_label: locationLabel,
          headline,
          primary_text: primaryText,
          destination_url: destinationUrl,
          image_url: flattenedHeroUrl,
          media_urls: finalCarouselUrls,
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
      renderedBannerUrl: flattenedHeroUrl,
      metaFormId: metaResult.metaFormId,
      instantFormNote: metaResult.instantFormNote,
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