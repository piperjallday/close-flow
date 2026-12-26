import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { POST as publishSocialPost } from "@/app/api/social/publish/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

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

export async function GET(request: NextRequest) {
  try {
    if (!(await isAuthorized(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const forceNow = request.nextUrl.searchParams.get("force") === "1";
    const now = new Date();
    const nowIso = now.toISOString();

    const supabase = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const results: Array<Record<string, any>> = [];

    // PART 1: Fire any explicitly scheduled posts in social_posts that are due
    const { data: dueScheduled } = await supabase
      .from("social_posts")
      .select("*")
      .in("status", ["scheduled", "scheduled_direct", "queued"])
      .lte("scheduled_for", nowIso)
      .order("scheduled_for", { ascending: true })
      .limit(15);

    for (const post of dueScheduled || []) {
      await supabase
        .from("social_posts")
        .update({ status: "publishing" })
        .eq("id", post.id);

      const pubRes = await dispatchInProcess({
        tenantId: post.tenant_id,
        listingId: post.listing_id,
        platform: post.platform,
        caption: post.caption,
        videoUrl: post.video_url || (String(post.media_url || "").endsWith(".mp4") ? post.media_url : null),
        imageUrl: !post.video_url ? post.media_url : null,
        captureUrl: post.capture_url,
        contentAngle: post.content_angle,
      });

      await supabase
        .from("social_posts")
        .update({
          status: pubRes.ok ? pubRes.data?.mode || "published_direct" : "failed_schedule",
        })
        .eq("id", post.id);

      results.push({
        type: "scheduled_post",
        postId: post.id,
        platform: post.platform,
        ok: pubRes.ok,
        detail: pubRes.data?.error || pubRes.data?.mode,
      });
    }

    // PART 2: Daily Auto-Post Rotation for tenants with social_auto_post channels enabled
    // Check Eastern hour (10 AM - 7 PM window) unless ?force=1
    const estHour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        hour12: false,
      }).format(now)
    );
    if (!forceNow && (estHour < 10 || estHour >= 19)) {
      return NextResponse.json({
        ok: true,
        windowPaused: true,
        estHour,
        scheduledProcessed: results.length,
        results,
      });
    }

    const { data: tenants } = await supabase.from("tenants").select("*");
    const since20hIso = new Date(now.getTime() - 20 * 60 * 60 * 1000).toISOString();

    for (const tenant of tenants || []) {
      const cfg = (tenant.mainline_config || {}) as Record<string, any>;
      const autoCfg = (cfg.social_auto_post || {}) as Record<string, boolean>;

      const enabledPlatforms = (
        ["facebook", "instagram", "youtube_shorts", "tiktok", "linkedin"] as const
      ).filter((p) => Boolean(autoCfg[p]));

      if (enabledPlatforms.length === 0) continue;

      // Load tenant's recent posts (last 30) to enforce 1 auto-post/day/platform and rotate videos/listings
      const [{ data: recentPosts }, { data: completedVideos }, { data: activeListings }] =
        await Promise.all([
          supabase
            .from("social_posts")
            .select("platform, video_url, media_url, listing_id, status, created_at")
            .eq("tenant_id", tenant.id)
            .order("created_at", { ascending: false })
            .limit(40),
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
            .limit(25),
        ]);

      const approvedVideoIds = new Set<string>(
        Array.isArray(cfg.auto_post_video_ids)
          ? cfg.auto_post_video_ids.map(String)
          : []
      );
      const videos = (completedVideos || []).filter(
        (v: any) =>
          approvedVideoIds.has(String(v.id)) &&
          /^https?:\/\//i.test(String(v.video_url || ""))
      );
      const listings = (activeListings || []).filter(
        (l: any) => !/sold|closed|archived/i.test(String(l.status || ""))
      );

      for (const platform of enabledPlatforms) {
        // Check connection prerequisites
        if (platform === "tiktok" && !tenant.tiktok_access_token) continue;
        if (platform === "linkedin" && !tenant.linkedin_access_token) continue;
        if (platform === "youtube_shorts" && !cfg.youtube_oauth?.connected) continue;
        if (
          (platform === "facebook" || platform === "instagram") &&
          (!tenant.meta_access_token || !tenant.meta_page_id)
        ) {
          continue;
        }

        // Skip if already published to this platform in last 20h (unless ?force=1)
        const postedRecently = !forceNow && (recentPosts || []).some(
          (p: any) =>
            p.platform === platform &&
            String(p.status || "").startsWith("published_") &&
            p.created_at >= since20hIso
        );
        if (postedRecently) continue;

        const requiresVideo = platform === "tiktok" || platform === "youtube_shorts";

        // Pick least-recently-used video for this platform so videos rotate cleanly
        const usedUrlsOnPlatform = (recentPosts || [])
          .filter((p: any) => p.platform === platform && (p.video_url || p.media_url))
          .map((p: any) => String(p.video_url || p.media_url));

        const chosenVideo =
          videos.find((v: any) => !usedUrlsOnPlatform.includes(String(v.video_url))) ||
          videos[0] ||
          null;

        if (requiresVideo && !chosenVideo) {
          results.push({
            type: "auto_rotate_skipped",
            tenantId: tenant.id,
            platform,
            reason: "No completed AI video renders available to rotate yet",
          });
          continue;
        }

        // Pick least-recently-used listing for variety
        const usedListingIds = (recentPosts || [])
          .filter((p: any) => p.platform === platform && p.listing_id)
          .map((p: any) => String(p.listing_id));

        const chosenListing =
          (chosenVideo?.listing_id &&
            listings.find((l: any) => l.id === chosenVideo.listing_id)) ||
          listings.find((l: any) => !usedListingIds.includes(String(l.id))) ||
          listings[0] ||
          null;

        const listingPhotos = Array.isArray(chosenListing?.photos)
          ? chosenListing.photos
          : Array.isArray(chosenListing?.images)
          ? chosenListing.images
          : chosenListing?.image_url
          ? [chosenListing.image_url]
          : [];
        const firstPhoto = listingPhotos.find((u: any) => /^https?:\/\//i.test(String(u || ""))) || null;

        if (!chosenVideo && !firstPhoto && platform === "instagram") continue;

        const agentName = tenant.agent_name || "Your Local Specialist";
        const brokerage = tenant.brokerage || tenant.name || "Real Estate";
        const captureUrl = chosenListing
          ? `${SITE_URL}/p/${chosenListing.slug || chosenListing.id}`
          : SITE_URL;

        const priceStr = chosenListing?.price
          ? `$${Number(chosenListing.price).toLocaleString()}`
          : "";
        const specs = [
          chosenListing?.beds ? `${chosenListing.beds} Beds` : "",
          chosenListing?.baths ? `${chosenListing.baths} Baths` : "",
          chosenListing?.sqft ? `${Number(chosenListing.sqft).toLocaleString()} SqFt` : "",
        ]
          .filter(Boolean)
          .join(" • ");

        // Build unique rotating caption (prevents LinkedIn duplicate-content rejection too!)
        const dayTag = new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
        }).format(now);

        const caption = chosenListing
          ? `Featured ${dayTag} Spotlight: ${chosenListing.address}${
              priceStr ? ` — Offered at ${priceStr}` : ""
            }.\n${specs ? `${specs}\n` : ""}\nSee full details & tour link: ${captureUrl}\n\n#RealEstate #HomeTour #PropertySpotlight #${brokerage.replace(/[^A-Za-z0-9]/g, "")}`
          : `${dayTag} Market Tip from ${agentName} at ${brokerage}: Thinking about making a move? Reply or check out current opportunities at ${captureUrl}!\n\n#RealEstateTips #HomeBuying #LocalMarket`;

        const pubRes = await dispatchInProcess({
          tenantId: tenant.id,
          listingId: chosenListing?.id || null,
          platform,
          caption,
          videoUrl: chosenVideo?.video_url || null,
          imageUrl: !chosenVideo ? firstPhoto : null,
          captureUrl,
          contentAngle: "auto_rotation",
        });

        results.push({
          type: "auto_rotation",
          tenantId: tenant.id,
          platform,
          usedVideo: Boolean(chosenVideo?.video_url),
          listing: chosenListing?.address || null,
          ok: pubRes.ok,
          detail: pubRes.data?.error || pubRes.data?.mode,
        });
      }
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