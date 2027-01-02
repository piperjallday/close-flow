import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { POST as publishSocialPost } from "@/app/api/social/publish/route";
import { extractSpokenDialogueFromPrompt } from "@/lib/heygenTemplates";
import { buildEngagingAutoListingCaption, buildCleanTipOrHolidayCaption, buildContextualHashtags, formatAgentBrandFooter } from "@/lib/socialFormatting";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

// Ready-made 9:16 HD Vertical Real Estate & Local Lifestyle Videos for TikTok, YouTube Shorts & Reels
const BUILTIN_VERTICAL_VIDEOS: Array<{
  id: string;
  title: string;
  topicKey: string;
  video_url: string;
  captionBody: string;
}> = [
  {
    id: "stock_staging_secrets",
    title: "3 Staging Secrets That Make Any Living Room Look Bigger",
    topicKey: "seller_mistakes",
    video_url:
      "https://videos.pexels.com/video-files/7578552/7578552-hd_1080_1920_30fps.mp4",
    captionBody:
      "Want your home to stand out in the first 3 seconds online? Open every blind, clear countertops, and pull furniture slightly off the walls to open up sightlines.",
  },
  {
    id: "stock_kitchen_roi",
    title: "Kitchen Updates That Actually Pay You Back at Closing",
    topicKey: "seller_mistakes",
    video_url:
      "https://videos.pexels.com/video-files/7578544/7578544-hd_1080_1920_30fps.mp4",
    captionBody:
      "Before spending $40k on a full kitchen gut-job, focus on cabinet hardware, under-cabinet LEDs, and a crisp neutral backsplash—buyers notice these immediately!",
  },
  {
    id: "stock_buyer_walkthrough",
    title: "First-Time Buyer Tip: What to Check on Every Home Tour",
    topicKey: "what_money_buys",
    video_url:
      "https://videos.pexels.com/video-files/7578546/7578546-hd_1080_1920_30fps.mp4",
    captionBody:
      "Look past staging on your next home tour: check window seals, water pressure, HVAC age, natural light orientation, and street noise before writing your offer.",
  },
  {
    id: "stock_local_dining",
    title: "Why Neighborhood Lifestyle Matters Just as Much as Square Footage",
    topicKey: "what_money_buys",
    video_url:
      "https://videos.pexels.com/video-files/3298572/3298572-hd_1080_1920_25fps.mp4",
    captionBody:
      "Buying the right home means picking the lifestyle you love coming home to—great local dining, parks, and strong neighborhood resale demand.",
  },
  {
    id: "stock_coastal_outdoor",
    title: "Outdoor & Waterfront Living: Finding Hidden-Value Pockets Locally",
    topicKey: "down_payment",
    video_url:
      "https://videos.pexels.com/video-files/1409899/1409899-hd_1080_1920_25fps.mp4",
    captionBody:
      "You don't need 20% down to get into a great lifestyle community—comparing low-down-payment programs and seller credits opens doors faster than most buyers think.",
  },
  {
    id: "stock_coffee_morning",
    title: "Morning Coffee & Market Check: Know Your Real Buying Power",
    topicKey: "credit_score",
    video_url:
      "https://videos.pexels.com/video-files/2909914/2909914-hd_1080_1920_25fps.mp4",
    captionBody:
      "Stop waiting for an 800 credit score to explore your home options. A 10-minute monthly comfort-zone breakdown shows exactly which neighborhoods fit your budget right now.",
  },
];

