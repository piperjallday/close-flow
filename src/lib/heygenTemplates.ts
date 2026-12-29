export type VideoTemplateId =
  | "prompt_market_update"
  | "prompt_listing_tour"
  | "prompt_agent_intro"
  | "seller_home_valuation"
  | "seller_downsizing"
  | "neighborhood_spotlight"
  | "listing_just_listed"
  | "listing_for_sale"
  | "listing_pending"
  | "listing_under_contract"
  | "listing_non_mls"
  | "listing_open_house"
  | "listing_price_drop"
  | "listing_just_sold"
  | "what_money_buys"
  | "myth_busting"
  | "buyer_credit_myth"
  | "buyer_after_offer"
  | "seller_staging_tips"
  | "custom_prompt"
  | "signed_client_welcome";

export type VideoLanguage = "en" | "es";
export type VideoAspectRatio = "9:16" | "16:9";

export interface VideoTemplateVariables {
  agentName?: string;
  brokerageName?: string;
  agentPhone?: string;
  area?: string;
  address?: string;
  price?: string;
  monthlyPayment?: string;
  beds?: string;
  baths?: string;
  sqft?: string;
  description?: string;
  openHouseDate?: string;
  mythTopic?: "down_payment" | "credit_score" | "seller_mistakes" | "after_offer";
  ctaKeyword?: string;
  customPrompt?: string;
  approvedScript?: string;
  captureUrl?: string;
  clientFirstName?: string;
  clientRole?: "Buyer" | "Seller";
  photoCount?: number;
}

export interface VideoTemplateMeta {
  id: VideoTemplateId;
  category: "social" | "verified_client";
  group?: string;
  name: string;
  description: string;
  defaultCtaKeyword: string;
}

export const PHASE1_VIDEO_TEMPLATES: VideoTemplateMeta[] = [
  {
    id: "prompt_market_update",
    category: "social",
    group: "Quick Fill-in-the-Blank HeyGen Prompts (Simplest)",
    name: "1. Weekly Market Update (25s — Numbers On Screen)",
    description: "25s vertical market update with your avatar, weekly stats on screen, and one clear takeaway for sellers.",
    defaultCtaKeyword: "MARKET",
  },
  {
    id: "prompt_listing_tour",
    category: "social",
    group: "Quick Fill-in-the-Blank HeyGen Prompts (Simplest)",
    name: "2. 15-Second Photo Listing Tour (Exterior -> Kitchen -> Backyard)",
    description: "15s crisp listing tour using attached photos, one standout feature per room, closing with open house details.",
    defaultCtaKeyword: "TOUR",
  },
  {
    id: "prompt_agent_intro",
    category: "social",
    group: "Quick Fill-in-the-Blank HeyGen Prompts (Simplest)",
    name: "3. Warm Agent Intro — Friendly Bio, No Hype (25s)",
    description: "25s warm introduction sharing who you are, neighborhoods you work, how you help clients, and one personal detail.",
    defaultCtaKeyword: "CALL",
  },
  {
    id: "seller_home_valuation",
    category: "social",
    group: "Quick Fill-in-the-Blank HeyGen Prompts (Simplest)",
    name: "4. Free Neighborhood Home Value Check (20s)",
    description: "Calm, no-pressure 20s homeowner check-in inviting locals to get a real neighborhood value breakdown.",
    defaultCtaKeyword: "VALUE",
  },
  {
    id: "seller_downsizing",
    category: "social",
    group: "Quick Fill-in-the-Blank HeyGen Prompts (Simplest)",
    name: "5. Stress-Free Downsizing / Next-Chapter Plan (25s)",
    description: "Reassuring 25s guide for longtime homeowners thinking about downsizing or moving closer to family.",
    defaultCtaKeyword: "PLAN",
  },
  {
    id: "neighborhood_spotlight",
    category: "social",
    group: "Quick Fill-in-the-Blank HeyGen Prompts (Simplest)",
    name: "6. Local Neighborhood Spotlight (25s)",
    description: "25s local tour highlighting 3 everyday perks of a neighborhood with clean on-screen labels.",
    defaultCtaKeyword: "LOCAL",
  },
  {
    id: "listing_just_listed",
    category: "social",
    group: "Property Listing Videos (Uses Real Listing Photos)",
    name: "Listing: Just Listed",
    description: "Multi-scene property tour with exterior hook, real listing photo B-roll, highlights, and tour CTA.",
    defaultCtaKeyword: "TOUR",
  },
  {
    id: "listing_for_sale",
    category: "social",
    group: "Property Listing Videos (Uses Real Listing Photos)",
    name: "Listing: For Sale",
    description: "Active for-sale property showcase highlighting layout, price, and private showing availability.",
    defaultCtaKeyword: "FORSALE",
  },
  {
    id: "listing_non_mls",
    category: "social",
    group: "Property Listing Videos (Uses Real Listing Photos)",
    name: "Listing: Non-MLS Listing (Off-Market / Exclusive)",
    description: "Private/non-MLS property sneak peek using real photos and inviting direct messages for details.",
    defaultCtaKeyword: "PRIVATE",
  },
  {
    id: "listing_open_house",
    category: "social",
    group: "Property Listing Videos (Uses Real Listing Photos)",
    name: "Listing: Open House Invite",
    description: "Weekend open house invitation with real property photos, room specs, and date/time CTA.",
    defaultCtaKeyword: "OPEN",
  },
  {
    id: "listing_price_drop",
    category: "social",
    group: "Property Listing Videos (Uses Real Listing Photos)",
    name: "Listing: Price Reduced",
    description: "Price-improvement spotlight using real listing photos and updated value specs.",
    defaultCtaKeyword: "DEAL",
  },
  {
    id: "listing_pending",
    category: "social",
    group: "Property Listing Videos (Uses Real Listing Photos)",
    name: "Listing: Pending",
    description: "Pending-sale neighborhood update showing real buyer demand and inviting nearby sellers to connect.",
    defaultCtaKeyword: "VALUE",
  },
  {
    id: "listing_under_contract",
    category: "social",
    group: "Property Listing Videos (Uses Real Listing Photos)",
    name: "Listing: Under Contract",
    description: "Under-contract milestone video highlighting active buyers still looking in the neighborhood.",
    defaultCtaKeyword: "VALUE",
  },
  {
    id: "listing_just_sold",
    category: "social",
    group: "Property Listing Videos (Uses Real Listing Photos)",
    name: "Listing: Just Sold",
    description: "Just-sold social proof video showcasing the closed property to convert nearby homeowners.",
    defaultCtaKeyword: "SOLD",
  },
  {
    id: "what_money_buys",
    category: "social",
    group: "Buyer & Seller Educational Videos",
    name: "Buyer Guide: What Your Money Buys Locally",
    description: "Educational breakdown showing what a target price or monthly comfort zone gets in your market.",
    defaultCtaKeyword: "LIST",
  },
  {
    id: "myth_busting",
    category: "social",
    group: "Buyer & Seller Educational Videos",
    name: "Buyer Tip: Skip the 20% Down Payment Myth",
    description: "Plain-English explanation of 3% to 3.5% down options and seller closing-cost credits.",
    defaultCtaKeyword: "GUIDE",
  },
  {
    id: "buyer_credit_myth",
    category: "social",
    group: "Buyer & Seller Educational Videos",
    name: "Buyer Tip: Stop Waiting for an 800 Credit Score",
    description: "Practical credit tips showing flexible qualifying options and fast utilization wins.",
    defaultCtaKeyword: "CREDIT",
  },
  {
    id: "buyer_after_offer",
    category: "social",
    group: "Buyer & Seller Educational Videos",
    name: "Buyer Tip: What Happens After Your Offer Is Accepted",
    description: "Simple 3-step roadmap from inspection to appraisal to getting keys at closing.",
    defaultCtaKeyword: "STEPS",
  },
  {
    id: "seller_staging_tips",
    category: "social",
    group: "Buyer & Seller Educational Videos",
    name: "Seller Tip: High-ROI Upgrades Before You List",
    description: "Helps sellers skip costly remodels and focus on paint, lighting, and week-one pricing.",
    defaultCtaKeyword: "PREP",
  },
  {
    id: "custom_prompt",
    category: "social",
    group: "Write Your Own",
    name: "Custom Prompt (Type Any Video Idea)",
    description: "Write any topic or instructions on the left, then generate and approve your spoken script on the right.",
    defaultCtaKeyword: "INFO",
  },
  {
    id: "signed_client_welcome",
    category: "verified_client",
    name: "Signed-Client Welcome (Verified Only)",
    description: "Personal welcome video generated only after a client signs an agreement.",
    defaultCtaKeyword: "",
  },
];

