import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

async function getFreshYouTubeToken(ytOauth: any): Promise<string | null> {
  if (!ytOauth) return null;
  if (
    ytOauth.access_token &&
    Number(ytOauth.expires_at || 0) > Date.now() + 60_000
  ) {
    return String(ytOauth.access_token);
  }

  const clientId =
    process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  const clientSecret =
    process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !ytOauth.refresh_token) {
    return ytOauth.access_token ? String(ytOauth.access_token) : null;
  }

  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: String(ytOauth.refresh_token),
        grant_type: "refresh_token",
      }),
    });
    const json = await res.json().catch(() => ({}));
    return res.ok && json.access_token ? String(json.access_token) : null;
  } catch {
    return null;
  }
}

async function uploadVideoToYouTubeShorts(params: {
  accessToken: string;
  videoUrl: string;
  title: string;
  description: string;
}): Promise<{ ok: boolean; videoId?: string; errorDetail?: string }> {
  try {
    const vidRes = await fetch(params.videoUrl);
    if (!vidRes.ok) {
      return {
        ok: false,
        errorDetail: `Could not fetch videoUrl (${vidRes.status})`,
      };
    }

    const videoBuffer = Buffer.from(await vidRes.arrayBuffer());
    const contentType = vidRes.headers.get("content-type") || "video/mp4";

    const cleanTitleBase = params.title
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 88);
    const shortTitle = cleanTitleBase.toLowerCase().includes("#shorts")
      ? cleanTitleBase
      : `${cleanTitleBase} #Shorts`;

    const shortDescription = params.description
      .toLowerCase()
      .includes("#shorts")
      ? params.description
      : `${params.description}\n\n#Shorts #RealEstate #HomesForSale`;

    const initRes = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(videoBuffer.byteLength),
          "X-Upload-Content-Type": contentType,
        },
        body: JSON.stringify({
          snippet: {
            title: shortTitle,
            description: shortDescription,
            categoryId: "22",
          },
          status: {
            privacyStatus: "public",
            selfDeclaredMadeForKids: false,
          },
        }),
      }
    );

    const uploadUrl = initRes.headers.get("location");
    if (!initRes.ok || !uploadUrl) {
      const errTxt = await initRes.text().catch(() => "");
      return {
        ok: false,
        errorDetail: errTxt || `YouTube init HTTP ${initRes.status}`,
      };
    }

    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Length": String(videoBuffer.byteLength),
        "Content-Type": contentType,
      },
      body: videoBuffer,
    });

    const putJson = await putRes.json().catch(() => ({}));
    if (!putRes.ok) {
      return {
        ok: false,
        errorDetail:
          putJson?.error?.message || `YouTube upload HTTP ${putRes.status}`,
      };
    }

    return { ok: true, videoId: putJson?.id };
  } catch (err: any) {
    return { ok: false, errorDetail: err?.message || "YouTube network error" };
  }
}