const BUILTIN_HOLIDAYS: Array<{
  id: string;
  title: string;
  badge: string;
  topicKey: string;
  caption: string;
  color: string;
  bgImage: string;
  match: (month: number, day: number, weekday: number) => boolean;
}> = [
  {
    id: "holiday-new-year",
    title: "Happy New Year",
    badge: "Jan 1",
    topicKey: "holiday",
    color: "#F59E0B",
    bgImage: "https://images.unsplash.com/photo-1467810563316-b5476525c0f9?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Happy New Year! Wishing you, your family, and your home a joyful, healthy, and prosperous year ahead. If buying, selling, or checking your home's equity is on your goals list this year, I'm always here to help!",
    match: (m, d) => m === 1 && d === 1,
  },
  {
    id: "holiday-memorial-day",
    title: "Memorial Day",
    badge: "May",
    topicKey: "holiday",
    color: "#2563EB",
    bgImage: "https://images.unsplash.com/photo-1508433957232-3107f5fd5995?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Remembering and honoring the brave men and women who gave everything in service to our country. Wishing our neighbors and community a peaceful Memorial Day.",
    match: (m, d, w) => m === 5 && w === 1 && d >= 25,
  },
  {
    id: "holiday-july-4",
    title: "Happy 4th of July",
    badge: "Jul 4",
    topicKey: "holiday",
    color: "#EF4444",
    bgImage: "https://images.unsplash.com/photo-1498931299472-f7a63a5a1cfa?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Happy Independence Day! Wishing everyone a safe, fun 4th of July celebrating with family, friends, and neighbors.",
    match: (m, d) => m === 7 && d === 4,
  },
  {
    id: "holiday-labor-day",
    title: "Happy Labor Day",
    badge: "Sep",
    topicKey: "holiday",
    color: "#0EA5E9",
    bgImage: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Happy Labor Day! Wishing our community a relaxing long weekend. Thinking about making a move this fall? Reach out anytime for an updated local market breakdown.",
    match: (m, d, w) => m === 9 && w === 1 && d <= 7,
  },
  {
    id: "holiday-thanksgiving",
    title: "Happy Thanksgiving",
    badge: "Nov",
    topicKey: "holiday",
    color: "#D97706",
    bgImage: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Happy Thanksgiving! Grateful for every homeowner, buyer, family, and neighbor who trusted us this year. Wishing your home warmth, gratitude, and great food today!",
    match: (m, d, w) => m === 11 && w === 4 && Math.floor((d - 1) / 7) + 1 === 4,
  },
  {
    id: "holiday-christmas",
    title: "Merry Christmas & Happy Holidays",
    badge: "Dec 25",
    topicKey: "holiday",
    color: "#16A34A",
    bgImage: "https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Merry Christmas & Happy Holidays! Wishing you and your loved ones peace, joy, and wonderful memories at home this holiday season.",
    match: (m, d) => m === 12 && d === 25,
  },
];

function getMatchingHolidayForDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) if (p.type !== "literal") map[p.type] = p.value;
  const month = Number(map.month);
  const day = Number(map.day);
  const wMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const weekday = wMap[map.weekday] ?? 0;
  return BUILTIN_HOLIDAYS.find((h) => h.match(month, day, weekday)) || null;
}

const BUILTIN_TIPS: Array<{
  id: string;
  title: string;
  badge: string;
  topicKey: string;
  caption: string;
  color: string;
  bgImage: string;
}> = [
  {
    id: "low-cost-upgrades",
    title: "5 Low-Cost Upgrades That Add Real Appraisal Value",
    badge: "Seller Tip",
    topicKey: "seller_mistakes",
    color: "#0EA5E9",
    bgImage: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Before spending thousands remodeling before listing, focus on high-ROI updates appraisers and buyers actually reward: fresh neutral paint, modern lighting fixtures, crisp landscaping, hardware updates, and deep pre-inspection maintenance.",
  },
  {
    id: "know-neighborhood",
    title: "Know Your Neighborhood Before You Buy a Home",
    badge: "Buyer Tip",
    topicKey: "what_money_buys",
    color: "#10B981",
    bgImage: "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Fall in love with the block—not just the kitchen countertops! Visit at morning commute and evening hours, compare HOA/CDD fees side-by-side, and check recent neighborhood price trends before writing your offer.",
  },
  {
    id: "4-point-inspection",
    title: "The 4-Point Inspection Checklist Every Buyer & Seller Needs",
    badge: "Inspection Guide",
    topicKey: "after_offer",
    color: "#8B5CF6",
    bgImage: "https://images.unsplash.com/photo-1570129477492-45c003edd2be?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Insurance carriers look closely at 4 systems: Roof age/condition, HVAC, Electrical panel/wiring, and Plumbing/water heater. Reviewing these early prevents last-minute insurance or closing surprises!",
  },
  {
    id: "credit-score-myth",
    title: "Stop Waiting for an 800 Credit Score to Buy a Home",
    badge: "Buyer Myth",
    topicKey: "credit_score",
    color: "#F59E0B",
    bgImage: "https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=1080&q=80",
    caption:
      "Many buyers qualify with far more flexible credit scores and low-down-payment options than they realize—and paying down one high-utilization card can boost your qualifying score fast.",
  },
  {
    id: "down-payment-myth",
    title: "Skip the 20% Down Payment Myth",
    badge: "Financing Tip",
    topicKey: "down_payment",
    color: "#EC4899",
    bgImage: "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1080&q=80",
    caption:
      "You do NOT need 20% down to buy a great home. Between 3%–3.5% down programs, local assistance, and seller closing-cost credits, getting your real monthly numbers takes 10 minutes.",
  },
];