export function canGenerateVerifiedClientVideo(lead: any): {
  allowed: boolean;
  reason?: string;
} {
  if (!lead) return { allowed: false, reason: "Lead record not found." };
  const hasContact = Boolean(
    String(lead.phone || "").trim() || String(lead.email || "").trim()
  );
  if (!hasContact) {
    return {
      allowed: false,
      reason: "Blocked by cost rule: lead has no verified phone or email.",
    };
  }
  if (lead.opted_out || lead.sms_opted_out || lead.status === "Archived / DNC") {
    return { allowed: false, reason: "Blocked: lead is opted out or archived." };
  }
  const isSignedOrBooked = Boolean(
    lead.agreement_signed ||
      lead.qualification_data?.agreement_signed ||
      lead.status === "Property Tours" ||
      lead.status === "Active Offers" ||
      lead.status === "Closed Deals"
  );
  if (!isSignedOrBooked) {
    return {
      allowed: false,
      reason:
        "Blocked by cost rule: personalized videos only run after contact info is verified and the client is signed or booked.",
    };
  }
  return { allowed: true };
}

export function buildDefaultHeyGenPrompt(
  templateId: VideoTemplateId,
  vars: VideoTemplateVariables
): string {
  const hasAddress = Boolean(vars.address && !/^this\s+/i.test(vars.address.trim()));
  const zipFromAddress =
    vars.address?.match(/,\s*[A-Z]{2}\s+(\d{5}(?:-\d{4})?)\s*$/i)?.[1] || "";
  const cityState = vars.area?.trim() || "[City, State]";
  const cityStateZip = zipFromAddress
    ? `${cityState} ${zipFromAddress}`
    : vars.area?.trim()
    ? `${vars.area.trim()} [ZIP]`
    : "[City, State ZIP]";

  const beds = vars.beds?.trim() || "[Beds]";
  const baths = vars.baths?.trim() || "[baths]";
  const sqft = vars.sqft?.trim() || "[sq ft]";
  const price = vars.price?.trim() || "[price]";
  const neighborhood = hasAddress
    ? vars.address!.split(",")[0].trim()
    : vars.area?.trim() || "[neighborhood]";
  const openHouse = vars.openHouseDate?.trim() || "[day and time]";
  const agent = vars.agentName?.trim() || "[Your Name]";
  const brokerage = vars.brokerageName?.trim() || "[Your Brokerage]";

  switch (templateId) {
    case "prompt_market_update":
      return `Make a 25-second vertical market update for ${cityStateZip} with my avatar on camera. Use these numbers from this week: [paste median price, days on market, active inventory]. Show each number as on-screen text. End with one line on what this means for sellers.`;
    case "prompt_listing_tour":
      return `Create a 15-second vertical listing tour hosted by my selected avatar, using the attached photos. ${beds} bed, ${baths} bath, ${sqft} sq ft in ${neighborhood}, listed at ${price}. Open on the exterior, then kitchen, then backyard. One standout feature per room. Close with the open house: ${openHouse}.`;
    case "prompt_agent_intro":
      return `Make a warm 25-second agent intro video with my selected avatar, using the bio pasted below. Who I am, the neighborhoods I work, how I work with buyers and sellers, one personal detail. Friendly and direct, no hype. End with: reply to this message and I'll call you today.\n\nBio: I'm ${agent} with ${brokerage}, serving ${cityState}. [Add 1 line on how you help buyers & sellers + 1 personal detail]`;
    case "seller_home_valuation":
      return `Make a calm, friendly 20-second vertical video for homeowners in ${cityStateZip} with my avatar on camera. Explain that recent neighborhood sales shifted home values this month and online estimates often miss upgrades. Friendly, no hype. End with: reply with your street address and I'll send your updated local value today.`;
    case "seller_downsizing":
      return `Make a warm, reassuring 25-second vertical video with my selected avatar for longtime homeowners in ${cityState} thinking about downsizing or moving closer to family. Share 2 simple ways we make the move stress-free on their own timeline without rushing repairs. End with: call or message me anytime for a no-pressure game plan.`;
    case "neighborhood_spotlight":
      return `Make a 25-second vertical neighborhood spotlight for ${cityState} with my avatar on camera. Highlight 3 everyday perks locals love here: [parks or beaches, favorite local dining/shops, easy commute]. Show each perk as clean on-screen text. End with: message me if you'd like a list of homes available here right now.`;
    case "listing_for_sale":
      return `Create a 20-second vertical For Sale property tour hosted by my selected avatar using the attached listing photos for ${neighborhood} (${beds} bed, ${baths} bath, ${sqft} sq ft at ${price}). Highlight the bright living spaces and value. End with a direct invite to message me for private tour times.`;
    case "listing_non_mls":
      return `Create a 20-second vertical Non-MLS / off-market sneak peek hosted by my selected avatar using the attached photos. ${beds} bed, ${baths} bath, ${sqft} sq ft in ${neighborhood}, offered at ${price}. Emphasize private early access before it hits public search portals. End with: message or call me directly for private details.`;
    case "listing_pending":
      return `Create a 20-second vertical Pending Sale update hosted by my selected avatar using the attached photos of ${neighborhood}. Share that this ${beds} bed, ${baths} bath home is now Pending, showing strong buyer demand nearby, and invite neighbors curious about their own home's value to reach out.`;
    case "listing_under_contract":
      return `Create a 20-second vertical Under Contract milestone update hosted by my selected avatar using the attached photos of ${neighborhood}. Mention qualified buyers are still looking nearby and invite homeowners thinking of selling this season to message me.`;
    case "listing_just_listed":
      return `Create a 20-second vertical Just Listed tour hosted by my selected avatar using the attached photos for ${neighborhood} (${beds} bed, ${baths} bath, ${sqft} sq ft at ${price}). Show exterior, main living/kitchen, and standout space. End with an invite to book a private showing.`;
    case "listing_open_house":
      return `Create a 20-second vertical Open House invite hosted by my selected avatar using the attached photos for ${neighborhood} (${beds} bed, ${baths} bath at ${price}). Invite locals to tour in person on ${openHouse} with zero pressure.`;
    case "listing_price_drop":
      return `Create a 20-second vertical Price Improvement alert hosted by my selected avatar using the attached photos for ${neighborhood}, now offered at ${price} (${beds} bed, ${baths} bath, ${sqft} sq ft). Show the updated price on screen and invite buyers to tour.`;
    case "listing_just_sold":
      return `Create a 20-second vertical Just Sold update hosted by my selected avatar using the attached photos of ${neighborhood} in ${cityState}. Share that buyers are still searching this neighborhood and offer a free home equity check to nearby owners.`;
    case "what_money_buys":
      return `Make a 25-second vertical buyer guide for ${cityState} with my avatar on camera showing what ${price} (around ${vars.monthlyPayment || "$2,200/mo"} est.) buys right now, and remind viewers low-down-payment options are available.`;
    case "myth_busting":
      return `Make a 20-second vertical buyer tip for ${cityState} with my avatar on camera busting the 20% down-payment myth. Explain in plain English that 3% to 3.5% down programs and seller closing-cost credits help buyers get in sooner.`;
    case "buyer_credit_myth":
      return `Make a 20-second vertical buyer tip for ${cityState} with my avatar on camera explaining why renters don't need an 800 credit score to buy a home, and how a 10-minute review gives them a clear roadmap.`;
    case "buyer_after_offer":
      return `Make a 25-second vertical walkthrough with my avatar explaining the 3 simple steps after a home offer is accepted: 1. Inspection, 2. Appraisal & loan approval, 3. Final walkthrough & keys at closing.`;
    case "seller_staging_tips":
      return `Make a 25-second vertical seller tip for ${cityState} homeowners with my avatar on camera: skip expensive full kitchen remodels before listing and focus on fresh neutral paint, lighting, curb appeal, and smart week-one pricing.`;
    case "custom_prompt":
    default:
      return vars.customPrompt?.trim() ||
        `Make a 25-second vertical video for ${cityState} with my selected avatar on camera about: [type your topic, key numbers, or talking points here]. Friendly and direct, no hype. End with a clear call to message or call me today.`;
  }
}

