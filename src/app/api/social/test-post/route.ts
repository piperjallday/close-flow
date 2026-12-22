import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface ChannelPostResult {
  channel: "facebook" | "instagram" | "linkedin" | "webhook";
  label: string;
  ok: boolean;
  postId?: string;
  permalink?: string;
  detail: string;
}

// GET: Reports which server-side OAuth credentials are configured so Settings buttons never fail silently or hit a raw error screen
export async function GET() {
  return NextResponse.json({
    oauthConfigured: {
      meta: Boolean(
        process.env.META_APP_ID ||
          process.env.NEXT_PUBLIC_META_APP_ID ||
          process.env.FACEBOOK_CLIENT_ID
      ),
      google: Boolean(
        process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ),
      tiktok: Boolean(
        (process.env.TIKTOK_CLIENT_KEY || process.env.TIKTOK_CLIENT_ID) &&
          process.env.TIKTOK_CLIENT_SECRET
      ),
      linkedin: Boolean(
        process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET
      ),
      x: Boolean(process.env.X_CLIENT_ID || process.env.TWITTER_CLIENT_ID),
    },
  });
}

// POST: Publishes a real verification test post to selected channels (Facebook Page, Instagram Business, LinkedIn, and/or Social Webhook)
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const requestedChannels: string[] = Array.isArray(body.channels)
      ? body.channels
      : ["facebook", "instagram"];
    const customCaption = String(body.caption || "").trim();
    const customImageUrl = String(body.imageUrl || "").trim();

    // Resolve tenant workspace
    let tenantId = String(body.tenantId || "").trim();
    if (!tenantId) {
      const { data: profile } = await supabase
        .from("users")
        .select("tenant_id")
        .eq("id", user.id)
        .maybeSingle();
      tenantId = profile?.tenant_id || "";
    }

    if (!tenantId && user.email) {
      const { data: byEmail } = await supabase
        .from("users")
        .select("tenant_id")
        .eq("email", user.email)
        .maybeSingle();
      tenantId = byEmail?.tenant_id || "";
    }

    if (!tenantId) {
      return NextResponse.json(
        { error: "Could not resolve workspace tenant." },
        { status: 400 }
      );
    }

    const { data: tenant } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .maybeSingle();

    if (!tenant) {
      return NextResponse.json(
        { error: "Workspace record not found." },
        { status: 404 }
      );
    }

    // Grab latest listing photo if available so Instagram (which requires an image) has a real property/brand photo
    const { data: sampleListing } = await supabase
      .from("listings")
      .select("id, address, price, slug, image_url")
      .eq("tenant_id", tenantId)
      .not("image_url", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const origin = req.nextUrl.origin || "https://operreach.com";
    const agentName = String(
      tenant.agent_name || user.email?.split("@")[0] || "Your Local Realtor"
    ).trim();
    const brokerageName = String(
      tenant.brokerage || tenant.name || "Real Estate"
    ).trim();
    const callbackPhone = String(
      tenant.mainline_phone_number ||
        tenant.business_phone ||
        tenant.twilio_phone_number ||
        ""
    ).trim();

    // Pick a public, Meta-fetchable HTTPS image URL (required by Instagram Graph API)
    const fallbackStockHome =
      "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1200&q=85";
    const candidates = [
      customImageUrl,
      sampleListing?.image_url || "",
      tenant.agent_headshot_url || "",
    ].filter((u) => /^https:\/\//i.test(String(u || "").trim()));
    const imageUrlToPost = candidates[0] || fallbackStockHome;

    const defaultCaption = sampleListing?.address
      ? `🏡 Featured Market Update from ${agentName} at ${brokerageName}!\n\nTake a look at ${sampleListing.address}${
          sampleListing.price
            ? ` — offered at $${Number(sampleListing.price).toLocaleString()}`
            : ""
        }.\n\n📲 Thinking about buying or selling? Call or text ${
          callbackPhone || "us"
        } anytime, or check your instant home value here: ${origin}/valuation/${tenantId}`
      : `🏡 Market Check-In from ${agentName} at ${brokerageName}!\n\nCurious what your home could sell for in today's market or looking for off-market opportunities?${
          callbackPhone ? ` Call or text ${callbackPhone} anytime,` : ""
        } or check your instant home value estimate at ${origin}/valuation/${tenantId}`;

    const caption = customCaption || defaultCaption;
    const results: ChannelPostResult[] = [];

    const userOrPageToken = String(tenant.meta_access_token || "").trim();
    let pageId = String(tenant.meta_page_id || "").trim();
    let pageAccessToken = userOrPageToken;
    let igBusinessId = String(tenant.meta_instagram_id || "").trim();
    let igUsername = String(tenant.meta_instagram_username || "").trim();

    // Auto-resolve Page Access Token & linked Instagram Business Account directly from Meta Graph API
    if (
      userOrPageToken &&
      (requestedChannels.includes("facebook") ||
        requestedChannels.includes("instagram"))
    ) {
      if (!pageId) {
        const accountsRes = await fetch(
          `https://graph.facebook.com/v20.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(
            userOrPageToken
          )}`,
          { cache: "no-store" }
        ).catch(() => null);
        const accountsJson = accountsRes
          ? await accountsRes.json().catch(() => ({}))
          : {};
        const firstPage = accountsJson?.data?.[0];
        if (firstPage?.id) {
          pageId = String(firstPage.id);
          if (firstPage.access_token) {
            pageAccessToken = String(firstPage.access_token);
          }
          if (firstPage.instagram_business_account?.id) {
            igBusinessId = String(firstPage.instagram_business_account.id);
            igUsername = String(
              firstPage.instagram_business_account.username || igUsername
            );
          }
          await supabase
            .from("tenants")
            .update({
              meta_page_id: pageId,
              ...(firstPage.name ? { meta_page_name: firstPage.name } : {}),
              ...(igBusinessId ? { meta_instagram_id: igBusinessId } : {}),
              ...(igUsername ? { meta_instagram_username: igUsername } : {}),
            })
            .eq("id", tenantId);
        }
      } else {
        const pageInfoRes = await fetch(
          `https://graph.facebook.com/v20.0/${encodeURIComponent(
            pageId
          )}?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(
            userOrPageToken
          )}`,
          { cache: "no-store" }
        ).catch(() => null);
        const pageInfo = pageInfoRes
          ? await pageInfoRes.json().catch(() => ({}))
          : {};
        if (pageInfo?.access_token) {
          pageAccessToken = String(pageInfo.access_token);
        }
        if (!igBusinessId && pageInfo?.instagram_business_account?.id) {
          igBusinessId = String(pageInfo.instagram_business_account.id);
          igUsername = String(
            pageInfo.instagram_business_account.username || igUsername
          );
          await supabase
            .from("tenants")
            .update({
              meta_instagram_id: igBusinessId,
              ...(igUsername ? { meta_instagram_username: igUsername } : {}),
            })
            .eq("id", tenantId);
        }
      }
    }

    // 1. FACEBOOK BUSINESS PAGE TEST POST
    if (requestedChannels.includes("facebook")) {
      if (!userOrPageToken || !pageId) {
        results.push({
          channel: "facebook",
          label: "Facebook Page",
          ok: false,
          detail:
            "Facebook Page is not connected yet. Click 'Connect Facebook' first and pick your Business Page.",
        });
      } else {
        const fbRes = await fetch(
          `https://graph.facebook.com/v20.0/${encodeURIComponent(
            pageId
          )}/photos`,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              url: imageUrlToPost,
              caption,
              access_token: pageAccessToken,
            }),
          }
        ).catch(() => null);

        const fbJson = fbRes ? await fbRes.json().catch(() => ({})) : {};
        if (fbRes?.ok && (fbJson.post_id || fbJson.id)) {
          const postId = String(fbJson.post_id || fbJson.id);
          results.push({
            channel: "facebook",
            label: "Facebook Page",
            ok: true,
            postId,
            permalink: `https://www.facebook.com/${postId}`,
            detail: "Published live photo post to your Facebook Business Page!",
          });
        } else {
          results.push({
            channel: "facebook",
            label: "Facebook Page",
            ok: false,
            detail:
              fbJson?.error?.message ||
              "Meta rejected the Facebook Page post. Reconnect Facebook in Settings to refresh Page permissions.",
          });
        }
      }
    }

    // 2. INSTAGRAM BUSINESS ACCOUNT TEST POST (2-Step Container -> Publish)
    if (requestedChannels.includes("instagram")) {
      if (!userOrPageToken) {
        results.push({
          channel: "instagram",
          label: "Instagram Business",
          ok: false,
          detail:
            "Meta is not connected yet. Click 'Connect Instagram' to sign in via Meta.",
        });
      } else if (!igBusinessId) {
        results.push({
          channel: "instagram",
          label: "Instagram Business",
          ok: false,
          detail:
            "No Instagram Professional/Business account is linked to your selected Facebook Page yet. In Facebook Page Settings -> Linked Accounts -> Instagram, link your IG Business/Creator profile, then click Reconnect Meta.",
        });
      } else {
        // Step A: Create IG media container
        const containerRes = await fetch(
          `https://graph.facebook.com/v20.0/${encodeURIComponent(
            igBusinessId
          )}/media`,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              image_url: imageUrlToPost,
              caption,
              access_token: userOrPageToken,
            }),
          }
        ).catch(() => null);

        const containerJson = containerRes
          ? await containerRes.json().catch(() => ({}))
          : {};

        if (!containerRes?.ok || !containerJson?.id) {
          results.push({
            channel: "instagram",
            label: igUsername ? `Instagram (@${igUsername})` : "Instagram",
            ok: false,
            detail:
              containerJson?.error?.message ||
              "Could not create Instagram media container. Ensure your IG account is switched to a Business or Creator profile.",
          });
        } else {
          // Brief pause if IG container is finishing image processing
          await new Promise((r) => setTimeout(r, 1500));

          // Step B: Publish IG media container
          const publishRes = await fetch(
            `https://graph.facebook.com/v20.0/${encodeURIComponent(
              igBusinessId
            )}/media_publish`,
            {
              method: "POST",
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              body: new URLSearchParams({
                creation_id: String(containerJson.id),
                access_token: userOrPageToken,
              }),
            }
          ).catch(() => null);

          const publishJson = publishRes
            ? await publishRes.json().catch(() => ({}))
            : {};

          if (publishRes?.ok && publishJson?.id) {
            const mediaId = String(publishJson.id);
            let permalink = igUsername
              ? `https://www.instagram.com/${igUsername}/`
              : "https://www.instagram.com/";

            const permRes = await fetch(
              `https://graph.facebook.com/v20.0/${encodeURIComponent(
                mediaId
              )}?fields=permalink&access_token=${encodeURIComponent(
                userOrPageToken
              )}`,
              { cache: "no-store" }
            ).catch(() => null);
            const permJson = permRes
              ? await permRes.json().catch(() => ({}))
              : {};
            if (permJson?.permalink) {
              permalink = String(permJson.permalink);
            }

            results.push({
              channel: "instagram",
              label: igUsername ? `Instagram (@${igUsername})` : "Instagram",
              ok: true,
              postId: mediaId,
              permalink,
              detail: `Published live to Instagram${
                igUsername ? ` (@${igUsername})` : ""
              }!`,
            });
          } else {
            results.push({
              channel: "instagram",
              label: igUsername ? `Instagram (@${igUsername})` : "Instagram",
              ok: false,
              detail:
                publishJson?.error?.message ||
                "Instagram container created, but media_publish failed. Check instagram_content_publish permission on your Meta connection.",
            });
          }
        }
      }
    }

    // 3. LINKEDIN TEST POST (When LinkedIn Access Token is saved)
    if (requestedChannels.includes("linkedin")) {
      const liToken = String(tenant.linkedin_access_token || "").trim();
      if (!liToken) {
        results.push({
          channel: "linkedin",
          label: "LinkedIn",
          ok: false,
          detail:
            "No LinkedIn Access Token saved yet. Click 'Connect LinkedIn' to paste a token or use your Make/Zapier Webhook.",
        });
      } else {
        const meRes = await fetch("https://api.linkedin.com/v2/userinfo", {
          headers: { Authorization: `Bearer ${liToken}` },
        }).catch(() => null);
        const meJson = meRes ? await meRes.json().catch(() => ({})) : {};
        const sub = meJson?.sub;

        if (!sub) {
          results.push({
            channel: "linkedin",
            label: "LinkedIn",
            ok: false,
            detail:
              "LinkedIn token is expired or missing 'openid profile w_member_social' scopes.",
          });
        } else {
          const ugcRes = await fetch("https://api.linkedin.com/v2/ugcPosts", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${liToken}`,
              "Content-Type": "application/json",
              "X-Restli-Protocol-Version": "2.0.0",
            },
            body: JSON.stringify({
              author: `urn:li:person:${sub}`,
              lifecycleState: "PUBLISHED",
              specificContent: {
                "com.linkedin.ugc.ShareContent": {
                  shareCommentary: { text: caption },
                  shareMediaCategory: "NONE",
                },
              },
              visibility: {
                "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
              },
            }),
          }).catch(() => null);

          if (ugcRes?.ok) {
            results.push({
              channel: "linkedin",
              label: "LinkedIn",
              ok: true,
              permalink: tenant.social_linkedin_url || "https://www.linkedin.com/feed/",
              detail: "Published live post to your LinkedIn feed!",
            });
          } else {
            const errTxt = ugcRes ? await ugcRes.text().catch(() => "") : "";
            results.push({
              channel: "linkedin",
              label: "LinkedIn",
              ok: false,
              detail: `LinkedIn API error: ${errTxt.slice(0, 140) || "Check w_member_social permission."}`,
            });
          }
        }
      }
    }

    // 4. UNIVERSAL WEBHOOK TEST POST (X / Twitter, Google Business, LinkedIn, Zapier / Make)
    if (requestedChannels.includes("webhook")) {
      const hookUrl = String(tenant.social_webhook_url || "").trim();
      if (!hookUrl) {
        results.push({
          channel: "webhook",
          label: "Social Webhook (X / Google Business / Make)",
          ok: false,
          detail:
            "No Universal Social Webhook URL saved yet. Paste a Make.com or Zapier webhook URL to syndicate posts to X & Google Business.",
        });
      } else {
        const hookRes = await fetch(hookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: "operreach.social.test_post",
            agentName,
            brokerage: brokerageName,
            caption,
            imageUrl: imageUrlToPost,
            googleBusinessLocation:
              tenant.mainline_config?.social_auto_post
                ?.google_business_location || brokerageName,
            timestamp: new Date().toISOString(),
          }),
        }).catch(() => null);

        results.push({
          channel: "webhook",
          label: "Social Webhook (X / Google Business / Make)",
          ok: Boolean(hookRes?.ok),
          detail: hookRes?.ok
            ? "Delivered test post payload (caption + image) to your Make/Zapier webhook!"
            : "Could not reach your webhook URL — verify the URL is active in Make/Zapier.",
        });
      }
    }

    return NextResponse.json({
      success: results.some((r) => r.ok),
      discoveredInstagramUsername: igUsername || null,
      imageUrlUsed: imageUrlToPost,
      captionUsed: caption,
      results,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Test post failed." },
      { status: 500 }
    );
  }
}