export async function POST(request: Request) {
  try {
    const {
      tenantId,
      listingId,
      platform,
      caption,
      videoScript,
      captureUrl,
      mediaUrl,
      videoUrl,
      youtubeAccessToken,
      contentAngle,
      scheduledFor,
    } = await request.json();

    if (!tenantId || !platform || !caption) {
      return NextResponse.json(
        { error: "tenantId, platform, and caption are required." },
        { status: 400 }
      );
    }

    const normalizedPlatform = String(platform).toLowerCase().trim();

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: tenant } = await supabase
      .from("tenants")
      .select(
        "name, brokerage, agent_name, brokerage_logo_url, social_webhook_url, meta_page_id, meta_access_token, linkedin_access_token, tiktok_access_token, mainline_config"
      )
      .eq("id", tenantId)
      .maybeSingle();

    const brokerageName =
      tenant?.brokerage?.trim() || tenant?.name?.trim() || "";
    const agentName = tenant?.agent_name?.trim() || "";

    // Enforce Florida FREC brokerage name disclosure on every outbound marketing caption
    let compliantCaption = String(caption).trim();
    if (
      brokerageName &&
      !compliantCaption.toLowerCase().includes(brokerageName.toLowerCase())
    ) {
      const stamp = agentName
        ? `\n\nMarketed by ${agentName} • ${brokerageName}`
        : `\n\nMarketed by ${brokerageName}`;
      compliantCaption = `${compliantCaption}${stamp}`;
    }

    let deliveryMode = "logged_ready";
    let apiDetail =
      "Saved to OperReach Social Queue & copied to clipboard for instant posting.";

    // 1. DIRECT YOUTUBE SHORTS AUTO-POST (Official YouTube Data API v3 Resumable Upload)
    if (
      (normalizedPlatform === "youtube_shorts" ||
        normalizedPlatform === "youtube") &&
      !scheduledFor
    ) {
      const ytOauth = tenant?.mainline_config?.youtube_oauth;
      const ytToken =
        youtubeAccessToken || (await getFreshYouTubeToken(ytOauth));

      if (ytToken && videoUrl && !String(videoUrl).startsWith("blob:")) {
        const firstLineTitle =
          compliantCaption.split("\n")[0]?.trim() ||
          `Featured Property • ${brokerageName || "Real Estate"}`;

        const ytResult = await uploadVideoToYouTubeShorts({
          accessToken: ytToken,
          videoUrl: String(videoUrl),
          title: firstLineTitle,
          description: captureUrl
            ? `${compliantCaption}\n\nFull Gallery & Private Tour Times: ${captureUrl}`
            : compliantCaption,
        });

        if (ytResult.ok) {
          deliveryMode = "published_youtube_short";
          apiDetail = ytResult.videoId
            ? `AI Vertical Video published directly to YouTube Shorts (https://youtube.com/shorts/${ytResult.videoId})!`
            : "AI Vertical Video published directly to YouTube Shorts!";
        } else {
          apiDetail = `YouTube Shorts notice: ${
            ytResult.errorDetail || "Verify YouTube channel connection in Settings."
          }`;
        }
      } else {
        const reasons: string[] = [];
        if (!ytToken) reasons.push("YouTube channel not connected in Settings");
        if (!videoUrl || String(videoUrl).startsWith("blob:")) {
          reasons.push("generate or attach an MP4 video first to publish a Short");
        }
        apiDetail = `Saved to Social Queue (YouTube Shorts skipped: ${reasons.join(
          ", "
        )}).`;
      }
    }

    // 2. DIRECT TIKTOK AUTO-POST (Official TikTok Content Posting API v2)
    if (
      normalizedPlatform === "tiktok" &&
      tenant?.tiktok_access_token &&
      videoUrl &&
      !String(videoUrl).startsWith("blob:") &&
      !scheduledFor
    ) {
      const token = String(tenant.tiktok_access_token).trim();

      const reqOrigin = new URL(request.url).origin;
      const publicOrigin = reqOrigin.includes("localhost")
        ? "https://operreach.com"
        : reqOrigin;
      const verifiedTiktokVideoUrl = videoUrl.startsWith(publicOrigin)
        ? videoUrl
        : `${publicOrigin}/api/social/tiktok/media?src=${encodeURIComponent(
            videoUrl
          )}`;

      const creatorRes = await fetch(
        "https://open.tiktokapis.com/v2/post/publish/creator_info/query/",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
        }
      ).catch(() => null);

      const creatorData = creatorRes
        ? await creatorRes.json().catch(() => ({}))
        : {};
      const privacyOptions: string[] =
        creatorData?.data?.privacy_level_options || [];
      const privacyLevel = privacyOptions.includes("SELF_ONLY")
        ? "SELF_ONLY"
        : privacyOptions[0] || "SELF_ONLY";

      const directTiktokRes = await fetch(
        "https://open.tiktokapis.com/v2/post/publish/video/init/",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
          body: JSON.stringify({
            post_info: {
              title: compliantCaption.slice(0, 2100),
              privacy_level: privacyLevel,
              disable_duet: false,
              disable_comment: false,
              disable_stitch: false,
            },
            source_info: {
              source: "PULL_FROM_URL",
              video_url: verifiedTiktokVideoUrl,
            },
          }),
        }
      );

      const directData = await directTiktokRes.json().catch(() => ({}));
      const directOk =
        directTiktokRes.ok &&
        (!directData?.error?.code || directData.error.code === "ok");

      if (directOk) {
        deliveryMode = "published_tiktok_direct";
        apiDetail =
          privacyLevel === "SELF_ONLY"
            ? "AI Video auto-posted directly to your TikTok profile (Sandbox Private mode)!"
            : "AI Video auto-posted directly to your TikTok profile!";
      } else {
        const inboxRes = await fetch(
          "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json; charset=UTF-8",
            },
            body: JSON.stringify({
              source_info: {
                source: "PULL_FROM_URL",
                video_url: verifiedTiktokVideoUrl,
              },
            }),
          }
        );

        const inboxData = await inboxRes.json().catch(() => ({}));
        const inboxOk =
          inboxRes.ok &&
          (!inboxData?.error?.code || inboxData.error.code === "ok");

        if (inboxOk) {
          deliveryMode = "published_tiktok_inbox";
          const directReason = directData?.error?.code
            ? ` (Direct Post skipped: ${directData.error.code}${
                directData.error.message ? ` — ${directData.error.message}` : ""
              })`
            : "";
          apiDetail = `AI Video pushed to your TikTok App Inbox!${directReason}`;
        } else {
          const errCode =
            inboxData?.error?.code || directData?.error?.code || "tiktok_error";
          const errMsg =
            inboxData?.error?.message ||
            directData?.error?.message ||
            "Verify TikTok token & URL property verification in TikTok Developer Portal.";
          apiDetail = `TikTok API notice (${errCode}): ${errMsg}`;
        }
      }
    } else if (normalizedPlatform === "tiktok") {
      const reasons: string[] = [];
      if (!tenant?.tiktok_access_token) reasons.push("missing TikTok token");
      if (!videoUrl || String(videoUrl).startsWith("blob:")) {
        reasons.push("missing public videoUrl (still local blob or empty)");
      }
      if (scheduledFor) reasons.push("scheduledFor is set");
      apiDetail = `Saved to Social Queue (TikTok API skipped: ${reasons.join(
        ", "
      )}).`;
    }

    // 3. DIRECT FACEBOOK PAGE PUBLISH (Video Reel or Feed Post)
    if (
      normalizedPlatform === "facebook" &&
      tenant?.meta_page_id &&
      tenant?.meta_access_token &&
      !scheduledFor
    ) {
      if (videoUrl) {
        const fbVidRes = await fetch(
          `https://graph.facebook.com/v20.0/${tenant.meta_page_id}/videos`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              file_url: videoUrl,
              description: compliantCaption,
              access_token: tenant.meta_access_token,
            }),
          }
        );
        if (fbVidRes.ok) {
          deliveryMode = "published_direct";
          apiDetail =
            "AI Video published directly to your connected Facebook Page!";
        }
      } else {
        const fbRes = await fetch(
          `https://graph.facebook.com/v20.0/${tenant.meta_page_id}/feed`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: compliantCaption,
              link: captureUrl,
              access_token: tenant.meta_access_token,
            }),
          }
        );
        if (fbRes.ok) {
          deliveryMode = "published_direct";
          apiDetail = "Published directly to your connected Facebook Page!";
        }
      }
    }

    // 4. DIRECT INSTAGRAM REELS OR IMAGE PUBLISH
    if (
      normalizedPlatform === "instagram" &&
      tenant?.meta_page_id &&
      tenant?.meta_access_token &&
      (videoUrl || mediaUrl) &&
      !scheduledFor
    ) {
      const containerPayload = videoUrl
        ? {
            media_type: "REELS",
            video_url: videoUrl,
            caption: compliantCaption,
            access_token: tenant.meta_access_token,
          }
        : {
            image_url: mediaUrl,
            caption: compliantCaption,
            access_token: tenant.meta_access_token,
          };

      const containerRes = await fetch(
        `https://graph.facebook.com/v20.0/${tenant.meta_page_id}/media`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(containerPayload),
        }
      );
      const containerData = await containerRes.json().catch(() => ({}));
      if (containerData?.id) {
        const pubRes = await fetch(
          `https://graph.facebook.com/v20.0/${tenant.meta_page_id}/media_publish`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              creation_id: containerData.id,
              access_token: tenant.meta_access_token,
            }),
          }
        );
        if (pubRes.ok) {
          deliveryMode = "published_direct";
          apiDetail = videoUrl
            ? "AI Reel published directly to your connected Instagram account!"
            : "Published directly to your connected Instagram Business account!";
        }
      }
    }

    // 5. DIRECT LINKEDIN POST PUBLISH
    if (
      normalizedPlatform === "linkedin" &&
      tenant?.linkedin_access_token &&
      !scheduledFor
    ) {
      const meRes = await fetch("https://api.linkedin.com/v2/userinfo", {
        headers: { Authorization: `Bearer ${tenant.linkedin_access_token}` },
      }).catch(() => null);
      const meData = meRes ? await meRes.json().catch(() => ({})) : {};

      if (meData?.sub) {
        const liRes = await fetch("https://api.linkedin.com/v2/ugcPosts", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tenant.linkedin_access_token}`,
            "Content-Type": "application/json",
            "X-Restli-Protocol-Version": "2.0.0",
          },
          body: JSON.stringify({
            author: `urn:li:person:${meData.sub}`,
            lifecycleState: "PUBLISHED",
            specificContent: {
              "com.linkedin.ugc.ShareContent": {
                shareCommentary: { text: compliantCaption },
                shareMediaCategory: "ARTICLE",
                media: [
                  {
                    status: "READY",
                    originalUrl: captureUrl,
                  },
                ],
              },
            },
            visibility: {
              "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
            },
          }),
        });
        if (liRes.ok) {
          deliveryMode = "published_direct";
          apiDetail = "Published directly to your connected LinkedIn profile!";
        }
      }
    }

    // 6. UNIVERSAL MAKE / ZAPIER / BUFFER WEBHOOK DISPATCH
    if (
      tenant?.social_webhook_url &&
      (scheduledFor || !deliveryMode.startsWith("published_"))
    ) {
      const hookRes = await fetch(tenant.social_webhook_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: normalizedPlatform,
          caption: compliantCaption,
          video_script: videoScript || null,
          video_url: videoUrl || null,
          media_url: mediaUrl || null,
          brokerage_name: brokerageName,
          brokerage_logo_url: tenant?.brokerage_logo_url || null,
          agent_name: agentName,
          capture_url: captureUrl,
          content_angle: contentAngle || "payment_breakdown",
          scheduled_for: scheduledFor || new Date().toISOString(),
        }),
      }).catch(() => null);

      if (hookRes?.ok) {
        deliveryMode = scheduledFor ? "scheduled_webhook" : "published_webhook";
        apiDetail = scheduledFor
          ? `Scheduled for ${new Date(
              scheduledFor
            ).toLocaleString()} via your Social Autoposter webhook!`
          : `Dispatched AI post & video to ${normalizedPlatform.toUpperCase()} via your Social Autoposter webhook!`;
      }
    }

    const { data: savedPost } = await supabase
      .from("social_posts")
      .insert([
        {
          tenant_id: tenantId,
          listing_id: listingId || null,
          platform: normalizedPlatform,
          caption: compliantCaption,
          video_script: videoScript || null,
          capture_url: captureUrl || null,
          media_url: videoUrl || mediaUrl || null,
          video_url: videoUrl || null,
          content_angle: contentAngle || null,
          status: deliveryMode,
          scheduled_for: scheduledFor || null,
        },
      ])
      .select()
      .maybeSingle();

    return NextResponse.json({
      success: true,
      mode: deliveryMode,
      message: apiDetail,
      post: savedPost,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to publish post";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}