export function extractSpokenDialogueFromPrompt(raw: string): string {
  const input = String(raw || "").trim();
  if (!input) return "";

  const scriptSectionMatch = input.match(
    /(?:spoken\s+script|voiceover(?:\s+script)?|narration(?:\s+script)?|full\s+script|dialogue)\s*(?:\([^)]*\))?\s*:\s*([\s\S]+)$/i
  );
  const working = scriptSectionMatch ? scriptSectionMatch[1].trim() : input;

  const hasPromptMeta =
    /\b(?:create|generate|make|produce)\s+(?:a|an)\s+(?:warm\s+|calm\s+|friendly\s+)?\d+[-–\s]*(?:second|sec|s)\b/i.test(working) ||
    /^\s*(?:scene\s*\d+|shot\s*\d+|visuals?|b-?roll|camera|on-?screen\s+text|strict\s+rules)/im.test(working);

  const lines = working.split(/\r?\n/);
  const cleanedLines: string[] = [];

  for (const rawLine of lines) {
    let s = rawLine.trim();
    if (!s) continue;

    if (
      /^(?:create|generate|make|build|produce|write)\s+(?:a|an)\s+(?:warm\s+|calm\s+|friendly\s+)?(?:\d+|short|vertical|polished|punchy|engaging)\b/i.test(s) ||
      /^(?:format|aspect\s*ratio|orientation|duration|length|style|tone|music|pacing|visuals?|camera|b-?roll|framing|lighting|background|on-?screen(?:\s+text)?|text\s+overlay|graphics?|captions?|subtitles?|end\s*card|lower[- ]third|strict\b|rules?\b|instructions?\b|notes?\b|prompt\b)\s*[:\-]/i.test(s) ||
      /^(?:#+\s*)?(?:exact\s+)?(?:\d+[- ])?scene\s*(?:structure|\d+)?\s*[:\-]?$/i.test(s) ||
      /^[-*\u2022]?\s*(?:never|always|do\s+not|avoid|keep\s+narration|frame\s+the\s+presenter|cut\s+every|include\s+bold|include\s+subtle|use\s+the\s+attached)\b/i.test(s)
    ) {
      continue;
    }

    s = s
      .replace(
        /^(?:\d+\.\s*)?(?:scene\s*\d+|hook|intro|open|body|main\s+body|tip\s*\d+|step\s*\d+|close|outro|cta|call\s+to\s+action)\s*(?:\([^)]*\))?\s*[:\-–]\s*/i,
        ""
      )
      .replace(/^(?:voiceover|vo|spoken|narration|host|presenter|agent|audio|script)\s*(?:\([^)]*\))?\s*[:\-–]\s*/i, "")
      .replace(/\[[^\]]*(?:b-?roll|cut\s+to|visual|show|pan|zoom|camera|graphic|text|overlay|pip|pause|music)[^\]]*\]/gi, " ")
      .replace(/\([^)]*(?:b-?roll|cut\s+to|visual|on\s+screen|waist[- ]up|wide\s+shot|medium\s+shot)[^)]*\)/gi, " ")
      .trim();

    if (
      hasPromptMeta &&
      /^(?:presenter|host|agent|cut\s+to|show\s+|pan\s+across|zoom\s+in|wide\s+shot|medium\s+shot|waist[- ]up)\b/i.test(s) &&
      !/^["\u201C]/.test(s)
    ) {
      continue;
    }

    s = s.replace(/^["\u201C]+|["\u201D]+$/g, "").trim();
    if (s.length >= 2) {
      cleanedLines.push(s);
    }
  }

  const joined = cleanedLines.join(" ").replace(/\s+/g, " ").trim();
  return joined || input;
}

