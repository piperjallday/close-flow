import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatDashedPhone, formatAgentBrandFooter, extractListingCourtesyLine } from "@/lib/socialFormatting";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GRAPH_VERSION = "v21.0";

function isVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(String(url).trim());
}

async function resolvePageToken(
  userToken: string,
  pageId: string,
  storedPageToken?: string | null
): Promise<string> {
  if (storedPageToken) return storedPageToken;
  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,access_token&limit=50&access_token=${encodeURIComponent(
        userToken
      )}`,
      { cache: "no-store" }
    );
    const data = await res.json().catch(() => ({}));
    const matched = (data?.data || []).find((p: any) => p.id === pageId);
    if (matched?.access_token) return String(matched.access_token);
  } catch {}
  return userToken;
}

async function resolveInstagramAccountId(
  accessToken: string,
  pageId: string,
  storedIgId?: string | null
): Promise<string | null> {
  if (storedIgId) return String(storedIgId);
  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
        pageId
      )}?fields=instagram_business_account&access_token=${encodeURIComponent(
        accessToken
      )}`,
      { cache: "no-store" }
    );
    const data = await res.json().catch(() => ({}));
    return data?.instagram_business_account?.id
      ? String(data.instagram_business_account.id)
      : null;
  } catch {
    return null;
  }
}

