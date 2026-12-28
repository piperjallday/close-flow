import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sanitizeSocialCaption } from "@/lib/socialFormatting";

export const dynamic = "force-dynamic";

export type ContentAngle =
  | "payment_breakdown"
  | "hidden_gem"
  | "investor_numbers"
  | "seller_equity";

export async function POST(request: Request) {
  try {
    const {
      tenantId,
      address,
      price,
      beds,
      baths,
      sqft,
      tag,
      description,
      captureUrl,
      angle = "payment_breakdown",
      brokerageName: passedBrokerage,
    } = await request.json();

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    let tenant: any = null;
    if (tenantId) {
      const { data } = await supabase
        .from("tenants")
        .select(
          "name, brokerage, agent_name, brokerage_logo_url, theme_mode, brand_color, tiktok_access_token, meta_access_token, linkedin_access_token, social_webhook_url"
        )
        .eq("id", tenantId)
        .maybeSingle();
      tenant = data;
    }

    const rawAgentName = tenant?.agent_name?.trim() || "";
    const rawBrokerageName =
      tenant?.brokerage?.trim() ||
      tenant?.name?.trim() ||
      passedBrokerage?.trim() ||
      "";
    const agentName = /^your\s+local\s+specialist$/i.test(rawAgentName) ? "" : rawAgentName;
    const brokerageName = /^operreach\s+real\s+estate$/i.test(rawBrokerageName) ? "" : rawBrokerageName;
    const complianceLine = [agentName, brokerageName].filter(Boolean).join(" \u2022 ");

    const numericPrice = Number(price || 0);
    const numericSqft = Number(sqft || 0);
    const formattedPrice =
      numericPrice > 0
        ? `$${numericPrice.toLocaleString()}`
        : "Custom Market Report";
    const pricePerSqft =
      numericPrice > 0 && numericSqft > 0
        ? `$${Math.round(numericPrice / numericSqft)}/SqFt`
        : null;

    // Illustrative 20% down, 30-yr @ 6.5% principal & interest estimate for payment-hook content
    const estLoan = numericPrice * 0.8;
    const monthlyRate = 0.065 / 12;
    const estMonthlyPI =
      numericPrice > 0
        ? Math.round(
            (estLoan * (monthlyRate * Math.pow(1 + monthlyRate, 360))) /
              (Math.pow(1 + monthlyRate, 360) - 1)
          )
        : 0;

    const specsLine = [
      beds ? `${beds} BD` : null,
      baths ? `${baths} BA` : null,
      numericSqft ? `${numericSqft.toLocaleString()} SqFt` : null,
      pricePerSqft,
    ]
      .filter(Boolean)
      .join(" • ");

    const angleContext: Record<ContentAngle, string> = {
      payment_breakdown:
        estMonthlyPI > 0
          ? `Lead with real buyer math: est. ~$${estMonthlyPI.toLocaleString()}/mo principal & interest (assuming 20% down at 6.5% APR, taxes/ins excluded) on ${formattedPrice}, and contrast what renters pay nearby.`
          : `Lead with real monthly buying-power numbers and why waiting costs more in lost equity.`,
      hidden_gem: `Lead with a curiosity-driven local walkthrough hook ("Most buyers scroll right past ${address}, and here's what they miss...") focusing on layout, livability, and neighborhood positioning.`,
      investor_numbers: `Lead with investor fundamentals: ${
        pricePerSqft || "strong basis"
      }, rent/appreciation upside, layout flexibility, and long-term hold value.`,
      seller_equity: `Speak directly to local homeowners wondering what properties like ${address} mean for their own home's current equity and net proceeds.`,
    };

    const selectedAnglePrompt =
      angleContext[angle as ContentAngle] || angleContext.payment_breakdown;

    const defaultScenes = [
      {
        headline:
          angle === "payment_breakdown" && estMonthlyPI > 0
            ? `~$${estMonthlyPI.toLocaleString()}/mo (Est. P&I)*`
            : formattedPrice,
        subtext: `Wait until you see ${address}`,
      },
      {
        headline: specsLine || "Standout Layout & Location",
        subtext:
          description?.slice(0, 75) ||
          "Move-in ready layout designed for everyday living & strong resale.",
      },
      {
        headline:
          angle === "investor_numbers" && pricePerSqft
            ? `Basis: ${pricePerSqft}`
            : `Offered at ${formattedPrice}`,
        subtext: "Tap link in bio or scan for full photos & private tour times",
      },
      {
        headline: `Tour With ${agentName}`,
        subtext: `Marketed by ${brokerageName}`,
      },
    ];

    const defaultVoiceover =
      numericPrice > 0
        ? `Here is what ${formattedPrice} actually gets you right now at ${address}. ${
            specsLine ? `You are looking at ${specsLine}. ` : ""
          }${
            angle === "payment_breakdown" && estMonthlyPI > 0
              ? `With twenty percent down, estimated principal and interest comes out around ${estMonthlyPI.toLocaleString()} dollars a month. `
              : ""
          }Reach out to ${agentName} with ${brokerageName} or hit the link to grab the full property breakdown before this one is gone.`
        : `Curious what your property could actually sell for in today's market? ${agentName} with ${brokerageName} put together a custom local valuation and recent sales breakdown—tap the link to see your numbers in sixty seconds.`;

    const fallbackPack = {
      tiktok: `${
        angle === "payment_breakdown" && estMonthlyPI > 0
          ? `What ${formattedPrice} (~$${estMonthlyPI.toLocaleString()}/mo est. P&I w/ 20% down*) gets you at ${address} 👀`
          : `Stop scrolling—inside ${address} (${formattedPrice}) 🔥`
      }\n${specsLine ? `📐 ${specsLine}\n` : ""}${
        description || "Standout layout, prime location & serious upside."
      }\n\n📲 Full price sheet & private tour link in bio:\n${captureUrl}\n\nListed/${complianceLine}\n#realestate #tiktokrealestate #housetour #homebuying #floridarealestate`,
      instagram: `📍 ${address} | ${formattedPrice}\n${
        specsLine ? `✨ ${specsLine}\n\n` : "\n"
      }${
        angle === "payment_breakdown" && estMonthlyPI > 0
          ? `💡 Buyer Math: Est. ~$${estMonthlyPI.toLocaleString()}/mo P&I (20% down @ 6.5% APR est., taxes/ins not incl.).\n\n`
          : ""
      }${
        description ||
        "The layout and natural light on this one hit different in person."
      }\n\nComment "TOUR" or tap the link for full photos & disclosures:\n🔗 ${captureUrl}\n\n${complianceLine}\n#RealEstate #HomeTour #ReelsRealEstate #NewListing #HouseHunting #PropertyTour`,
      facebook: `🏡 ${
        tag?.toUpperCase() || "FEATURED OPPORTUNITY"
      }: ${address}\n💰 ${formattedPrice}${specsLine ? `  |  ${specsLine}` : ""}\n\n${
        angle === "payment_breakdown" && estMonthlyPI > 0
          ? `• Est. Principal & Interest: ~$${estMonthlyPI.toLocaleString()}/mo (20% down @ 6.5% est. — ask us for a custom zero/low-down quote!)\n`
          : ""
      }• ${
        description ||
        "Turnkey condition with flexible living space and strong neighborhood demand."
      }\n\n👉 See all photos, floorplan details & book a private showing:\n${captureUrl}\n\n${complianceLine}`,
      linkedin: `Market Spotlight: ${address} (${formattedPrice})\n${
        specsLine ? `Specs: ${specsLine}\n\n` : "\n"
      }${
        description ||
        "Well-positioned residential asset offering strong fundamentals for owner-occupants and long-term holders alike."
      }\n\nFull property brief & private tour scheduling:\n${captureUrl}\n\n${complianceLine} #RealEstate #PropertyMarket #RealEstateInvesting`,
      youtube: `${address} (${formattedPrice}) — Full 30s Walkthrough! #Shorts\n\n${
        specsLine ? `${specsLine}\n` : ""
      }Full Photos & Private Tour Link: ${captureUrl}\n\n Voiceover Script:\n"${defaultVoiceover}"\n\n${complianceLine}`,
    };

    fallbackPack.tiktok = sanitizeSocialCaption(fallbackPack.tiktok);
    fallbackPack.instagram = sanitizeSocialCaption(fallbackPack.instagram);
    fallbackPack.facebook = sanitizeSocialCaption(fallbackPack.facebook);
    fallbackPack.linkedin = sanitizeSocialCaption(fallbackPack.linkedin);
    fallbackPack.youtube = sanitizeSocialCaption(fallbackPack.youtube);

    const integrations = {
      agentName,
      brokerageName,
      brokerageLogoUrl: tenant?.brokerage_logo_url || "",
      themeMode: tenant?.theme_mode || "dark",
      brandColor: tenant?.brand_color || "#22c55e",
      hasTiktokDirect: Boolean(tenant?.tiktok_access_token),
      hasMetaDirect: Boolean(tenant?.meta_page_id && tenant?.meta_access_token),
      hasLinkedinDirect: Boolean(tenant?.linkedin_access_token),
      hasWebhook: Boolean(tenant?.social_webhook_url),
    };

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({
        posts: fallbackPack,
        videoScenes: defaultScenes,
        voiceoverText: defaultVoiceover,
        integrations,
      });
    }

    const prompt = `You are a top-producing real estate short-form video strategist writing for agent "${agentName}" at brokerage "${brokerageName}".
Avoid generic cliché real estate fluff (" nestled in", "boasts", "dream home awaits"). Write punchy, specific, scroll-stopping copy tailored to this exact angle:
ANGLE: ${selectedAnglePrompt}

PROPERTY DATA:
- Address: ${address}
- Price: ${formattedPrice}
- Specs: ${specsLine || "N/A"}
- Tag: ${tag || "Active"}
- Highlights: ${description || "Strong layout and local upside"}
- Lead Capture URL: ${captureUrl}
- Mandatory Florida FREC Compliance Attribution (MUST appear in every post caption): "${complianceLine}"

Return ONLY valid JSON with these exact keys:
1. "tiktok": Ready-to-publish TikTok caption (max 450 chars, punchy first-line hook, specs, CTA to ${captureUrl}, "${complianceLine}", 5 targeted hashtags). Do NOT put stage directions like "HOOK:" inside the caption itself so it can auto-post directly to TikTok!
2. "instagram": Ready-to-publish Instagram Reels/Feed caption with hook, bullet specs, "Comment TOUR", ${captureUrl}, "${complianceLine}", and 6 hashtags.
3. "facebook": Engaging local community post with real numbers/highlights, ${captureUrl}, and "${complianceLine}".
4. "linkedin": Sharp market-insight post for professionals/investors with ${captureUrl} and "${complianceLine}".
5. "youtube": YouTube Shorts title + description including ${captureUrl} and "${complianceLine}".
6. "voiceoverText": Natural 18-to-25 second spoken voiceover script (55-70 words, conversational human tone, mentions ${address}, key numbers, and "${agentName} with ${brokerageName}").
7. "videoScenes": Array of exactly 4 objects [{ "headline": "max 28 chars", "subtext": "max 65 chars" }] for on-screen 9:16 video text overlays.`;

    const aiRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.75,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!aiRes.ok) {
      return NextResponse.json({
        posts: fallbackPack,
        videoScenes: defaultScenes,
        voiceoverText: defaultVoiceover,
        integrations,
      });
    }

    const aiData = await aiRes.json();
    const parsed = JSON.parse(aiData.choices?.[0]?.message?.content || "{}");

    return NextResponse.json({
      posts: {
        tiktok: sanitizeSocialCaption(parsed.tiktok || fallbackPack.tiktok),
        instagram: sanitizeSocialCaption(parsed.instagram || fallbackPack.instagram),
        facebook: sanitizeSocialCaption(parsed.facebook || fallbackPack.facebook),
        linkedin: sanitizeSocialCaption(parsed.linkedin || fallbackPack.linkedin),
        youtube: sanitizeSocialCaption(parsed.youtube || fallbackPack.youtube),
      },
      videoScenes:
        Array.isArray(parsed.videoScenes) && parsed.videoScenes.length >= 3
          ? parsed.videoScenes.slice(0, 4)
          : defaultScenes,
      voiceoverText: parsed.voiceoverText || defaultVoiceover,
      integrations,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to generate social content" },
      { status: 500 }
    );
  }
}