export function buildTemplateScript(
  templateId: VideoTemplateId,
  language: VideoLanguage,
  vars: VideoTemplateVariables
): { title: string; script: string; ctaText: string; hookText: string } {
  const agent = vars.agentName?.trim() || "your local agent";
  const brokerage = vars.brokerageName?.trim() || "";
  const area = vars.area?.trim() || "Jacksonville, FL";
  const address = vars.address?.trim() || `this ${area} home`;
  const price = vars.price?.trim() || "$375,000";
  const payment = vars.monthlyPayment?.trim() || "$2,200/mo";
  const specs =
    vars.beds && vars.baths
      ? `${vars.beds} beds, ${vars.baths} baths${vars.sqft ? `, ${vars.sqft} sq ft` : ""}`
      : "a bright layout and modern finishes";
  const rawDesc = String(vars.description || "")
    .replace(/Listing courtesy of[^\n]+/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const descHighlight = rawDesc.length > 20
    ? (rawDesc.length <= 165 ? rawDesc : rawDesc.slice(0, 165).replace(/\s+\S*$/, "") + ".")
    : "";
  const openDate = vars.openHouseDate?.trim() || "this weekend";
  const kw = (vars.ctaKeyword || "TOUR").trim().toUpperCase();
  const clientName = vars.clientFirstName?.trim() || "there";

  const finalize = (base: { title: string; script: string; ctaText: string; hookText: string }) => {
    const approved = String(vars.approvedScript || "").trim();
    if (!approved) return base;
    return {
      ...base,
      script: approved,
    };
  };

  // Resolve separated myth/tip IDs cleanly
  const effectiveId: VideoTemplateId =
    templateId === "myth_busting" && vars.mythTopic === "credit_score"
      ? "buyer_credit_myth"
      : templateId === "myth_busting" && vars.mythTopic === "seller_mistakes"
      ? "seller_staging_tips"
      : templateId === "myth_busting" && vars.mythTopic === "after_offer"
      ? "buyer_after_offer"
      : templateId;

  if (language === "es") {
    switch (effectiveId) {
      case "prompt_market_update":
        return finalize({
          title: `Reporte del Mercado - ${area}`,
          hookText: `Números del mercado esta semana en ${area}`,
          ctaText: `Envíame un mensaje para saber qué significa para tu casa`,
          script: `Aquí tienes la actualización rápida del mercado esta semana en ${area}. Estamos viendo movimiento real en precio mediano, días en el mercado e inventario activo. Para los propietarios, poner el precio correcto desde la primera semana sigue atrayendo las mejores ofertas. Envíame un mensaje directo si quieres ver los números exactos de tu vecindario.`,
        });
      case "prompt_listing_tour":
        return finalize({
          title: `Tour en 15s - ${address}`,
          hookText: `${vars.beds ? `${vars.beds} habs` : "Tour"} por ${price} en ${area}`,
          ctaText: `Open House: ${openDate}`,
          script: `Mira este recorrido rápido en ${address}, con ${specs} por ${price}. Al frente destaca su atractiva fachada, adentro una cocina luminosa y abierta, y atrás un patio ideal para disfrutar en familia. Ven a conocerla en nuestro Open House ${openDate}.`,
        });
      case "prompt_agent_intro":
        return finalize({
          title: `Conoce a ${agent} - ${area}`,
          hookText: `Hola, soy ${agent} en ${area}`,
          ctaText: `Responde a este mensaje y te llamo hoy mismo`,
          script: `Hola, soy ${agent}${brokerage ? ` con ${brokerage}` : ""}. Trabajo con compradores y vendedores en ${area} con comunicación directa, números claros y cero presión. Me encanta ayudar a las familias locales a dar su próximo paso con tranquilidad. Responde a este mensaje y te llamo hoy mismo.`,
        });
      case "listing_for_sale":
      case "listing_just_listed":
        return finalize({
          title: `En Venta - ${address}`,
          hookText: `${vars.beds ? `${vars.beds} habs` : "En Venta"} por ${price} en ${area}`,
          ctaText: `Comenta "${kw}" o toca el enlace de detalles`,
          script: `Mira esta propiedad disponible en ${area}. Ubicada en ${address}, ofrece ${specs} por ${price}, con espacios llenos de luz natural y listos para mudarte. Comenta "${kw}" o toca el enlace para ver todas las fotos y agendar tu visita privada.`,
        });
      case "listing_non_mls":
        return finalize({
          title: `Oportunidad Exclusiva Fuera del MLS - ${area}`,
          hookText: `Acceso privado fuera del MLS en ${area}`,
          ctaText: `Envíame "${kw}" para recibir los detalles privados`,
          script: `Aquí tienes un vistazo exclusivo a una propiedad fuera del MLS en ${address}, con ${specs} ofrecida a ${price}. Es una excelente oportunidad para verla antes de que salga a los portales públicos. Envíame un mensaje directo con "${kw}" y te comparto los detalles hoy mismo.`,
        });
      case "listing_pending":
      case "listing_under_contract":
        return finalize({
          title: `Bajo Contrato / Pendiente - ${address}`,
          hookText: `Ahora Pendiente en ${area}`,
          ctaText: `Comenta "${kw}" para saber cuánto vale tu casa`,
          script: `${address} ya está pendiente de cierre en ${area}, y todavía tenemos compradores calificados buscando en este vecindario. Si te preguntas cuánto podrías obtener por tu casa hoy, envíame un mensaje o comenta "${kw}" para darte un estimado real.`,
        });
      case "listing_open_house":
        return finalize({
          title: `Open House - ${address}`,
          hookText: `Open House ${openDate} en ${area}`,
          ctaText: `Comenta "${kw}" para horario y dirección`,
          script: `Te invito a nuestro Open House ${openDate} en ${address}, con ${specs} por ${price}. Ven a recorrer cada espacio en persona y sin compromiso. Comenta "${kw}" o envíame un mensaje para enviarte la dirección exacta.`,
        });
      case "listing_price_drop":
        return finalize({
          title: `Nuevo Precio - ${address}`,
          hookText: `Nuevo precio: ${price} en ${area}`,
          ctaText: `Comenta "${kw}" para ver los detalles`,
          script: `Acabamos de mejorar el precio en ${address} a ${price}, con ${specs} en ${area}. Comenta "${kw}" o toca el enlace para recibir todas las fotos y agendar tu recorrido privado.`,
        });
      case "listing_just_sold":
      case "seller_home_valuation":
        return finalize({
          title: `Valor de Casa en ${area}`,
          hookText: `¿Cuánto vale tu casa hoy en ${area}?`,
          ctaText: `Envíame tu dirección para tu reporte gratuito`,
          script: `Las ventas recientes en ${area} han cambiado el valor real de muchas casas este mes, y los estimados automáticos suelen pasar por alto tus mejoras. Envíame tu dirección por mensaje y te preparo los números reales sin compromiso.`,
        });
      case "seller_downsizing":
        return finalize({
          title: `Plan para Mudarte sin Estrés - ${area}`,
          hookText: `¿Pensando en mudarte a algo más práctico?`,
          ctaText: `Envíame un mensaje para platicar tu plan`,
          script: `Si llevas años en tu casa en ${area} y piensas en mudarte a un espacio más práctico o cerca de tu familia, no tienes que hacerlo con prisa. Te ayudamos a coordinar tiempos y evitar reparaciones innecesarias. Envíame un mensaje y armamos tu plan con calma.`,
        });
      case "neighborhood_spotlight":
        return finalize({
          title: `Vivir en ${area}`,
          hookText: `3 razones por las que encanta ${area}`,
          ctaText: `Envíame "${kw}" para ver casas disponibles aquí`,
          script: `Tres razones por las que a tantas familias les encanta vivir en ${area}: parques y escuelas cercanas, excelentes restaurantes locales y acceso rápido a todo en la ciudad. Envíame un mensaje si quieres ver las casas disponibles aquí hoy.`,
        });
      case "what_money_buys":
        return finalize({
          title: `Qué Compra ${price} en ${area}`,
          hookText: `Qué compra ${price} en ${area}`,
          ctaText: `Comenta "${kw}" para la lista actual`,
          script: `Mira lo que ${price} — alrededor de ${payment} estimado — puede comprarte hoy en ${area}, con programas de bajo enganche disponibles. Comenta "${kw}" y te envío la lista actualizada.`,
        });
      case "buyer_credit_myth":
      case "buyer_after_offer":
      case "seller_staging_tips":
      case "myth_busting":
        return finalize({
          title: `Consejo Inmobiliario - ${area}`,
          hookText: `Consejo clave antes de comprar o vender`,
          ctaText: `Comenta "${kw}" para recibir la guía`,
          script: `No necesitas veinte por ciento de enganche ni crédito perfecto para dar el paso en ${area}. Revisar tus números reales toma diez minutos y te abre opciones claras. Comenta "${kw}" o envíame un mensaje para ayudarte hoy.`,
        });
      case "signed_client_welcome":
        return finalize({
          title: `Bienvenida - ${clientName}`,
          hookText: `¡Bienvenido, ${clientName}!`,
          ctaText: "Responde cuando quieras",
          script: `¡Hola ${clientName}! Soy ${agent} y quiero darte la bienvenida oficial. Ya estamos preparando tus próximos pasos en ${area}. Si necesitas algo, respóndenos o llámanos directo.`,
        });
      case "custom_prompt":
      default: {
        const cleanedEs = extractSpokenDialogueFromPrompt(vars.customPrompt || "");
        return finalize({
          title: `Video Personalizado - ${area}`,
          hookText: cleanedEs.split(/(?<=[.!?])\s+|\n/)[0]?.trim().slice(0, 62) || `Actualización en ${area}`,
          ctaText: `Comenta "${kw}" o envíame un mensaje`,
          script:
            cleanedEs ||
            `Hola, soy ${agent} en ${area}. Aquí tienes una actualización rápida del mercado local. Envíame un mensaje directo y platicamos hoy mismo.`,
        });
      }
    }
  }

  switch (effectiveId) {
    case "prompt_market_update":
      return finalize({
        title: `Weekly Market Update - ${area}`,
        hookText: `This Week's Market Numbers in ${area}`,
        ctaText: `Message me to see what this means for your street`,
        script: `Here is your quick 25-second market update for ${area}. Take a look at this week's median price, average days on market, and active inventory right here on screen. What this means for sellers is simple: well-priced, move-in-ready homes are still commanding strong attention, while overpriced listings sit. Message me anytime if you want the exact numbers for your street.`,
      });
    case "prompt_listing_tour":
      return finalize({
        title: `15s Listing Tour - ${address}`,
        hookText: `${vars.beds ? `${vars.beds} Bed` : "Tour"} • ${price} in ${area}`,
        ctaText: `Open House: ${openDate}`,
        script: `Take a 15-second look inside ${address}, offering ${specs} listed at ${price}. Up front you have inviting curb appeal, inside an open kitchen built for gathering, and out back a private yard ready to relax in. Come see it in person at our open house ${openDate}.`,
      });
    case "prompt_agent_intro":
      return finalize({
        title: `Meet ${agent} - ${area}`,
        hookText: `Hi, I'm ${agent} • ${area}`,
        ctaText: `Reply to this message and I'll call you today`,
        script: `Hi, I'm ${agent}${brokerage ? ` with ${brokerage}` : ""}. I help buyers and sellers right here in ${area} with clear numbers, honest advice, and zero high-pressure sales talk. Whether you are buying your first place or preparing to sell a longtime family home, I walk you through every step personally. Reply to this message and I'll call you today.`,
      });
    case "seller_home_valuation":
      return finalize({
        title: `Home Value Check - ${area}`,
        hookText: `What Could Your ${area} Home Sell For Today?`,
        ctaText: `Message me your street address for your real numbers`,
        script: `If you own a home in ${area}, recent neighborhood sales have shifted values again this month — and automated online estimates almost always miss your upgrades and lot value. Message me your street address, and I will send you a clear, no-pressure local value breakdown today.`,
      });
    case "seller_downsizing":
      return finalize({
        title: `Stress-Free Downsizing Plan - ${area}`,
        hookText: `Thinking About Downsizing in ${area}?`,
        ctaText: `Call or message me for a no-pressure game plan`,
        script: `If you have been thinking about downsizing or moving closer to family here in ${area}, you do not have to rush or tackle months of stressful repairs. First, we focus only on simple touch-ups that actually pay you back. Second, we line up your closing timeline so you never feel stuck between two homes. Call or message me anytime for a calm, no-pressure game plan.`,
      });
    case "neighborhood_spotlight":
      return finalize({
        title: `Why Locals Love ${area}`,
        hookText: `3 Reasons People Love Living in ${area}`,
        ctaText: `Message "${kw}" for available homes here`,
        script: `Here are three everyday reasons locals love living in ${area}. First, welcoming parks, outdoor trails, and strong community pride. Second, great local coffee shops and family restaurants minutes from your front door. Third, an easy commute to everything across town. Message me if you would like a current list of homes available here right now.`,
      });
    case "listing_just_listed":
      return finalize({
        title: `Just Listed - ${address}`,
        hookText: `${vars.beds ? `${vars.beds} Beds` : "Just Listed"} at ${price} in ${area}`,
        ctaText: `Comment "${kw}" or tap the details link`,
        script: `Just listed in ${area}! Take a look at ${address}, offered at ${price} with ${specs}. ${descHighlight || "From the bright main living areas to the thoughtful layout, this property is ready from day one."} Comment "${kw}" or tap the link for full details and showing times.`,
      });
    case "listing_for_sale":
      return finalize({
        title: `For Sale - ${address}`,
        hookText: `For Sale: ${price} in ${area}`,
        ctaText: `Comment "${kw}" or message me for a private tour`,
        script: `Now for sale in ${area}: ${address} offers ${specs} at ${price}. ${descHighlight || "Look at the natural light, practical layout, and standout value throughout."} Comment "${kw}" or message me directly for the full details and tour times.`,
      });
    case "listing_non_mls":
      return finalize({
        title: `Non-MLS Exclusive - ${address}`,
        hookText: `Non-MLS Opportunity at ${price} in ${area}`,
        ctaText: `Message "${kw}" or call me for private details`,
        script: `Here is a sneak peek at a non-MLS opportunity in ${area} that you will not find on the big public search sites. Located at ${address}, it features ${specs} offered at ${price}. Call or message me "${kw}" today and I will share the private details and showing options.`,
      });
    case "listing_pending":
      return finalize({
        title: `Pending Sale - ${address}`,
        hookText: `Now Pending in ${area}!`,
        ctaText: `Message "${kw}" to check your home's updated value`,
        script: `${address} is officially Pending here in ${area}! Serious buyers are still actively shopping this neighborhood right now. If you live nearby and want to know what your home could sell for in today's market, message me "${kw}" and I will send you the real numbers.`,
      });
    case "listing_under_contract":
      return finalize({
        title: `Under Contract - ${address}`,
        hookText: `Under Contract in ${area}`,
        ctaText: `Message "${kw}" for a free neighborhood value check`,
        script: `We are officially Under Contract at ${address} in ${area}! Even with this one spoken for, qualified buyers are still looking for well-kept homes nearby. Reach out or comment "${kw}" if you would like a quick update on what your home is worth today.`,
      });
    case "listing_open_house":
      return finalize({
        title: `Open House - ${address}`,
        hookText: `Open House ${openDate} in ${area}`,
        ctaText: `Comment "${kw}" for hours & directions`,
        script: `Come tour ${address} in ${area} at our open house ${openDate}! This home features ${specs} listed at ${price}. Stop by to walk the layout in person with zero pressure — comment "${kw}" or tap the link for exact hours and directions.`,
      });
    case "listing_price_drop":
      return finalize({
        title: `Price Reduced - ${address}`,
        hookText: `New Price: ${price} in ${area}`,
        ctaText: `Comment "${kw}" for the updated breakdown`,
        script: `New price improvement in ${area}! ${address} is now offered at ${price} with ${specs}. ${descHighlight || "Take a look at the space and value you get at this updated price."} Comment "${kw}" or message me for the full details and a private tour.`,
      });
    case "listing_just_sold":
      return finalize({
        title: `Just Sold - ${address}`,
        hookText: `Just Sold in ${area} — What's Yours Worth?`,
        ctaText: `Comment "${kw}" for your free home estimate`,
        script: `Another home just sold in ${area}! We just closed ${address}, and buyers are still actively searching this neighborhood. If you are curious what your home could walk away with right now, comment "${kw}" or message me for a free value breakdown.`,
      });
    case "what_money_buys":
      return finalize({
        title: `What ${price} Buys in ${area}`,
        hookText: `What ${price} (${payment}) Buys in ${area}`,
        ctaText: `Comment "${kw}" for the current list`,
        script: `Wondering what ${price} — around an estimated ${payment} — actually buys in ${area} right now? Knowing which neighborhoods fit your monthly comfort zone and comparing low-down-payment loan options makes all the difference. Comment "${kw}" and I will send you the current list of homes in your range.`,
      });
    case "buyer_credit_myth":
      return finalize({
        title: `Buyer Tip: Credit Score Myth - ${area}`,
        hookText: `You Don't Need an 800 Credit Score to Buy`,
        ctaText: `Comment "${kw}" for our simple buyer roadmap`,
        script: `Stop waiting for an 800 credit score to buy a home in ${area}. Several loan programs work with far more flexible credit scores than most people realize, and paying down one high-balance card can lift your score quickly. Comment "${kw}" or message me for a simple buyer roadmap.`,
      });
    case "buyer_after_offer":
      return finalize({
        title: `Buyer Tip: After Offer Accepted`,
        hookText: `Offer Accepted — 3 Simple Steps to Closing`,
        ctaText: `Comment "${kw}" for the closing checklist`,
        script: `Once your home offer gets accepted, here are the three simple steps to closing day. First, escrow deposit and your home inspection so there are no surprises. Second, the appraisal and final loan sign-off. Third, your final walkthrough and picking up the keys. Comment "${kw}" for my full checklist.`,
      });
    case "seller_staging_tips":
      return finalize({
        title: `Seller Tip: High-ROI Upgrades - ${area}`,
        hookText: `Skip Costly Remodels Before Listing`,
        ctaText: `Comment "${kw}" for my seller prep checklist`,
        script: `Before you list your home in ${area}, skip the expensive full kitchen remodel. Fresh neutral paint, updated lighting, clean landscaping, and smart week-one pricing consistently put more net money in a seller's pocket. Comment "${kw}" or message me for my free seller prep checklist.`,
      });
    case "myth_busting":
      return finalize({
        title: `Buyer Tip: 20% Down Payment Myth - ${area}`,
        hookText: `Skip the 20% Down Payment Myth`,
        ctaText: `Comment "${kw}" for low-down options`,
        script: `You do not need 20 percent down to buy a great home in ${area}. Between three-percent-down conventional loans, FHA options, and seller closing-cost credits, seeing your real monthly numbers takes ten minutes. Comment "${kw}" or message me and I will send the breakdown.`,
      });
    case "signed_client_welcome":
      return finalize({
        title: `Welcome ${clientName} - ${agent}`,
        hookText: `Welcome aboard, ${clientName}!`,
        ctaText: "Reply anytime with questions",
        script: `Hi ${clientName}! This is ${agent}, and I want to officially welcome you aboard. Thank you for trusting us with your ${area} real estate plans. We are lining up your next milestones right now, and you can call or text me directly anytime.`,
      });
    case "custom_prompt":
    default: {
      const cleanedCustom = extractSpokenDialogueFromPrompt(vars.customPrompt || "");
      const firstSentence =
        cleanedCustom
          .split(/(?<=[.!?])\s+|\n/)[0]
          ?.replace(/^["\u201C]|["\u201D]$/g, "")
          .trim()
          .slice(0, 62) || `${area} Real Estate Update`;
      return finalize({
        title: `Custom Video - ${area}`,
        hookText: firstSentence,
        ctaText: `Comment "${kw}" or message me directly`,
        script:
          cleanedCustom ||
          `Hi everyone, it's ${agent} here in ${area}. Here is a quick local real estate update to help you plan your next move with confidence. Reply or message me anytime and I will send the full details right over.`,
      });
    }
  }
}

export function buildMultiSceneVideoAgentPrompt(params: {
  templateId: VideoTemplateId;
  language: VideoLanguage;
  aspectRatio: VideoAspectRatio;
  spokenScript: string;
  hookText: string;
  ctaText: string;
  vars: VideoTemplateVariables;
}): string {
  const { templateId, language, aspectRatio, spokenScript, hookText, ctaText, vars } = params;
  const isListing =
    templateId.startsWith("listing_") || templateId === "prompt_listing_tour";
  const isShortTour = templateId === "prompt_listing_tour";
  const ratioTag = aspectRatio === "9:16" ? "9:16 vertical" : "16:9 horizontal";
  const langName = language === "es" ? "Spanish" : "English";
  const brokerage = vars.brokerageName?.trim() || "";
  const agent = vars.agentName?.trim() || "";
  const phone = vars.agentPhone?.trim() || "";
  const area = vars.area?.trim() || "Jacksonville, FL";
  const agentContactCard = [agent, brokerage, phone].filter(Boolean).join(" \u2022 ");

  const specsLine = [
    vars.price || "",
    vars.beds ? `${vars.beds} Beds` : "",
    vars.baths ? `${vars.baths} Baths` : "",
    vars.sqft ? `${vars.sqft} Sq Ft` : "",
  ]
    .filter(Boolean)
    .join(" \u2022 ");

  const roomDirection = isShortTour
    ? `- Format: ${ratioTag} (~15-20 seconds). Open on the attached exterior photo with waist-up avatar host, cut to the kitchen photo, then cut to the backyard/outdoor photo, and close on a clean open-house end-card.`
    : isListing
    ? `- Format: ${ratioTag} (20-30 seconds). Scene 1 (0-3s): Waist-up presenter in front of the real property exterior photo. Scene 2: Cut smoothly every 3 seconds across the attached real listing photos with corner PiP or voiceover. Final 4s: Waist-up presenter close + clean end-card.`
    : `- Format: ${ratioTag} (20-28 seconds). Scene 1 (0-3s): Waist-up presenter on camera. Scene 2: Show clean on-screen stat/point callouts and tasteful ${area} residential lifestyle B-roll while keeping presenter engaging and friendly. Final 4s: Waist-up presenter close + clean end-card.`;

  return [
    `NARRATION SCRIPT (${langName} — speak ONLY these exact words, word-for-word):`,
    `"${spokenScript}"`,
    "",
    `ALLOWED ON-SCREEN TEXT OVERLAYS (ONLY display text from this list — NEVER display production instructions or prompt directions on screen!):`,
    `- Opening Hook Headline: "${hookText}"`,
    isListing && specsLine ? `- Property Specs Pill: "${specsLine}"` : `- Location Tag: "${area}"`,
    ...(agentContactCard ? [`- Presenter Lower-Third & End-Card Attribution: "${agentContactCard}"`] : []),
    `- Final Call-To-Action Card: "${ctaText}"`,
    "- Synchronized word-by-word captions of the spoken narration only.",
    "",
    `VISUAL PRODUCTION DIRECTION (DO NOT PRINT ANY OF THESE INSTRUCTIONS ON SCREEN):`,
    roomDirection,
    "- Keep background music subtle and ducked cleanly under the voice. Frame presenter waist-up showing natural hand gestures.",
  ].join("\n");
}