async function isAuthorized(request: NextRequest): Promise<boolean> {
  const rawSecret = process.env.CRON_SECRET;
  if (!rawSecret) return true;
  const trimmed = rawSecret.trim().replace(/^["']|["']$/g, "");
  const authHeader = (request.headers.get("authorization") || "").trim();
  const querySecret = (request.nextUrl.searchParams.get("secret") || "").trim();
  if (
    authHeader === `Bearer ${rawSecret}` ||
    authHeader === `Bearer ${trimmed}` ||
    querySecret === trimmed
  ) {
    return true;
  }
  try {
    const serverSupabase = await createServerSupabase();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();
    if (user) return true;
  } catch {}
  return false;
}

async function dispatchInProcess(payload: Record<string, any>) {
  const req = new Request(`${SITE_URL}/api/social/publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const res = await publishSocialPost(req);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function getNextAutoPostWindowIso(
  now: Date,
  lastPostedIso?: string | null,
  minHours = 20,
  startHour = 9,
  endHour = 19
): string {
  const cooldownTarget = lastPostedIso
    ? new Date(new Date(lastPostedIso).getTime() + minHours * 60 * 60 * 1000)
    : now;
  const base = cooldownTarget > now ? cooldownTarget : now;

  for (let i = 0; i <= 96; i++) {
    const cand = new Date(base.getTime() + i * 30 * 60 * 1000);
    const estHour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        hour12: false,
      }).format(cand)
    );
    if (estHour >= startHour && estHour < endHour) {
      return cand.toISOString();
    }
  }
  return new Date(base.getTime() + 12 * 60 * 60 * 1000).toISOString();
}

export async function GET(request: NextRequest) {
  try {
    if (!(await isAuthorized(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const forceNow = request.nextUrl.searchParams.get("force") === "1";
    const previewOnly = request.nextUrl.searchParams.get("preview") === "1";
    const filterTenantId = (request.nextUrl.searchParams.get("tenantId") || "").trim();

    const now = new Date();
    const nowIso = now.toISOString();

    const supabase = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const results: Array<Record<string, any>> = [];
    const upcomingQueue: Array<Record<string, any>> = [];

    const scheduledQuery = supabase
      .from("social_posts")
      .select("*")
      .in("status", ["scheduled", "scheduled_direct", "queued"])
      .order("scheduled_for", { ascending: true })
      .limit(15);

    if (filterTenantId) scheduledQuery.eq("tenant_id", filterTenantId);

    const { data: scheduledRows } = await scheduledQuery;

    if (previewOnly) {
      for (const post of scheduledRows || []) {
        upcomingQueue.push({
          id: post.id,
          source: "Explicitly Scheduled Post",
          platform: post.platform,
          title:
            (post.caption || "").split("\n")[0]?.slice(0, 75) ||
            "Scheduled Social Post",
          scheduledFor: post.scheduled_for || nowIso,
          hasVideo: Boolean(post.video_url),
        });
      }
    } else {
      for (const post of (scheduledRows || []).filter(
        (p: any) => p.scheduled_for && p.scheduled_for <= nowIso
      )) {
        await supabase
          .from("social_posts")
          .update({ status: "publishing" })
          .eq("id", post.id);
        const pubRes = await dispatchInProcess({
          tenantId: post.tenant_id,
          listingId: post.listing_id,
          platform: post.platform,
          caption: post.caption,
          videoUrl:
            post.video_url ||
            (String(post.media_url || "").endsWith(".mp4") ? post.media_url : null),
          mediaUrl: !post.video_url ? post.media_url : null, imageUrl: !post.video_url ? post.media_url : null,
          captureUrl: post.capture_url,
          contentAngle: post.content_angle,
        });
        await supabase
          .from("social_posts")
          .update({
            status: pubRes.ok
              ? pubRes.data?.mode || "published_direct"
              : "failed_schedule",
          })
          .eq("id", post.id);
        const schedPublished =
          pubRes.ok && String(pubRes.data?.mode || "").startsWith("published_");
        results.push({
          type: "scheduled_post",
          postId: post.id,
          platform: post.platform,
          ok: schedPublished,
          mode: pubRes.data?.mode,
          detail: pubRes.data?.detail || pubRes.data?.error || pubRes.data?.mode,
        });
      }
    }

    const estHour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        hour12: false,
      }).format(now)
    );
    const inPostingWindow = estHour >= 9 && estHour < 22;

    const tenantsQuery = supabase.from("tenants").select("*");
    if (filterTenantId) tenantsQuery.eq("id", filterTenantId);
    const { data: tenants } = await tenantsQuery;

    for (const tenant of tenants || []) {
      const cfg = (tenant.mainline_config || {}) as Record<string, any>;
      const autoChannels = (cfg.social_auto_post || {}) as Record<string, boolean>;
      const studioAutoCfg = (cfg.social_autopost || {}) as Record<string, any>;

      if (studioAutoCfg.enabled === false && !forceNow) continue;
      const tenantStartHour = Number.isFinite(Number(studioAutoCfg.start_hour)) ? Number(studioAutoCfg.start_hour) : 9;
      const tenantEndHour = Number.isFinite(Number(studioAutoCfg.end_hour)) ? Number(studioAutoCfg.end_hour) : 19;
      const tenantInWindow = estHour >= tenantStartHour && estHour < tenantEndHour;

      const enabledPlatforms = (
        ["facebook", "instagram", "youtube_shorts", "tiktok", "linkedin"] as const
      ).filter((p) => {
        if (autoChannels[p] !== undefined) return Boolean(autoChannels[p]);
        if (p === "tiktok") return Boolean(tenant.tiktok_access_token);
        if (p === "linkedin") return Boolean(tenant.linkedin_access_token);
        if (p === "youtube_shorts") return Boolean(cfg.youtube_oauth?.connected);
        if (p === "facebook" || p === "instagram")
          return Boolean(tenant.meta_access_token && tenant.meta_page_id);
        return false;
      });

      if (enabledPlatforms.length === 0) continue;

      const configuredFreq = Number(studioAutoCfg.repost_frequency || 12);
      const cooldownHours = Number.isFinite(configuredFreq) && configuredFreq >= 4 ? Math.min(configuredFreq, 24) : 12;
      const sinceCooldownIso = new Date(
        now.getTime() - cooldownHours * 60 * 60 * 1000
      ).toISOString();

      const [{ data: recentPosts }, { data: completedVideos }, { data: activeListings }] =
        await Promise.all([
          supabase
            .from("social_posts")
            .select(
              "platform, video_url, media_url, listing_id, content_angle, status, created_at"
            )
            .eq("tenant_id", tenant.id)
            .order("created_at", { ascending: false })
            .limit(50),
          supabase
            .from("social_video_jobs")
            .select("*")
            .eq("tenant_id", tenant.id)
            .eq("status", "completed")
            .not("video_url", "is", null)
            .order("created_at", { ascending: false })
            .limit(25),
          supabase
            .from("listings")
            .select("*")
            .eq("tenant_id", tenant.id)
            .order("created_at", { ascending: false })
            .limit(100),
        ]);

      // STRICT OPT-IN: Only include HeyGen AI videos that explicitly have the "Auto-Post" checkmark checked!
      const approvedVideoIds = new Set<string>(
        Array.isArray(cfg.auto_post_video_ids)
          ? cfg.auto_post_video_ids.map(String)
          : []
      );
      const excludedVideoIds = new Set<string>(
        Array.isArray(cfg.excluded_auto_post_video_ids)
          ? cfg.excluded_auto_post_video_ids.map(String)
          : []
      );
      const heygenVideos = (completedVideos || [])
        .filter(
          (v: any) =>
            (approvedVideoIds.has(String(v.id)) || Boolean(v.auto_post_enabled)) &&
            !excludedVideoIds.has(String(v.id)) &&
            /^https?:\/\//i.test(String(v.video_url || ""))
        )
        .map((v: any) => ({
          id: String(v.id),
          title: String(v.title || "AI Studio Video"),
          video_url: String(v.video_url),
          listing_id: v.listing_id || null,
          topicKey: "default",
          captionBody: [
            extractSpokenDialogueFromPrompt(String(v.script || "").trim()),
            String(v.cta_text || "").trim(),
          ]
            .filter(Boolean)
            .join("\n\n"),
          savedCtaText: String(v.cta_text || "").trim(),
          isHeyGen: true,
        }));

      const stockVideos = BUILTIN_VERTICAL_VIDEOS.map((sv) => ({
        id: sv.id,
        title: sv.title,
        video_url: sv.video_url,
        listing_id: null,
        topicKey: sv.topicKey,
        captionBody: sv.captionBody,
        savedCtaText: "",
        isHeyGen: false,
      }));

      const combinedVideoPool = [...heygenVideos, ...stockVideos];

      const listings = (activeListings || []).filter(
        (l: any) => !/sold|closed|archived/i.test(String(l.status || ""))
      );

      const enabledTipIds: string[] = Array.isArray(studioAutoCfg.enabled_tips)
        ? studioAutoCfg.enabled_tips
        : BUILTIN_TIPS.map((t) => t.id);
      const postedTipIds: string[] = Array.isArray(studioAutoCfg.posted_tip_ids)
        ? studioAutoCfg.posted_tip_ids
        : [];
      const tipIdAliases: Record<string, string[]> = {
        "low-cost-upgrades": ["low-cost-upgrades", "tip_value_upgrades"],
        "know-neighborhood": ["know-neighborhood", "tip_neighborhood", "tip_know_neighborhood"],
        "4-point-inspection": ["4-point-inspection", "tip_4_point", "tip_4point_inspection"],
        "down-payment-myth": ["down-payment-myth", "tip_down_payment", "tip_rates_credits", "tip_equity_check"],
      };
      const matchedTipPool = BUILTIN_TIPS.filter((t) => {
        if (enabledTipIds.length === 0) return true;
        const aliases = tipIdAliases[t.id] || [t.id];
        return aliases.some((a) => enabledTipIds.includes(a));
      });
      const tipPool = matchedTipPool.length > 0 ? matchedTipPool : BUILTIN_TIPS;

      const enabledHolidayIds: string[] = Array.isArray(studioAutoCfg.enabled_holidays)
        ? studioAutoCfg.enabled_holidays
        : [];
      const holidayIdMap: Record<string, string> = {
        "holiday-new-year": "new_years",
        "holiday-memorial-day": "memorial_day",
        "holiday-july-4": "independence_day",
        "holiday-labor-day": "labor_day",
        "holiday-thanksgiving": "thanksgiving",
        "holiday-christmas": "christmas",
      };
      const isHolidayEnabled = (h: { id: string } | null) => {
        if (!h) return false;
        if (enabledHolidayIds.length === 0) return true;
        const uiId = holidayIdMap[h.id] || h.id;
        return enabledHolidayIds.includes(uiId) || enabledHolidayIds.includes(h.id);
      };

      const rawTodayHoliday = getMatchingHolidayForDate(now);
      const todayHoliday = isHolidayEnabled(rawTodayHoliday) ? rawTodayHoliday : null;
      const nextRegularTip =
        tipPool.find((t) => !postedTipIds.includes(t.id)) ||
        tipPool[0] ||
        BUILTIN_TIPS[0];
      const nextTip = todayHoliday || nextRegularTip;

      const newRecentStudioEntries: any[] = [];
      let newlyPostedTipId: string | null = null;

      for (const platform of enabledPlatforms) {
        if (platform === "tiktok" && !tenant.tiktok_access_token) continue;
        if (platform === "linkedin" && !tenant.linkedin_access_token) continue;
        if (platform === "youtube_shorts" && !cfg.youtube_oauth?.connected) continue;
        if (
          (platform === "facebook" || platform === "instagram") &&
          (!tenant.meta_access_token || !tenant.meta_page_id)
        ) {
          continue;
        }

        // Only count prior AUTOMATED rotation posts toward the 20h daily auto-post cooldown (manual posts never block your daily auto-poster!)
        const lastPublishedForPlatform = (recentPosts || []).find(
          (p: any) =>
            p.platform === platform &&
            String(p.status || "").startsWith("published_") &&
            String(p.content_angle || "").startsWith("auto_")
        );

        const startHr = Number(studioAutoCfg.start_hour ?? 8);
        const endHr = Number(studioAutoCfg.end_hour ?? 21);
        const nextWindowIso = getNextAutoPostWindowIso(
          now,
          lastPublishedForPlatform?.created_at || null,
          cooldownHours,
          startHr,
          endHr
        );

        const isVideoFirstChannel =
          platform === "tiktok" || platform === "youtube_shorts";

        const usedUrlsOnPlatform = (recentPosts || [])
          .filter((p: any) => p.platform === platform && (p.video_url || p.media_url))
          .map((p: any) => String(p.video_url || p.media_url));

        // Pick least-recently-used video on this platform (rotates HeyGen + Stock 9:16 library seamlessly)
        const nextUnusedVideo =
          combinedVideoPool.find(
            (v) => !usedUrlsOnPlatform.includes(String(v.video_url))
          ) ||
          // If all videos were posted once, pick the one posted longest ago
          [...combinedVideoPool].sort(
            (a, b) =>
              usedUrlsOnPlatform.indexOf(b.video_url) -
              usedUrlsOnPlatform.indexOf(a.video_url)
          )[0] ||
          null;

        const lastAngle = lastPublishedForPlatform?.content_angle || "";

        // True 3-way rotation on Facebook/IG/LinkedIn: Video -> Listing Spotlight -> Buyer/Seller Tip Card -> Video!
        // On TikTok/YT Shorts: always rotate Video (mixing HeyGen + 9:16 Tip Shorts)!
        const nextSlotKind: "video" | "listing" | "tip" = isVideoFirstChannel
          ? "video"
          : lastAngle === "auto_video_rotation"
          ? listings.length > 0
            ? "listing"
            : "tip"
          : lastAngle === "auto_listing_spotlight"
          ? "tip"
          : combinedVideoPool.length > 0
          ? "video"
          : listings.length > 0
          ? "listing"
          : "tip";

        const useHolidayToday = !isVideoFirstChannel && Boolean(todayHoliday);
        const useVideoThisTurn = !useHolidayToday && nextSlotKind === "video";
        const chosenVideo = useVideoThisTurn ? nextUnusedVideo : null;

        const usedListingIds = (recentPosts || [])
          .filter((p: any) => p.platform === platform && p.listing_id)
          .map((p: any) => String(p.listing_id));

        const orderedListings = [
          ...listings.filter((l: any) => !usedListingIds.includes(String(l.id))),
          ...listings
            .filter((l: any) => usedListingIds.includes(String(l.id)))
            .sort(
              (a: any, b: any) =>
                usedListingIds.indexOf(String(b.id)) -
                usedListingIds.indexOf(String(a.id))
            ),
        ];

        const preferTipCard = useHolidayToday || nextSlotKind === "tip";

        const chosenListing =
          !preferTipCard && !isVideoFirstChannel
            ? (chosenVideo?.listing_id &&
                listings.find((l: any) => l.id === chosenVideo.listing_id)) ||
              orderedListings[0] ||
              null
            : chosenVideo?.listing_id
            ? listings.find((l: any) => l.id === chosenVideo.listing_id) || null
            : null;

        if (previewOnly) {
          const orderedVideos = [
            ...(nextUnusedVideo ? [nextUnusedVideo] : []),
            ...combinedVideoPool.filter((v) => v.id !== nextUnusedVideo?.id),
          ];
          let slotIso = nextWindowIso;
          let vidIdx = 0;
          let listIdx = 0;
          let tipIdx = 0;
          for (let cycle = 0; cycle < 9; cycle++) {
            const vidForCycle =
              orderedVideos.length > 0
                ? orderedVideos[vidIdx % orderedVideos.length]
                : null;
            const listForCycle =
              orderedListings.length > 0
                ? orderedListings[listIdx % orderedListings.length]
                : null;
            const tipForCycle =
              tipPool.length > 0
                ? tipPool[tipIdx % tipPool.length]
                : nextRegularTip;

            const rawSlotHoliday = !isVideoFirstChannel
              ? getMatchingHolidayForDate(new Date(slotIso))
              : null;
            const slotHoliday = isHolidayEnabled(rawSlotHoliday) ? rawSlotHoliday : null;

            const showVid =
              !slotHoliday &&
              (isVideoFirstChannel || (cycle % 3 === 0 && Boolean(vidForCycle)));
            const showList =
              !slotHoliday &&
              !showVid &&
              !isVideoFirstChannel &&
              cycle % 3 === 1 &&
              Boolean(listForCycle);
            if (showVid && vidForCycle) vidIdx++;
            else if (showList && listForCycle) listIdx++;
            else if (!slotHoliday) tipIdx++;

            const cycleTitle = slotHoliday
              ? `Holiday Auto-Post: ${slotHoliday.title}`
              : showVid && vidForCycle
              ? `${vidForCycle.isHeyGen ? "AI Studio Video" : "9:16 Short"}: ${vidForCycle.title}`
              : showList && listForCycle
              ? `Listing Spotlight: ${listForCycle.address}`
              : `Auto-Queue Tip: ${tipForCycle.title}`;

            upcomingQueue.push({
              id: `next-${platform}-${cycle}`,
              source: slotHoliday
                ? "Auto-Holiday Rotation"
                : showVid && vidForCycle
                ? vidForCycle.isHeyGen
                  ? "HeyGen AI Video Rotation"
                  : "9:16 Vertical Shorts Rotation"
                : showList
                ? "Active Listing Rotation"
                : "Auto-Queue Tip Rotation",
              platform,
              title: cycleTitle,
              scheduledFor: slotIso,
              hasVideo: Boolean(showVid && vidForCycle),
            });

            slotIso = getNextAutoPostWindowIso(
              new Date(new Date(slotIso).getTime() + 60_000),
              slotIso,
              cooldownHours,
              startHr,
              endHr
            );
          }
          continue;
        }

        if (!forceNow && !tenantInWindow) continue;

        const postedRecently =
          !forceNow &&
          Boolean(
            lastPublishedForPlatform &&
              lastPublishedForPlatform.created_at >= sinceCooldownIso
          );
        if (postedRecently) continue;

        const agentName = tenant.agent_name || "";
        const brokerage = tenant.brokerage || tenant.name || "";
        const dayTag = new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
        }).format(now);

        let caption = "";
        let imageUrl: string | null = null;
        let captureUrl = `${SITE_URL}/guide/${tenant.id}`;
        let contentAngle = "auto_tip_rotation";
        let themeLabel = "Auto-Queue Tip";

        const tenantPhone =
          tenant.mainline_phone_number ||
          tenant.business_phone ||
          tenant.twilio_phone_number ||
          "";
        const agentSlogan = String(cfg.agent_slogan || "").trim();

        if (chosenVideo) {
          const savedLinkMatch = String(chosenVideo.savedCtaText || "").match(/https?:\/\/\S+/i);
          const isListingVid = Boolean(chosenVideo.listing_id && chosenListing);
          captureUrl = savedLinkMatch
            ? savedLinkMatch[0]
            : isListingVid
            ? `${SITE_URL}/p/${chosenListing.slug || chosenListing.id}/photos`
            : `${SITE_URL}/guide/${tenant.id}?topic=${encodeURIComponent(
                chosenVideo.topicKey || "default"
              )}`;
          contentAngle = "auto_video_rotation";
          themeLabel = chosenVideo.isHeyGen
            ? `AI Video: ${chosenVideo.title}`
            : `9:16 Short: ${chosenVideo.title}`;

          const vidTags = buildContextualHashtags({
            category: isListingVid ? "listing" : "tip",
            cityOrArea: chosenListing?.city || "Jacksonville",
            topicKey: chosenVideo.topicKey,
            isShortVideo: true,
          });
          const vidBrand = formatAgentBrandFooter({
            agentName,
            brokerageName: brokerage,
            phone: tenantPhone,
            slogan: agentSlogan,
          });

          if (chosenVideo.isHeyGen && chosenVideo.captionBody) {
            const hasUrlAlready = /https?:\/\/\S+/i.test(chosenVideo.captionBody);
            caption = `${chosenVideo.captionBody}${
              hasUrlAlready ? "" : `\n\n\uD83D\uDC49 ${captureUrl}`
            }\n\n${vidBrand}\n\n${vidTags}`;
          } else {
            caption = isListingVid
              ? `\uD83C\uDFAC ${dayTag} Video Tour: ${chosenListing.address}!\n\n\uD83D\uDCF8 Instant photos, price & tour times:\n${captureUrl}\n\n${vidBrand}\n\n${vidTags}`
              : `\uD83C\uDFAC ${chosenVideo.title}\n\n${
                  chosenVideo.captionBody ? `${chosenVideo.captionBody}\n\n` : ""
                }\uD83D\uDC49 Free local guide & current numbers:\n${captureUrl}\n\n${vidBrand}\n\n${vidTags}`;
          }
        } else if (chosenListing) {
          const listingPhotos = Array.isArray(chosenListing?.photos)
            ? chosenListing.photos
            : Array.isArray(chosenListing?.gallery_urls)
            ? chosenListing.gallery_urls
            : Array.isArray(chosenListing?.images)
            ? chosenListing.images
            : chosenListing?.image_url
            ? [chosenListing.image_url]
            : [];
          imageUrl =
            listingPhotos.find((u: any) => /^https?:\/\//i.test(String(u || ""))) ||
            null;
          if (!imageUrl && platform === "instagram") continue;
          captureUrl = `${SITE_URL}/p/${chosenListing.slug || chosenListing.id}/photos`;
          contentAngle = "auto_listing_spotlight";
          themeLabel = "Auto Listing Spotlight";
          caption = buildEngagingAutoListingCaption({
            listing: chosenListing,
            captureUrl,
            agentName,
            brokerageName: brokerage,
            phone: tenantPhone,
            slogan: agentSlogan,
          });
        } else {
          const isHolidayCard = nextTip.topicKey === "holiday";
          captureUrl = `${SITE_URL}/guide/${tenant.id}?topic=${encodeURIComponent(
            nextTip.topicKey
          )}`;
          const paletteIdMap: Record<string, string> = {
            "holiday-new-year": "new_years",
            "holiday-christmas": "christmas",
            "holiday-thanksgiving": "thanksgiving",
            "holiday-july-4": "independence_day",
            "holiday-memorial-day": "memorial_day",
            "holiday-labor-day": "labor_day",
          };
          const cardUrl = new URL(`${SITE_URL}/api/social/render-card`);
          cardUrl.searchParams.set("id", paletteIdMap[nextTip.id] || nextTip.id);
          cardUrl.searchParams.set("title", nextTip.title);
          cardUrl.searchParams.set("body", nextTip.caption);
          cardUrl.searchParams.set("badge", isHolidayCard ? `${nextTip.badge} • ${nextTip.title}` : nextTip.badge);
          cardUrl.searchParams.set("bgImage", nextTip.bgImage);
          cardUrl.searchParams.set("agentName", agentName);
          cardUrl.searchParams.set("brokerage", brokerage);
          cardUrl.searchParams.set("phone", tenantPhone);
          cardUrl.searchParams.set("brandColor", tenant.brand_color || nextTip.color || "#0EA5E9");
          if (tenant.agent_headshot_url) {
            cardUrl.searchParams.set("headshotUrl", tenant.agent_headshot_url);
          }
          imageUrl = cardUrl.toString();
          contentAngle = isHolidayCard ? "auto_holiday_greeting" : "auto_tip_rotation";
          themeLabel = nextTip.badge;
          if (!isHolidayCard) newlyPostedTipId = nextTip.id;

          caption = buildCleanTipOrHolidayCaption({
            title: nextTip.title,
            body: nextTip.caption,
            isHoliday: isHolidayCard,
            topicKey: nextTip.topicKey,
            captureUrl,
            agentName,
            brokerageName: brokerage,
            phone: tenantPhone,
            slogan: agentSlogan,
            cityOrArea: listings[0]?.city || "Jacksonville",
          });
        }

        const pubRes = await dispatchInProcess({
          tenantId: tenant.id,
          listingId: chosenListing?.id || null,
          platform,
          caption,
          videoUrl: chosenVideo?.video_url || null,
          mediaUrl: !chosenVideo ? imageUrl : null,
          imageUrl: !chosenVideo ? imageUrl : null,
          captureUrl,
          contentAngle,
        });

        const actuallyPublished = pubRes.ok && String(pubRes.data?.mode || "").startsWith("published_");
        if (actuallyPublished) {
          newRecentStudioEntries.push({
            id: `auto-${platform}-${Date.now()}`,
            theme: themeLabel,
            caption,
            mediaUrl: chosenVideo?.video_url || imageUrl || "",
            platforms: [platform],
            createdAt: nowIso,
          });
        }

        results.push({
          type: contentAngle,
          tenantId: tenant.id,
          platform,
          usedVideo: Boolean(chosenVideo?.video_url),
          ok: actuallyPublished,
          mode: pubRes.data?.mode,
          detail: pubRes.data?.detail || pubRes.data?.error || pubRes.data?.mode,
        });
      }

      const tenantErrors = results
        .filter((r) => r.tenantId === tenant.id && !r.ok)
        .map((r) => `${r.platform}: ${r.detail || "publish_failed"}`);

      if (!previewOnly && (newRecentStudioEntries.length > 0 || tenantErrors.length > 0)) {
        // Re-fetch fresh mainline_config so we NEVER overwrite rotated tiktok_refresh_token saved during publish!
        const { data: latestTenantRow } = await supabase
          .from("tenants")
          .select("mainline_config")
          .eq("id", tenant.id)
          .maybeSingle();
        const latestCfg = ((latestTenantRow?.mainline_config || cfg) as Record<string, any>);
        const latestStudioCfg = (latestCfg.social_autopost || studioAutoCfg) as Record<string, any>;

        const existingRecent = Array.isArray(latestStudioCfg.recent_posts)
          ? latestStudioCfg.recent_posts
          : [];
        const nextPostedTips = newlyPostedTipId
          ? Array.from(new Set([...postedTipIds, newlyPostedTipId]))
          : postedTipIds;

        await supabase
          .from("tenants")
          .update({
            mainline_config: {
              ...latestCfg,
              social_autopost: {
                ...latestStudioCfg,
                last_cron_run_at: nowIso,
                last_errors: tenantErrors,
                posted_tip_ids: nextPostedTips,
                recent_posts: [...newRecentStudioEntries, ...existingRecent].slice(
                  0,
                  24
                ),
              },
            },
          })
          .eq("id", tenant.id);
      }
    }

    if (previewOnly) {
      return NextResponse.json({
        ok: true,
        checkedAt: nowIso,
        inPostingWindow,
        upcomingQueue,
      });
    }

    return NextResponse.json({
      ok: true,
      checkedAt: nowIso,
      processed: results.length,
      results,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Social autopost cron failed" },
      { status: 500 }
    );
  }
}