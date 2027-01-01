import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatDashedPhone, formatAgentBrandFooter, extractListingCourtesyLine, sanitizeSocialCaption } from "@/lib/socialFormatting";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GRAPH_VERSION = "v21.0";

function isVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(String(url).trim());
}

function isUnsupportedImageAttachment(url?: string | null): boolean {
  if (!url) return true;
  const s = String(url).trim();
  if (s.startsWith("blob:")) return true;
  return /\.(zip|rar|7z|pdf|doc|docx|csv|xlsx)(\?.*)?$/i.test(s);
}

async function resolvePageToken(
  userToken: string,
  pageId: string,
  storedPageToken?: string | null,
  supabase?: any,
  tenantId?: string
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
    if (matched?.access_token) {
      const freshPageTok = String(matched.access_token);
      if (supabase && tenantId) {
        await supabase
          .from("tenants")
          .update({ meta_page_access_token: freshPageTok })
          .eq("id", tenantId)
          .then(() => {}, () => {});
      }
      return freshPageTok;
    }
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
      imageUrl: rawImageUrl,
      videoUrl: rawVideoUrl,
      youtubeAccessToken,
      contentAngle,
      scheduledFor,
      tiktokSettings,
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
    const candidateImage = rawImageUrl || mediaUrl || null;
    const resolvedImageUrl =
      candidateImage &&
      !isVideoUrl(candidateImage) &&
      !isUnsupportedImageAttachment(candidateImage)
        ? String(candidateImage)
        : null;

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

    const agentSlogan = String(
      (tenant?.mainline_config as any)?.agent_slogan || ""
    ).trim();

    // Sanitize placeholders/punctuation/CTA line breaks, strip same-office courtesy & normalize phones
    let compliantCaption = sanitizeSocialCaption(
      String(caption),
      brokerageName
    ).replace(/\+1(\d{3})(\d{3})(\d{4})\b/g, "\uD83D\uDCDE $1-$2-$3");

    const dashedPhone = formatDashedPhone(agentPhone);
    const brandFooter = formatAgentBrandFooter({
      agentName,
      brokerageName,
      phone: dashedPhone,
      slogan:
        agentSlogan &&
        !compliantCaption.toLowerCase().includes(agentSlogan.toLowerCase())
          ? agentSlogan
          : "",
    });

    const hasAgent =
      !agentName ||
      compliantCaption.toLowerCase().includes(agentName.toLowerCase());
    const hasBrokerage =
      !brokerageName ||
      compliantCaption.toLowerCase().includes(brokerageName.toLowerCase());
    const phoneDigits10 = dashedPhone.replace(/\D/g, "").slice(-10);
    const hasPhone =
      !phoneDigits10 ||
      compliantCaption.replace(/\D/g, "").includes(phoneDigits10);

    // If tied to a courtesy listing, resolve "Listing courtesy of ..."
    let courtesyLine: string | null = null;
    if (listingId && !/listing courtesy of/i.test(compliantCaption)) {
      const { data: listingRow } = await supabase
        .from("listings")
        .select("*")
        .eq("id", listingId)
        .maybeSingle();
      courtesyLine = extractListingCourtesyLine(listingRow, brokerageName);
    }

    const needsBrandFooter = Boolean(
      brandFooter && (!hasAgent || !hasBrokerage || !hasPhone)
    );
    if (needsBrandFooter && agentName) {
      const escapedAgent = agentName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const escapedBrok = brokerageName
        ? brokerageName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        : "";
      // Remove redundant partial "Marketed by <agent>" line before inserting the complete footer with phone
      compliantCaption = compliantCaption.replace(
        new RegExp(
          `[ \\t]*(?:Listed\\/Marketed|Marketed)\\s+by\\s+[^\\n]*${escapedAgent}[^\\n]*\\.?`,
          "gi"
        ),
        ""
      );
      if (escapedBrok) {
        compliantCaption = compliantCaption.replace(
          new RegExp(
            `^[ \\t]*${escapedAgent}\\s*(?:\\u2022|\\||-|,)\\s*${escapedBrok}\\.?[ \\t]*$`,
            "gim"
          ),
          ""
        );
      }
      compliantCaption = compliantCaption.replace(/\n{3,}/g, "\n\n").trim();
    }

    const footerLines = [
      needsBrandFooter ? brandFooter : "",
      courtesyLine || "",
    ].filter(Boolean);

    if (footerLines.length > 0) {
      const footerBlock = footerLines.join("\n");
      const captionLines = compliantCaption.split("\n");
      let lastIdx = captionLines.length - 1;
      while (lastIdx >= 0 && captionLines[lastIdx].trim() === "") lastIdx--;
      const lastLine = lastIdx >= 0 ? captionLines[lastIdx].trim() : "";

      if (lastLine && /^(#[A-Za-z0-9_]+\s*)+$/.test(lastLine)) {
        const bodyPart = captionLines.slice(0, lastIdx).join("\n").trimEnd();
        compliantCaption = `${bodyPart}\n\n${footerBlock}\n\n${lastLine}`;
      } else {
        compliantCaption = `${compliantCaption}\n\n${footerBlock}`;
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
      let token = String(tenant.tiktok_access_token).trim().replace(/^["']|["']$/g, "");
      const ttCfg = (tenant?.mainline_config || {}) as Record<string, any>;
      let ttRefreshToken = String(ttCfg.tiktok_refresh_token || "").trim().replace(/^["']|["']$/g, "");
      const ttExpiresAt = Number(ttCfg.tiktok_token_expires_at || 0);

      const forceRefreshTikTokToken = async (): Promise<string | null> => {
        if (!ttRefreshToken) return null;
        const clientKey = (process.env.TIKTOK_CLIENT_KEY || "").trim().replace(/^["']|["']$/g, "");
        const clientSecret = (process.env.TIKTOK_CLIENT_SECRET || "").trim().replace(/^["']|["']$/g, "");
        if (!clientKey || !clientSecret) return null;

        const refBody = new URLSearchParams();
        refBody.set("client_key", clientKey);
        refBody.set("client_secret", clientSecret);
        refBody.set("grant_type", "refresh_token");
        refBody.set("refresh_token", ttRefreshToken);

        const refRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "Cache-Control": "no-cache",
          },
          body: refBody.toString(),
        }).catch(() => null);

        const rawRef = refRes ? await refRes.json().catch(() => ({})) : {};
        const refPayload = rawRef?.data?.access_token ? rawRef.data : rawRef;
        const freshAccess = String(refPayload?.access_token || "").trim();
        if (!freshAccess) return null;

        const freshRefresh = String(refPayload?.refresh_token || ttRefreshToken).trim();
        const nextExpires = Date.now() + Number(refPayload?.expires_in || 86400) * 1000;
        ttRefreshToken = freshRefresh;

        await supabase
          .from("tenants")
          .update({
            tiktok_access_token: freshAccess,
            mainline_config: {
              ...ttCfg,
              tiktok_refresh_token: freshRefresh,
              tiktok_token_expires_at: nextExpires,
            },
          })
          .eq("id", tenantId);

        return freshAccess;
      };

      // 1) Pre-emptive refresh if 24h token is expired or within 10 minutes of expiry
      if (ttRefreshToken && (!ttExpiresAt || Date.now() >= ttExpiresAt - 10 * 60 * 1000)) {
        const refreshed = await forceRefreshTikTokToken();
        if (refreshed) token = refreshed;
      }

      const queryCreatorInfo = async (activeToken: string) => {
        const r = await fetch(
          "https://open.tiktokapis.com/v2/post/publish/creator_info/query/",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${activeToken}`,
              "Content-Type": "application/json; charset=UTF-8",
            },
          }
        ).catch(() => null);
        return r ? await r.json().catch(() => ({})) : {};
      };

      let creatorData = await queryCreatorInfo(token);

      // 2) Live self-heal: if TikTok invalidated the 24h token early, force-refresh right now and retry!
      if (String(creatorData?.error?.code || "") === "access_token_invalid") {
        const rescuedToken = await forceRefreshTikTokToken();
        if (rescuedToken) {
          token = rescuedToken;
          creatorData = await queryCreatorInfo(token);
        }
      }
      const privacyOptions: string[] =
        creatorData?.data?.privacy_level_options || [];
      const requestedPrivacy = String(tiktokSettings?.privacyLevel || "").trim();
      const privacyLevel =
        requestedPrivacy && (privacyOptions.length === 0 || privacyOptions.includes(requestedPrivacy))
          ? requestedPrivacy
          : privacyOptions.includes("PUBLIC_TO_EVERYONE")
          ? "PUBLIC_TO_EVERYONE"
          : privacyOptions[0] || "SELF_ONLY";

      const tiktokSafeCaption = compliantCaption
        .replace(/https?:\/\/\S+/gi, "(Link in bio)")
        .replace(/\(\s*Link in bio\s*\)\s*\(\s*Link in bio\s*\)/gi, "(Link in bio)")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, 2000);

      // Download the MP4 binary once so we push via FILE_UPLOAD (bypasses TikTok PULL_FROM_URL domain-verification drops!)
      const mp4Fetch = await fetch(resolvedVideoUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        },
      }).catch(() => null);

      if (!mp4Fetch || !mp4Fetch.ok) {
        apiDetail = `TikTok upload skipped: could not download video file (HTTP ${mp4Fetch?.status || 0}).`;
      } else {
        const videoBuf = Buffer.from(await mp4Fetch.arrayBuffer());
        const videoSize = videoBuf.byteLength;

        // TikTok FILE_UPLOAD chunk sizing rules: single chunk if <= 64MB
        const chunkSize = videoSize;
        const totalChunks = 1;

        const initDirectUpload = async (targetPrivacy: string) => {
          const r = await fetch(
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
                  privacy_level: targetPrivacy,
                  disable_duet: tiktokSettings ? !Boolean(tiktokSettings.allowDuet) : false,
                  disable_comment: tiktokSettings ? !Boolean(tiktokSettings.allowComment) : false,
                  disable_stitch: tiktokSettings ? !Boolean(tiktokSettings.allowStitch) : false,
                  ...(tiktokSettings?.commercialContent
                    ? {
                        brand_organic_toggle: Boolean(tiktokSettings.brandOrganic),
                        brand_content_toggle: Boolean(tiktokSettings.brandedContent),
                      }
                    : {}),
                },
                source_info: {
                  source: "FILE_UPLOAD",
                  video_size: videoSize,
                  chunk_size: chunkSize,
                  total_chunk_count: totalChunks,
                },
              }),
            }
          );
          const j = await r.json().catch(() => ({}));
          return { res: r, data: j, errCode: String(j?.error?.code || "") };
        };

        const initInboxUpload = async () => {
          const r = await fetch(
            "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json; charset=UTF-8",
              },
              body: JSON.stringify({
                source_info: {
                  source: "FILE_UPLOAD",
                  video_size: videoSize,
                  chunk_size: chunkSize,
                  total_chunk_count: totalChunks,
                },
              }),
            }
          );
          const j = await r.json().catch(() => ({}));
          return { res: r, data: j, errCode: String(j?.error?.code || "") };
        };

        const directPostApproved = process.env.TIKTOK_DIRECT_POST_APPROVED === "true";
        let usedInbox = !directPostApproved;
        let usedPrivacy = privacyLevel;
        let attempt = usedInbox
          ? await initInboxUpload()
          : await initDirectUpload(privacyLevel);

        if (
          !usedInbox &&
          attempt.errCode === "unaudited_client_can_only_post_to_private_accounts"
        ) {
          usedInbox = true;
          attempt = await initInboxUpload();
        }

        const uploadUrl = String(attempt.data?.data?.upload_url || "").trim();
        const publishId = String(attempt.data?.data?.publish_id || "").trim();
        const initOk =
          attempt.res.ok &&
          (!attempt.errCode || attempt.errCode === "ok") &&
          Boolean(uploadUrl);

        if (initOk) {
          const putRes = await fetch(uploadUrl, {
            method: "PUT",
            headers: {
              "Content-Type": "video/mp4",
              "Content-Length": String(videoSize),
              "Content-Range": `bytes 0-${videoSize - 1}/${videoSize}`,
            },
            body: videoBuf,
          }).catch(() => null);

          if (putRes && (putRes.ok || putRes.status === 201 || putRes.status === 206)) {
            deliveryMode = usedInbox ? "published_tiktok_inbox" : "published_tiktok_direct";
            externalPostId = publishId || null;
            apiDetail =
              usedInbox
                ? "Video sent to your TikTok Inbox (Drafts)! Open TikTok -> Inbox -> System Notifications to tap Post."
                : "Video uploaded & auto-posted directly to your public TikTok profile!";
          } else {
            apiDetail = `TikTok binary PUT failed (HTTP ${putRes?.status || 0}).`;
          }
        } else if (attempt.errCode.includes("spam_risk")) {
          apiDetail =
            attempt.errCode === "spam_risk_too_many_pending_share"
              ? "TikTok paused uploads because 5+ un-posted drafts are sitting in your TikTok app Inbox. Delete those old drafts in the TikTok app to resume."
              : `TikTok temporary 24h anti-spam rate-limit (${attempt.errCode}) — resets automatically after 24h cooldown.`;
        } else {
          apiDetail = attempt.errCode === "access_token_invalid" ? "TikTok session expired — open Settings and click Connect/Reconnect TikTok once to refresh your Direct Post token." : `TikTok Direct Post error (${attempt.errCode || "init_failed"}): ${
            attempt.data?.error?.message ||
            "Reconnect TikTok in Settings to authorize Direct Post (video.publish)."
          }`;
        }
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
        tenant.meta_page_access_token,
        supabase,
        tenantId
      );

      if (resolvedVideoUrl) {
        const fbVidParams = new URLSearchParams();
        fbVidParams.set("file_url", String(resolvedVideoUrl));
        fbVidParams.set("description", compliantCaption);
        fbVidParams.set("published", "true");
        fbVidParams.set("access_token", pageToken);

        const fbVidRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${tenant.meta_page_id}/videos`,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: fbVidParams.toString(),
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
        let fbPhotoOk = false;
        let fbPhotoId = "";
        let fbErrMsg = "";

        // Pre-fetch dynamic card images (or fallback) as binary so Facebook never fails scraping dynamic query URLs
        const isDynamicCard = /\/api\/social\/render-card/i.test(resolvedImageUrl);
        if (isDynamicCard) {
          const imgFetch = await fetch(resolvedImageUrl, { cache: "no-store" }).catch(() => null);
          if (imgFetch && imgFetch.ok) {
            const imgBytes = await imgFetch.arrayBuffer();
            const fd = new FormData();
            fd.append(
              "source",
              new Blob([imgBytes], {
                type: imgFetch.headers.get("content-type") || "image/png",
              }),
              "social-card.png"
            );
            fd.append("caption", compliantCaption);
            fd.append("published", "true");
            fd.append("access_token", pageToken);

            const binRes = await fetch(
              `https://graph.facebook.com/${GRAPH_VERSION}/${tenant.meta_page_id}/photos`,
              { method: "POST", body: fd }
            );
            const binJson = await binRes.json().catch(() => ({}));
            if (binRes.ok && binJson?.id) {
              fbPhotoOk = true;
              fbPhotoId = String(binJson.post_id || binJson.id);
            } else {
              fbErrMsg = binJson?.error?.message || `HTTP ${binRes.status}`;
            }
          }
        }

        if (!fbPhotoOk) {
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
            fbPhotoOk = true;
            fbPhotoId = String(fbPhotoJson.post_id || fbPhotoJson.id);
          } else {
            fbErrMsg = fbPhotoJson?.error?.message || fbErrMsg || `HTTP ${fbPhotoRes.status}`;
          }
        }

        if (fbPhotoOk) {
          deliveryMode = "published_direct";
          externalPostId = fbPhotoId;
          apiDetail = "Photo published directly to your Facebook Page!";
        } else {
          apiDetail = `Facebook photo error: ${fbErrMsg}`;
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