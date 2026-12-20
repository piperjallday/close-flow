import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      tenantId,
      listingId,
      repostCount = 3,
      campaignMode = "organic_and_matched_buyers", // "organic_and_matched_buyers" | "buyer_blast_only" | "fb_ig_ad_kit"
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

    const adKit = {
      headline: `${listing.status || "Just Listed"}: ${listing.address} (${priceStr})`,
      primaryText: `🔑 ${listing.status || listing.tag || "New Listing"} Alert! ${listing.address} — ${priceStr}${
        specs ? ` (${specs})` : ""
      }. ${
        listing.description ||
        "Tap below to unlock all property photos, floorplan details, and private tour times in under 60 seconds."
      }`,
      callToAction: "Learn More",
      destinationUrl: captureUrl,
      sellerNeighborHook: `🏡 Live near ${listing.address}? We just launched a new listing in your neighborhood at ${priceStr}. Check what this means for your home's current value here: ${valuationUrl}`,
      suggestedRadius: "15-mile Special Ad Category (Housing) radius around property",
      repostScheduleCount: Number(repostCount) || 3,
    };

    if (campaignMode === "fb_ig_ad_kit") {
      return NextResponse.json({ success: true, adKit, captureUrl, valuationUrl });
    }

    const socialConfig = tenant?.mainline_config?.social_auto_post || {};
    const masterAutoPostEnabled =
      socialConfig.auto_post_new_listings !== false &&
      tenant?.automation_enabled !== false;

    if (!masterAutoPostEnabled && campaignMode !== "buyer_blast_only") {
      return NextResponse.json({
        success: true,
        skippedReason:
          "Auto-Post New Listings is currently toggled OFF in Settings.",
        adKit,
      });
    }

    let socialPublished = 0;
    const origin = new URL(request.url).origin;

    // 1. Auto-generate & publish social posts across channels toggled ON in Settings
    if (campaignMode === "organic_and_matched_buyers") {
      const enabledPlatforms = (
        ["facebook", "instagram", "linkedin", "tiktok", "x", "google_business"] as const
      ).filter((p) => socialConfig[p] !== false && (p !== "x" && p !== "google_business" || socialConfig[p] === true));

      if (enabledPlatforms.length > 0) {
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
          const posts = genData.posts || {};

          for (const platform of enabledPlatforms) {
            const caption =
              posts[platform] ||
              posts.facebook ||
              adKit.primaryText;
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
        }
      }
    }

    // 2. Auto-text active matched buyers in CRM (excludes Buyer's Agents & AI-paused leads)
    let buyersNotified = 0;
    const fromPhone =
      formatE164(
        tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER
      ) || "";

    if (activeTenantId && fromPhone) {
      const { data: candidateLeads } = await supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", activeTenantId)
        .neq("status", "Closed Deals")
        .neq("status", "Co-Broke / Agent")
        .limit(100);

      const zipMatch = String(listing.address || "").match(/\b(\d{5})\b/)?.[1];
      const listingPrice = Number(listing.price || 0);

      for (const lead of candidateLeads || []) {
        const roleLower = String(lead.lead_role || lead.tag || "").toLowerCase();
        if (
          lead.sms_opted_out ||
          !lead.phone ||
          lead.outreach_track === "paused" ||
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

        const alertMsg = `Hi ${firstName}! A ${
          listing.status === "Sold" ? "neighborhood sale" : "new property"
        } just posted at ${listing.address} (${priceStr}${
          specs ? ` • ${specs}` : ""
        }) with ${brokerageName}. Unlock all photos & private tour times here: ${captureUrl} (Reply STOP to opt out)`;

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
              triggers_count: Number(propWf.triggers_count || 0) + buyersNotified,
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