import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

async function refreshYouTubeAccessToken(ytOauth: any): Promise<string | null> {
  if (!ytOauth) return null;
  if (
    ytOauth.access_token &&
    Number(ytOauth.expires_at || 0) > Date.now() + 60_000
  ) {
    return ytOauth.access_token;
  }

  const clientId =
    process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  const clientSecret =
    process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !ytOauth.refresh_token) {
    return ytOauth.access_token || null;
  }

  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: ytOauth.refresh_token,
        grant_type: "refresh_token",
      }),
    });
    const json = await res.json();
    return res.ok && json.access_token ? json.access_token : null;
  } catch {
    return null;
  }
}

async function publishYouTubeShort(params: {
  accessToken: string;
  videoUrl: string;
  title: string;
  description: string;
}): Promise<boolean> {
  try {
    const vidRes = await fetch(params.videoUrl);
    if (!vidRes.ok) return false;
    const videoBuffer = Buffer.from(await vidRes.arrayBuffer());
    const contentType = vidRes.headers.get("content-type") || "video/mp4";

    const shortTitle = `${params.title.slice(0, 88)} #Shorts`;
    const shortDesc = `${params.description}\n\n#Shorts #RealEstate #HomesForSale`;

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
            description: shortDesc,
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
    if (!initRes.ok || !uploadUrl) return false;

    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Length": String(videoBuffer.byteLength),
        "Content-Type": contentType,
      },
      body: videoBuffer,
    });

    return putRes.ok;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      tenantId,
      listingId,
      repostCount = 3,
      campaignMode = "organic_and_matched_buyers", // "organic_and_matched_buyers" | "organic_only" | "buyer_blast_only" | "fb_ig_ad_kit"
    } = body;

    if (!listingId) {
      return NextResponse.json({ error: "Missing listingId" }, { status: 400 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: listing } = await supabase
      .from("listings")
      .select("*")
      .eq("id", listingId)
      .maybeSingle();

    if (!listing) {
      return NextResponse.json({ error: "Listing not found" }, { status: 404 });
    }

    const activeTenantId = tenantId || listing.tenant_id;
    const { data: tenant } = activeTenantId
      ? await supabase
          .from("tenants")
          .select("*")
          .eq("id", activeTenantId)
          .maybeSingle()
      : { data: null };

    const brokerageName =
      tenant?.brokerage || tenant?.name || "Our Real Estate Team";
    const listingPathKey = listing.slug || listing.id;
    const captureUrl = `${SITE_URL}/p/${listingPathKey}`;
    const valuationUrl = `${SITE_URL}/valuation/${activeTenantId}`;
    const priceStr = listing.price
      ? `$${Number(listing.price).toLocaleString()}`
      : "Just Listed";
    const specs = [
      listing.beds ? `${listing.beds} Beds` : "",
      listing.baths ? `${listing.baths} Baths` : "",
      listing.sqft ? `${Number(listing.sqft).toLocaleString()} SqFt` : "",
    ]
      .filter(Boolean)
      .join(" • ");

    const courtesySuffix =
      listing.is_borrowed && String(listing.courtesy_of || "").trim()
        ? `\n\nListing courtesy of ${String(listing.courtesy_of).trim()}.`
        : "";

    const adKit = {
      headline: `${listing.status || "Just Listed"}: ${listing.address} (${priceStr})`,
      primaryText: `${listing.status || listing.tag || "New Listing"} Alert! ${
        listing.address
      } — ${priceStr}${specs ? ` (${specs})` : ""}. ${
        listing.description ||
        "Tap below to unlock all property photos, floorplan details, and private tour times in under 60 seconds."
      }${courtesySuffix}`,
      callToAction: "Learn More",
      destinationUrl: captureUrl,
      sellerNeighborHook: `Live near ${listing.address}? We just launched a new listing in your neighborhood at ${priceStr}. Check what this means for your home's current value here: ${valuationUrl}`,
      suggestedRadius:
        "15-mile Special Ad Category (Housing) radius around property",
      repostScheduleCount: Number(repostCount) || 3,
    };

    if (campaignMode === "fb_ig_ad_kit") {
      return NextResponse.json({
        success: true,
        adKit,
        captureUrl,
        valuationUrl,
      });
    }

    const socialConfig = tenant?.mainline_config?.social_auto_post || {};
    const buyerBlastAllowed =
      socialConfig.buyer_blast_enabled !== false &&
      body.buyerBlastEnabled !== false;

    if (campaignMode === "buyer_blast_only" && !buyerBlastAllowed) {
      return NextResponse.json(
        {
          error:
            "Text Matched Buyers is turned OFF. Turn 'Text Buyers: ON' in Listings before texting buyers.",
          skippedReason:
            "Blocked: 'Text Buyers' is turned OFF in Listings. Turn it ON first to text matched buyers.",
        },
        { status: 400 }
      );
    }

    const shouldRunSocial =
      campaignMode === "organic_and_matched_buyers" ||
      campaignMode === "organic_only";
    const shouldRunBuyerBlast =
      buyerBlastAllowed &&
      (campaignMode === "organic_and_matched_buyers" ||
        campaignMode === "buyer_blast_only");
    const masterAutoPostEnabled =
      socialConfig.auto_post_new_listings !== false &&
      tenant?.automation_enabled !== false;

    if (shouldRunSocial && !shouldRunBuyerBlast && !masterAutoPostEnabled) {
      return NextResponse.json({
        success: true,
        skippedReason:
          "Auto-Post New Listings is currently toggled OFF in Settings.",
        adKit,
      });
    }

    let socialPublished = 0;
    const origin = new URL(request.url).origin;

    // 1. Auto-generate & publish social posts (including YouTube Shorts)
    if (shouldRunSocial && masterAutoPostEnabled) {
      const enabledPlatforms = (
        [
          "facebook",
          "instagram",
          "linkedin",
          "tiktok",
          "x",
          "google_business",
        ] as const
      ).filter(
        (p) =>
          socialConfig[p] !== false &&
          ((p !== "x" && p !== "google_business") || socialConfig[p] === true)
      );

      let generatedPosts: Record<string, string> = {};
      if (enabledPlatforms.length > 0 || socialConfig.youtube_shorts) {
        const genRes = await fetch(`${origin}/api/social/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            address: listing.address,
            price: listing.price,
            beds: listing.beds,
            baths: listing.baths,
            sqft: listing.sqft,
            tag: listing.status || listing.tag,
            description: listing.description,
            captureUrl,
          }),
        }).catch(() => null);

        if (genRes?.ok) {
          const genData = await genRes.json();
          generatedPosts = genData.posts || {};
        }
      }

      for (const platform of enabledPlatforms) {
        const baseCaption =
          generatedPosts[platform] ||
          generatedPosts.facebook ||
          adKit.primaryText;
        const caption =
          courtesySuffix && !baseCaption.toLowerCase().includes("courtesy of")
            ? `${baseCaption}${courtesySuffix}`
            : baseCaption;

        const pubRes = await fetch(`${origin}/api/social/publish`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId: activeTenantId,
            listingId: listing.id,
            platform,
            caption,
            captureUrl,
            mediaUrl: listing.image_url || null,
            repostCount: Number(repostCount) || 3,
          }),
        }).catch(() => null);
        if (pubRes?.ok) socialPublished++;
      }

      const ytOauth = tenant?.mainline_config?.youtube_oauth;
      const listingVideoUrl =
        listing.video_walkthrough_url ||
        listing.video_url ||
        listing.short_video_url ||
        listing.reel_url ||
        null;

      if (socialConfig.youtube_shorts && ytOauth?.connected) {
        const ytToken = await refreshYouTubeAccessToken(ytOauth);
        if (ytToken && listingVideoUrl) {
          const ytOk = await publishYouTubeShort({
            accessToken: ytToken,
            videoUrl: listingVideoUrl,
            title: `${priceStr} • ${listing.address}`,
            description: `${adKit.primaryText}\n\nPhotos & Tour Info: ${captureUrl}`,
          });
          if (ytOk) socialPublished++;
        } else if (ytToken && !listingVideoUrl) {
          const ytPubRes = await fetch(`${origin}/api/social/publish`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              tenantId: activeTenantId,
              listingId: listing.id,
              platform: "youtube_shorts",
              caption: `${adKit.primaryText}\n\nPhotos & Tour Info: ${captureUrl}`,
              captureUrl,
              mediaUrl: listing.image_url || null,
              imageUrls: listing.image_urls || [],
              youtubeAccessToken: ytToken,
            }),
          }).catch(() => null);
          if (ytPubRes?.ok) socialPublished++;
        }
      }

      // System alert email to the agent/admin whenever auto-posts publish
      if (false && socialPublished > 0) /* Handled via in-app Social Studio feed */ {
        const alertTo =
          tenant?.alert_email ||
          tenant?.owner_email ||
          process.env.ALERT_EMAIL ||
          "";
        if (alertTo) {
          try {
            await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                from:
                  process.env.RESEND_FROM_EMAIL ||
                  "OperReach Alerts <alerts@operreach.com>",
                to: [alertTo],
                subject: `Auto-Posted to Social: ${listing.address}`,
                html: `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#111827;">
                  <p>OperReach automatically published <strong>${listing.address}</strong> (${priceStr}) to <strong>${socialPublished}</strong> social channel(s) (${Number(repostCount) || 3}x schedule).</p>
                  <p>Property page: <a href="${captureUrl}">${captureUrl}</a></p>
                  <p style="font-size:12px;color:#6b7280;">To pause or adjust auto-posting, open Settings &rarr; Social Media or Social Media Studio in OperReach.</p>
                </div>`,
              }),
            });
          } catch {}
        }
      }
    }

    // 2. Auto-text active matched buyers (excludes paused leads & agents)
    let buyersNotified = 0;
    const fromPhone =
      formatE164(
        tenant?.twilio_phone_number ||
          process.env.TWILIO_FROM_PHONE ||
          process.env.TWILIO_PHONE_NUMBER
      ) || "";

    if (shouldRunBuyerBlast && activeTenantId && fromPhone) {
      const { data: candidateLeads } = await supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", activeTenantId)
        .neq("status", "Closed Deals")
        .neq("status", "Co-Broke / Agent").neq("status", "Archived / DNC")
        .limit(100);

      const zipMatch = String(listing.address || "").match(/\b(\d{5})\b/)?.[1];
      const listingPrice = Number(listing.price || 0);

      for (const lead of candidateLeads || []) {
        const roleLower = String(
          lead.lead_role || lead.tag || ""
        ).toLowerCase();
        if (
          lead.sms_opted_out || lead.opted_out || lead.qualification_data?.dnc ||
          !lead.phone ||
          lead.qualification_data?.ai_paused ||
          lead.qualification_data?.is_cobroke_agent ||
          roleLower.includes("agent")
        ) {
          continue;
        }
        if (roleLower.includes("seller") && !roleLower.includes("buyer")) {
          continue;
        }

        const leadBudget = Number(lead.estimated_value || 0);
        const budgetFits =
          !leadBudget ||
          !listingPrice ||
          (listingPrice <= leadBudget * 1.15 &&
            listingPrice >= leadBudget * 0.6);

        const savedZip = lead.qualification_data?.saved_search?.zipCode;
        const zipFits = !savedZip || !zipMatch || savedZip === zipMatch;

        if (!budgetFits || !zipFits) continue;

        const rawName = String(lead.full_name || "").trim();
        const firstName =
          !rawName || /^(sms lead|inbound caller)/i.test(rawName)
            ? "there"
            : rawName.split(" ")[0];

        const courtesySms =
          listing.is_borrowed && listing.courtesy_of
            ? ` (Courtesy of ${listing.courtesy_of})`
            : "";

        const alertMsg = `Hi ${firstName}! A ${
          listing.status === "Sold" ? "neighborhood sale" : "new property"
        } just posted at ${listing.address} (${priceStr}${
          specs ? ` • ${specs}` : ""
        }) with ${brokerageName}${courtesySms}. Unlock all photos & private tour times here: ${captureUrl} (Reply STOP to opt out)`;

        const sent = await sendTwilioSms({
          to: lead.phone,
          from: fromPhone,
          body: alertMsg,
        });

        if (sent) {
          buyersNotified++;
          await Promise.all([
            supabase.from("lead_messages").insert([
              {
                lead_id: lead.id,
                direction: "OUTBOUND",
                body: `[Listing Match Alert] ${alertMsg}`,
              },
            ]),
            supabase
              .from("leads")
              .update({ last_contacted_at: new Date().toISOString() })
              .eq("id", lead.id),
          ]);
        }
      }

      if (buyersNotified > 0) {
        const { data: propWf } = await supabase
          .from("workflows")
          .select("id, triggers_count")
          .eq("tenant_id", activeTenantId)
          .ilike("title", "%Property Alert%")
          .limit(1)
          .maybeSingle();

        if (propWf?.id) {
          await supabase
            .from("workflows")
            .update({
              triggers_count:
                Number(propWf.triggers_count || 0) + buyersNotified,
            })
            .eq("id", propWf.id);
        }
      }
    }

    return NextResponse.json({
      success: true,
      socialPublished,
      buyersNotified,
      adKit,
      captureUrl,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Listing prospecting failed" },
      { status: 500 }
    );
  }
}