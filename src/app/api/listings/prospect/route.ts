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
    const captureUrl = `${SITE_URL}/p/${listing.id}`;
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

    // Build Facebook & Instagram Self-Serve / Paid Ad Kit
    const adKit = {
      headline: `Just Listed: ${listing.address} (${priceStr})`,
      primaryText: `🔑 ${listing.tag || "New Listing"} Alert! ${listing.address} — ${priceStr}${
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

    // Respect workspace Master Automation switch
    if (tenant?.automation_enabled === false && campaignMode !== "buyer_blast_only") {
      return NextResponse.json({
        success: true,
        skippedReason: "Workspace Master Automation is currently toggled OFF.",
        adKit,
      });
    }

    let socialPublished = 0;
    const origin = new URL(request.url).origin;

    // 1. Auto-generate & publish social posts across connected channels
    if (campaignMode === "organic_and_matched_buyers") {
      const genRes = await fetch(`${origin}/api/social/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: listing.address,
          price: listing.price,
          beds: listing.beds,
          baths: listing.baths,
          sqft: listing.sqft,
          tag: listing.tag,
          description: listing.description,
          captureUrl,
        }),
      }).catch(() => null);

      if (genRes?.ok) {
        const genData = await genRes.json();
        const posts = genData.posts || {};
        const platforms = ["facebook", "instagram", "linkedin", "tiktok"];

        for (const platform of platforms) {
          if (posts[platform]) {
            const pubRes = await fetch(`${origin}/api/social/publish`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                tenantId: activeTenantId,
                listingId: listing.id,
                platform,
                caption: posts[platform],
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

    // 2. Auto-text active matched buyers in CRM & increment "Property Alert" workflow counter
    let buyersNotified = 0;
    const fromPhone =
      formatE164(tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER) || "";

    if (activeTenantId && fromPhone) {
      const { data: candidateLeads } = await supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", activeTenantId)
        .neq("status", "Closed Deals")
        .limit(100);

      const zipMatch = String(listing.address || "").match(/\b(\d{5})\b/)?.[1];
      const listingPrice = Number(listing.price || 0);

      for (const lead of candidateLeads || []) {
        if (lead.sms_opted_out || !lead.phone || lead.qualification_data?.ai_paused) {
          continue;
        }
        const role = String(
          lead.qualification_data?.asset_type ||
            lead.qualification_data?.lead_type ||
            lead.tag ||
            "Buyer"
        ).toLowerCase();
        if (role.includes("seller") && !role.includes("buyer")) continue;

        const leadBudget = Number(lead.estimated_value || 0);
        const budgetFits =
          !leadBudget ||
          !listingPrice ||
          (listingPrice <= leadBudget * 1.15 && listingPrice >= leadBudget * 0.6);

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

      // Increment Property Alert workflow counter so workflow cards reflect real activity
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