async function waitForInstagramContainer(
  containerId: string,
  accessToken: string,
  isVideo: boolean
): Promise<{ ready: boolean; error?: string }> {
  const maxAttempts = isVideo ? 15 : 8;
  const delayMs = isVideo ? 3000 : 1500;

  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, delayMs));
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
        containerId
      )}?fields=status_code,status&access_token=${encodeURIComponent(
        accessToken
      )}`,
      { cache: "no-store" }
    ).catch(() => null);

    const data = res ? await res.json().catch(() => ({})) : {};
    const statusCode = String(data?.status_code || "").toUpperCase();

    if (statusCode === "FINISHED" || statusCode === "PUBLISHED") {
      return { ready: true };
    }
    if (statusCode === "ERROR" || statusCode === "EXPIRED") {
      return {
        ready: false,
        error:
          data?.status ||
          `Instagram media processing failed (${statusCode}).`,
      };
    }
  }

  return {
    ready: false,
    error:
      "Instagram media is still processing. Please try again in a moment.",
  };
}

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
      videoUrl: rawVideoUrl,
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
    const resolvedVideoUrl =
      rawVideoUrl || (isVideoUrl(mediaUrl) ? mediaUrl : null);
    const resolvedImageUrl =
      !isVideoUrl(mediaUrl) && mediaUrl ? String(mediaUrl) : null;

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: tenant } = await supabase
      .from("tenants")
      .select(
        "name, brokerage, agent_name, mainline_phone_number, business_phone, twilio_phone_number, brokerage_logo_url, social_webhook_url, meta_page_id, meta_instagram_id, meta_access_token, meta_page_access_token, linkedin_access_token, tiktok_access_token, mainline_config"
      )
      .eq("id", tenantId)
      .maybeSingle();

    const brokerageName =
      tenant?.brokerage?.trim() || tenant?.name?.trim() || "";
    const agentName = tenant?.agent_name?.trim() || "";
    const agentPhone = String(
      tenant?.mainline_phone_number ||
        tenant?.business_phone ||
        tenant?.twilio_phone_number ||
        ""
    ).trim();

    // Normalize any raw +1XXXXXXXXXX phone numbers inside caption into 📞 904-559-1723 format
    let compliantCaption = String(caption)
      .trim()
      .replace(/\+1(\d{3})(\d{3})(\d{4})\b/g, "📞 $1-$2-$3");

    const dashedPhone = formatDashedPhone(agentPhone);
    const brandFooter = formatAgentBrandFooter({
      agentName,
      brokerageName,
      phone: dashedPhone,
    });

    const hasAgent = !agentName || compliantCaption.toLowerCase().includes(agentName.toLowerCase());
    const hasBrokerage = !brokerageName || compliantCaption.toLowerCase().includes(brokerageName.toLowerCase());
    const phoneDigits10 = dashedPhone.replace(/\D/g, "").slice(-10);
    const hasPhone = !phoneDigits10 || compliantCaption.replace(/\D/g, "").includes(phoneDigits10);

    if (brandFooter && (!hasAgent || !hasBrokerage || !hasPhone)) {
      compliantCaption = `${compliantCaption}\n\n${brandFooter}`;
    }

    // If tied to a courtesy listing, ensure "Listing courtesy of ..." appears at the bottom
    if (listingId && !/listing courtesy of/i.test(compliantCaption)) {
      const { data: listingRow } = await supabase
        .from("listings")
        .select("*")
        .eq("id", listingId)
        .maybeSingle();
      const courtesyLine = extractListingCourtesyLine(listingRow, brokerageName);
      if (courtesyLine) {
        compliantCaption = `${compliantCaption}\n${courtesyLine}`;
      }
    }

    let deliveryMode = "logged_ready";
    let apiDetail = "Could not publish directly — verify account connection.";
    let externalPostId: string | null = null;

    // 1. DIRECT YOUTUBE SHORTS AUTO-POST
    if (
      (normalizedPlatform === "youtube_shorts" ||
        normalizedPlatform === "youtube") &&
      !scheduledFor
    ) {
      const ytOauth = tenant?.mainline_config?.youtube_oauth;
      const ytToken =
        youtubeAccessToken || (await getFreshYouTubeToken(ytOauth));

      if (
        ytToken &&
        resolvedVideoUrl &&
        !String(resolvedVideoUrl).startsWith("blob:")
      ) {
        const firstLineTitle =
          compliantCaption.split("\n")[0]?.trim() ||
          `Featured Property • ${brokerageName || "Real Estate"}`;

        const ytResult = await uploadVideoToYouTubeShorts({
          accessToken: ytToken,
          videoUrl: String(resolvedVideoUrl),
          title: firstLineTitle,
          description: captureUrl
            ? `${compliantCaption}\n\nFull Gallery & Private Tour Times: ${captureUrl}`
            : compliantCaption,
        });

        if (ytResult.ok) {
          deliveryMode = "published_youtube_short";
          externalPostId = ytResult.videoId || null;
          apiDetail = ytResult.videoId
            ? `Published to YouTube Shorts (https://youtube.com/shorts/${ytResult.videoId})!`
            : "Published directly to YouTube Shorts!";
        } else {
          apiDetail = `YouTube Shorts error: ${
            ytResult.errorDetail || "Verify YouTube connection in Settings."
          }`;
        }
      } else {
        const reasons: string[] = [];
        if (!ytToken) reasons.push("YouTube channel not connected in Settings");
        if (!resolvedVideoUrl || String(resolvedVideoUrl).startsWith("blob:")) {
          reasons.push("attach an MP4 video to publish a YouTube Short");
        }
        apiDetail = `YouTube Shorts skipped: ${reasons.join(", ")}.`;
      }
    }

    // 2. DIRECT TIKTOK AUTO-POST (Video Required)
    if (
      normalizedPlatform === "tiktok" &&
      tenant?.tiktok_access_token &&
      resolvedVideoUrl &&
      !String(resolvedVideoUrl).startsWith("blob:") &&
      !scheduledFor
    ) {
      let token = String(tenant.tiktok_access_token).trim();

      // Auto-refresh TikTok's 24h access token if expired (or within 5 min of expiry)
      const ttCfg = (tenant?.mainline_config || {}) as Record<string, any>;
      const ttRefreshToken = String(ttCfg.tiktok_refresh_token || "").trim();
      const ttExpiresAt = Number(ttCfg.tiktok_token_expires_at || 0);
      if (ttRefreshToken && (!ttExpiresAt || Date.now() >= ttExpiresAt - 5 * 60 * 1000)) {
        const clientKey = (process.env.TIKTOK_CLIENT_KEY || "").trim().replace(/^["']|["']$/g, "");
        const clientSecret = (process.env.TIKTOK_CLIENT_SECRET || "").trim().replace(/^["']|["']$/g, "");
        if (clientKey && clientSecret) {
          const refBody = new URLSearchParams();
          refBody.set("client_key", clientKey);
          refBody.set("client_secret", clientSecret);
          refBody.set("grant_type", "refresh_token");
          refBody.set("refresh_token", ttRefreshToken);

          const refRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: refBody.toString(),
          }).catch(() => null);

          const refData = refRes ? await refRes.json().catch(() => ({})) : {};
          if (refRes?.ok && refData?.access_token) {
            token = String(refData.access_token).trim();
            const nextExpires = Date.now() + Number(refData.expires_in || 86400) * 1000;
            await supabase
              .from("tenants")
              .update({
                tiktok_access_token: token,
                mainline_config: {
                  ...ttCfg,
                  tiktok_refresh_token: refData.refresh_token || ttRefreshToken,
                  tiktok_token_expires_at: nextExpires,
                },
              })
              .eq("id", tenantId);
          }
        }
      }

      const reqOrigin = new URL(request.url).origin;
      const publicOrigin = reqOrigin.includes("localhost")
        ? "https://operreach.com"
        : reqOrigin;
      const verifiedTiktokVideoUrl = resolvedVideoUrl.startsWith(publicOrigin)
        ? resolvedVideoUrl
        : `${publicOrigin}/api/social/tiktok/media?src=${encodeURIComponent(
            resolvedVideoUrl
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
      const privacyLevel = privacyOptions.includes("PUBLIC_TO_EVERYONE")
        ? "PUBLIC_TO_EVERYONE"
        : privacyOptions[0] || "SELF_ONLY";

      // Strip raw https:// URLs from TikTok API caption (TikTok flags raw external URLs as spam_risk and doesn't hyperlink them anyway)
      const tiktokSafeCaption = compliantCaption
        .replace(/https?:\/\/\S+/gi, "(Link in bio)")
        .replace(/\(\s*Link in bio\s*\)\s*\(\s*Link in bio\s*\)/gi, "(Link in bio)")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, 2000);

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
              title: tiktokSafeCaption,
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
      const directErrCode = String(directData?.error?.code || "");
      const directOk =
        directTiktokRes.ok && (!directErrCode || directErrCode === "ok");

      if (directOk) {
        deliveryMode = "published_tiktok_direct";
        externalPostId = directData?.data?.publish_id || null;
        apiDetail =
          privacyLevel === "SELF_ONLY"
            ? "Video posted directly to TikTok (Self-Only mode until app audit completes)."
            : "Video posted directly to your public TikTok profile!";
      } else if (directErrCode.includes("spam_risk")) {
        // When TikTok returns spam_risk_too_many_posts or spam_risk_too_many_pending_share, TikTok rejects API uploads for ~24h (so nothing lands in Inbox either)
        apiDetail =
          directErrCode === "spam_risk_too_many_pending_share"
            ? "TikTok paused new uploads because 5+ pending drafts are waiting in your TikTok mobile app (Inbox → System Notifications). Clear or publish those drafts in the TikTok app first."
            : `TikTok temporary 24h anti-spam cooldown (${directErrCode}) from rapid API test uploads today — Facebook, Instagram, YouTube & LinkedIn remain unaffected, and TikTok resets automatically after cooldown.`;
      } else if (
        directErrCode === "unaudited_client_can_only_post_to_private_accounts" &&
        privacyLevel !== "SELF_ONLY"
      ) {
        // Retry Direct Post automatically with SELF_ONLY so it still auto-posts straight to the profile without going to Inbox drafts
        const retryDirect = await fetch(
          "https://open.tiktokapis.com/v2/post/publish/video/init/",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json; charset=UTF-8",
            },
            body: JSON.stringify({
              post_info: {
                title: tiktokSafeCaption,
                privacy_level: "SELF_ONLY",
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
        const retryData = await retryDirect.json().catch(() => ({}));
        const retryCode = String(retryData?.error?.code || "");
        if (retryDirect.ok && (!retryCode || retryCode === "ok")) {
          deliveryMode = "published_tiktok_direct";
          externalPostId = retryData?.data?.publish_id || null;
          apiDetail = "Video auto-posted directly to TikTok (Self-Only visibility until TikTok app audit is approved).";
        } else {
          apiDetail = `TikTok Direct Post error (${retryCode || directErrCode}): ${retryData?.error?.message || directData?.error?.message || "Reconnect TikTok in Settings to refresh video.publish scope."}`;
        }
      } else {
        // Never dump un-posted drafts into TikTok Inbox (which triggers TikTok's 5-draft pending spam cap!)
        const errMsg =
          directData?.error?.message ||
          "Reconnect TikTok in Settings to ensure Direct Post (video.publish) permission is active.";
        apiDetail = `TikTok Direct Post error (${directErrCode || "tiktok_direct_error"}): ${errMsg}`;
      }
    } else if (normalizedPlatform === "tiktok" && !scheduledFor) {
      const reasons: string[] = [];
      if (!tenant?.tiktok_access_token) reasons.push("TikTok not connected");
      if (!resolvedVideoUrl || String(resolvedVideoUrl).startsWith("blob:")) {
        reasons.push("TikTok requires an MP4 video (photos are not supported)");
      }
      apiDetail = `TikTok skipped: ${reasons.join(", ")}.`;
    }

    // 3. DIRECT FACEBOOK PAGE PUBLISH (Uses Page Access Token!)
    if (
      normalizedPlatform === "facebook" &&
      tenant?.meta_page_id &&
      tenant?.meta_access_token &&
      !scheduledFor
    ) {
      const pageToken = await resolvePageToken(
        tenant.meta_access_token,
        tenant.meta_page_id,
        tenant.meta_page_access_token
      );

      if (resolvedVideoUrl) {
        const fbVidRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${tenant.meta_page_id}/videos`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              file_url: resolvedVideoUrl,
              description: compliantCaption,
              access_token: pageToken,
            }),
          }
        );
        const fbVidJson = await fbVidRes.json().catch(() => ({}));
        if (fbVidRes.ok && fbVidJson?.id) {
          deliveryMode = "published_direct";
          externalPostId = String(fbVidJson.id);
          apiDetail = "Video published directly to your Facebook Page!";
        } else {
          apiDetail = `Facebook video error: ${
            fbVidJson?.error?.message || `HTTP ${fbVidRes.status}`
          }`;
        }
      } else if (resolvedImageUrl) {
        const fbPhotoRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${tenant.meta_page_id}/photos`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url: resolvedImageUrl,
              caption: compliantCaption,
              published: true,
              access_token: pageToken,
            }),
          }
        );
        const fbPhotoJson = await fbPhotoRes.json().catch(() => ({}));
        if (fbPhotoRes.ok && fbPhotoJson?.id) {
          deliveryMode = "published_direct";
          externalPostId = String(fbPhotoJson.post_id || fbPhotoJson.id);
          apiDetail = "Photo published directly to your Facebook Page!";
        } else {
          apiDetail = `Facebook photo error: ${
            fbPhotoJson?.error?.message || `HTTP ${fbPhotoRes.status}`
          }`;
        }
      } else {
        const fbRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${tenant.meta_page_id}/feed`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: compliantCaption,
              link: captureUrl,
              access_token: pageToken,
            }),
          }
        );
        const fbJson = await fbRes.json().catch(() => ({}));
        if (fbRes.ok && fbJson?.id) {
          deliveryMode = "published_direct";
          externalPostId = String(fbJson.id);
          apiDetail = "Published directly to your Facebook Page!";
        } else {
          apiDetail = `Facebook feed error: ${
            fbJson?.error?.message || `HTTP ${fbRes.status}`
          }`;
        }
      }
    }

    // 4. DIRECT INSTAGRAM REELS OR IMAGE PUBLISH (Uses meta_instagram_id + polling!)
    if (
      normalizedPlatform === "instagram" &&
      tenant?.meta_page_id &&
      tenant?.meta_access_token &&
      !scheduledFor
    ) {
      if (!resolvedVideoUrl && !resolvedImageUrl) {
        apiDetail = "Instagram requires a photo or MP4 video to publish.";
      } else {
        const igToken = String(tenant.meta_access_token).trim();
        const igId = await resolveInstagramAccountId(
          igToken,
          tenant.meta_page_id,
          tenant.meta_instagram_id
        );

        if (!igId) {
          apiDetail =
            "No Instagram Business Account linked to your Facebook Page.";
        } else {
          const containerPayload = resolvedVideoUrl
            ? {
                media_type: "REELS",
                video_url: resolvedVideoUrl,
                caption: compliantCaption,
                access_token: igToken,
              }
            : {
                image_url: resolvedImageUrl,
                caption: compliantCaption,
                access_token: igToken,
              };

          const containerRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${igId}/media`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(containerPayload),
            }
          );
          const containerData = await containerRes.json().catch(() => ({}));

          if (containerRes.ok && containerData?.id) {
            const waitRes = await waitForInstagramContainer(
              String(containerData.id),
              igToken,
              Boolean(resolvedVideoUrl)
            );

            if (!waitRes.ready) {
              apiDetail = `Instagram processing error: ${waitRes.error}`;
            } else {
              const pubRes = await fetch(
                `https://graph.facebook.com/${GRAPH_VERSION}/${igId}/media_publish`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    creation_id: containerData.id,
                    access_token: igToken,
                  }),
                }
              );
              const pubJson = await pubRes.json().catch(() => ({}));
              if (pubRes.ok && pubJson?.id) {
                deliveryMode = "published_direct";
                externalPostId = String(pubJson.id);
                apiDetail = resolvedVideoUrl
                  ? "Reel published directly to Instagram!"
                  : "Photo published directly to Instagram!";
              } else {
                apiDetail = `Instagram publish error: ${
                  pubJson?.error?.message || `HTTP ${pubRes.status}`
                }`;
              }
            }
          } else {
            apiDetail = `Instagram media container error: ${
              containerData?.error?.message || `HTTP ${containerRes.status}`
            }`;
          }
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
        const authorUrn = `urn:li:person:${meData.sub}`;
        const liToken = String(tenant.linkedin_access_token).trim();
        let uploadedVideoUrn: string | null = null;
        let videoUploadErr: string | null = null;

        if (resolvedVideoUrl && !String(resolvedVideoUrl).startsWith("blob:")) {
          try {
            const vidRes = await fetch(String(resolvedVideoUrl));
            if (!vidRes.ok) {
              throw new Error(`Failed to fetch video (${vidRes.status})`);
            }
            const videoBuffer = await vidRes.arrayBuffer();

            const regRes = await fetch(
              "https://api.linkedin.com/v2/assets?action=registerUpload",
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${liToken}`,
                  "Content-Type": "application/json",
                  "X-Restli-Protocol-Version": "2.0.0",
                },
                body: JSON.stringify({
                  registerUploadRequest: {
                    recipes: ["urn:li:digitalmediaRecipe:feedshare-video"],
                    owner: authorUrn,
                    serviceRelationships: [
                      {
                        relationshipType: "OWNER",
                        identifier: "urn:li:userGeneratedContent",
                      },
                    ],
                  },
                }),
              }
            );
            const regData = await regRes.json().catch(() => ({}));
            const uploadUrl =
              regData?.value?.uploadMechanism?.[
                "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"
              ]?.uploadUrl;
            const assetUrn = regData?.value?.asset;

            if (!regRes.ok || !uploadUrl || !assetUrn) {
              throw new Error(
                regData?.message || `LinkedIn registerUpload HTTP ${regRes.status}`
              );
            }

            const putRes = await fetch(uploadUrl, {
              method: "PUT",
              headers: {
                Authorization: `Bearer ${liToken}`,
                "Content-Type": "application/octet-stream",
              },
              body: videoBuffer,
            });
            if (!putRes.ok) {
              throw new Error(`LinkedIn video binary upload HTTP ${putRes.status}`);
            }

            uploadedVideoUrn = assetUrn;
          } catch (err: any) {
            videoUploadErr = err?.message || "Video upload failed";
          }
        }

        const shareContent = uploadedVideoUrn
          ? {
              shareCommentary: { text: compliantCaption },
              shareMediaCategory: "VIDEO",
              media: [
                {
                  status: "READY",
                  media: uploadedVideoUrn,
                  title: {
                    text:
                      compliantCaption.split("\n")[0]?.slice(0, 120) ||
                      "Property Video",
                  },
                },
              ],
            }
          : {
              shareCommentary: { text: compliantCaption },
              shareMediaCategory: "ARTICLE",
              media: [
                {
                  status: "READY",
                  originalUrl: captureUrl,
                },
              ],
            };

        const liRes = await fetch("https://api.linkedin.com/v2/ugcPosts", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${liToken}`,
            "Content-Type": "application/json",
            "X-Restli-Protocol-Version": "2.0.0",
          },
          body: JSON.stringify({
            author: authorUrn,
            lifecycleState: "PUBLISHED",
            specificContent: {
              "com.linkedin.ugc.ShareContent": shareContent,
            },
            visibility: {
              "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
            },
          }),
        });
        if (liRes.ok) {
          deliveryMode = "published_direct";
          apiDetail = uploadedVideoUrn
            ? "Published native video directly to your connected LinkedIn profile!"
            : videoUploadErr
              ? `Published as link post to LinkedIn (video upload fallback: ${videoUploadErr}).`
              : "Published directly to your connected LinkedIn profile!";
        } else {
          const liErr = await liRes.json().catch(() => ({}));
          apiDetail = `LinkedIn error: ${
            liErr?.message || `HTTP ${liRes.status}`
          }`;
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
          video_url: resolvedVideoUrl,
          media_url: resolvedImageUrl || resolvedVideoUrl,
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
          : `Dispatched post to ${normalizedPlatform.toUpperCase()} via webhook!`;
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
          media_url: resolvedVideoUrl || resolvedImageUrl || null,
          video_url: resolvedVideoUrl || null,
          content_angle: contentAngle || null,
          status: deliveryMode,
          scheduled_for: scheduledFor || null,
        },
      ])
      .select()
      .maybeSingle();

    if (!scheduledFor && !deliveryMode.startsWith("published_")) {
      return NextResponse.json(
        {
          success: false,
          mode: deliveryMode,
          error: apiDetail,
          post: savedPost,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      mode: deliveryMode,
      postId: externalPostId,
      message: apiDetail,
      post: savedPost,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to publish post";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}