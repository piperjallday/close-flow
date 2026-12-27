export type VideoTemplateId =
  | "listing_just_listed"
  | "listing_open_house"
  | "listing_price_drop"
  | "listing_just_sold"
  | "what_money_buys"
  | "myth_busting"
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
  openHouseDate?: string;
  mythTopic?: "down_payment" | "credit_score" | "seller_mistakes" | "after_offer";
  ctaKeyword?: string;
  customPrompt?: string;
  captureUrl?: string;
  clientFirstName?: string;
  clientRole?: "Buyer" | "Seller";
  photoCount?: number;
}

export interface VideoTemplateMeta {
  id: VideoTemplateId;
  category: "social" | "verified_client";
  name: string;
  description: string;
  defaultCtaKeyword: string;
}

export const PHASE1_VIDEO_TEMPLATES: VideoTemplateMeta[] = [
  {
    id: "listing_just_listed",
    category: "social",
    name: "Listing: Just Listed",
    description: "Multi-scene 30-45s property tour: exterior hook, real listing photo B-roll + PiP host, highlight, CTA.",
    defaultCtaKeyword: "TOUR",
  },
  {
    id: "listing_open_house",
    category: "social",
    name: "Listing: Open House",
    description: "Multi-scene weekend open house invite with real property visuals, room specs, and tour CTA.",
    defaultCtaKeyword: "OPEN",
  },
  {
    id: "listing_price_drop",
    category: "social",
    name: "Listing: Price Drop",
    description: "High-urgency multi-scene price improvement tour using real listing photos and on-screen specs.",
    defaultCtaKeyword: "DEAL",
  },
  {
    id: "listing_just_sold",
    category: "social",
    name: "Listing: Just Sold",
    description: "Multi-scene social proof video showcasing the sold home to convert nearby homeowners.",
    defaultCtaKeyword: "VALUE",
  },
  {
    id: "what_money_buys",
    category: "social",
    name: "What Your Money Buys",
    description: "Multi-scene buyer education video showing what a monthly payment or price range gets locally.",
    defaultCtaKeyword: "LIST",
  },
  {
    id: "myth_busting",
    category: "social",
    name: "Buyer Tips / Myth-Busting",
    description: "30-60s multi-scene educational video: waist-up hook, one tip per scene with B-roll & graphics, CTA.",
    defaultCtaKeyword: "GUIDE",
  },
  {
    id: "custom_prompt",
    category: "social",
    name: "Custom Prompt / Script",
    description: "Write your own custom spoken script or multi-scene topic instructions for your Digital Twin.",
    defaultCtaKeyword: "INFO",
  },
  {
    id: "signed_client_welcome",
    category: "verified_client",
    name: "Signed-Client Welcome (Verified Only)",
    description: "Multi-scene personal welcome video generated ONLY after a client signs an agreement.",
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

export function buildTemplateScript(
  templateId: VideoTemplateId,
  language: VideoLanguage,
  vars: VideoTemplateVariables
): { title: string; script: string; ctaText: string; hookText: string } {
  const agent = vars.agentName?.trim() || "your local agent";
  const area = vars.area?.trim() || "Jacksonville, FL";
  const address = vars.address?.trim() || `this ${area} home`;
  const price = vars.price?.trim() || "$375,000";
  const payment = vars.monthlyPayment?.trim() || "$2,200/mo";
  const specs =
    vars.beds && vars.baths
      ? `${vars.beds} beds, ${vars.baths} baths${vars.sqft ? `, ${vars.sqft} sq ft` : ""}`
      : "spacious layout and modern finishes";
  const openDate = vars.openHouseDate?.trim() || "this weekend";
  const kw = (vars.ctaKeyword || "TOUR").trim().toUpperCase();
  const clientName = vars.clientFirstName?.trim() || "there";

  if (language === "es") {
    switch (templateId) {
      case "listing_just_listed":
        return {
          title: `Recién Listada - ${address}`,
          hookText: `${vars.beds ? `${vars.beds} habs` : "Recién Listada"} por ${price} en ${area}`,
          ctaText: `Comenta "${kw}" o toca el enlace en mi perfil`,
          script: `¡No te pierdas esta casa recién listada en ${area}! Ubicada en ${address}, ofrece ${specs} por ${price}. Mira estos espacios llenos de luz natural y listos para mudarte. Comenta "${kw}" o toca el enlace en mi perfil para recibir el recorrido completo y agendar tu visita privada.`,
        };
      case "listing_open_house":
        return {
          title: `Open House - ${address}`,
          hookText: `Open House ${openDate} en ${area}`,
          ctaText: `Comenta "${kw}" para recibir horario y dirección`,
          script: `¿Buscas casa en ${area}? Te invito a nuestro Open House ${openDate} en ${address}. Ofrece ${specs} por ${price}. Ven a recorrer cada espacio en persona sin compromiso. Comenta "${kw}" o toca el enlace para recibir los detalles y reservar tu visita.`,
        };
      case "listing_price_drop":
        return {
          title: `Baja de Precio - ${address}`,
          hookText: `Nuevo precio: ${price} en ${area}`,
          ctaText: `Comenta "${kw}" para ver los detalles`,
          script: `¡Atención compradores en ${area}! Acabamos de bajar el precio en ${address} a ${price}, con ${specs}. Oportunidades así se mueven rápido. Comenta "${kw}" o toca el enlace en mi perfil para ver todas las fotos y agendar tu tour.`,
        };
      case "listing_just_sold":
        return {
          title: `Vendida en ${area} - ${address}`,
          hookText: `Vendida en ${area} — ¿Cuánto vale tu casa?`,
          ctaText: `Comenta "${kw}" para tu estimado gratis`,
          script: `¡Otra casa vendida en ${area}! Acabamos de cerrar ${address} y todavía hay compradores buscando en esta zona. Si quieres saber el valor estimado de tu propiedad hoy, comenta "${kw}" o toca el enlace para recibir tu reporte gratuito.`,
        };
      case "what_money_buys":
        return {
          title: `Qué Compra Tu Dinero en ${area}`,
          hookText: `Qué compra ${price} en ${area}`,
          ctaText: `Comenta "${kw}" para la lista actual`,
          script: `¿Crees que no puedes comprar en ${area}? Mira lo que ${price} — alrededor de ${payment} estimado — puede conseguirte hoy. Existen opciones reales y programas de asistencia según tu préstamo. Comenta "${kw}" o toca el enlace y te envío la lista actual de casas en tu rango.`,
        };
      case "myth_busting":
        return {
          title: `Consejos para Compradores - ${area}`,
          hookText: `No necesitas crédito perfecto para comprar`,
          ctaText: `Comenta "${kw}" para la guía gratuita`,
          script: `Deja de esperar un veinte por ciento de enganche o crédito perfecto para comprar en ${area}. Primero, muchos programas permiten entrar con mucho menos enganche. Segundo, existen ayudas locales para gastos de cierre. Tercero, una pre-aprobación rápida te muestra tus números reales. Comenta "${kw}" o toca el enlace para recibir tu guía gratuita.`,
        };
      case "custom_prompt": {
        const rawCustomEs = (vars.customPrompt || "").trim();
        const firstLineEs = rawCustomEs.split(/[.!?\n]/)[0]?.trim().slice(0, 65) || `Actualización en ${area}`;
        return {
          title: `Video Personalizado - ${area}`,
          hookText: firstLineEs,
          ctaText: `Comenta "${kw}" o toca el enlace de detalles`,
          script:
            rawCustomEs ||
            `Hola, soy ${agent} en ${area}. Aquí tienes una actualización rápida del mercado local para ayudarte a tomar la mejor decisión. Comenta "${kw}" o toca el enlace en mi perfil para hablar conmigo directamente.`,
        };
      }
      case "custom_prompt": {
      const rawCustom = (vars.customPrompt || "").trim();
      const firstLine = rawCustom.split(/[.!?\n]/)[0]?.trim().slice(0, 65) || `${area} Market Update`;
      return {
        title: `Custom Video - ${area}`,
        hookText: firstLine,
        ctaText: `Comment "${kw}" or tap the details link`,
        script:
          rawCustom ||
          `Hey everyone, it's ${agent} here in ${area}. Here is a quick custom update on what we are seeing in the market right now. Comment "${kw}" or tap the details link and I will send the full breakdown right over.`,
      };
    }
    case "signed_client_welcome":
        return {
          title: `Bienvenida - ${clientName}`,
          hookText: `¡Bienvenido al equipo, ${clientName}!`,
          ctaText: "Responde a este mensaje cuando quieras",
          script: `¡Hola ${clientName}! Soy ${agent}, y quiero darte la bienvenida oficial. Gracias por confiar en nosotros para tu meta en ${area}. Ya estamos preparando tus próximos pasos y te mantendremos informado en todo momento. Si necesitas algo, solo respóndenos o llámanos directo.`,
        };
    }
  }

  switch (templateId) {
    case "listing_just_listed":
      return {
        title: `Just Listed - ${address}`,
        hookText: `${vars.beds ? `${vars.beds} beds` : "Just Listed"} at ${price} in ${area}`,
        ctaText: `Comment "${kw}" or tap the details link`,
        script: `Stop scrolling if you are looking in ${area}. Just listed at ${address}, this home gives you ${specs} for ${price}. Walk through the bright main living area, updated kitchen, and private spaces designed for everyday living. Comment "${kw}" or tap the link in my bio and I will send you the full photo tour and private showing times.`,
      };
    case "listing_open_house":
      return {
        title: `Open House - ${address}`,
        hookText: `Open House ${openDate} in ${area}`,
        ctaText: `Comment "${kw}" for hours & directions`,
        script: `Want to tour a standout home in ${area} this weekend? Join me at our open house ${openDate} at ${address}. It features ${specs} listed at ${price}. Come see the layout and finishes in person with zero pressure. Comment "${kw}" or tap the details link and I will text you the exact hours.`,
      };
    case "listing_price_drop":
      return {
        title: `Price Drop - ${address}`,
        hookText: `Price Drop to ${price} in ${area}`,
        ctaText: `Comment "${kw}" for the updated breakdown`,
        script: `Big price improvement in ${area}! ${address} just dropped to ${price}, giving you ${specs} at a much stronger value. Take a look at the space and upgrades included at this new price. Comment "${kw}" or tap the link in my bio and I will send the updated breakdown right over.`,
      };
    case "listing_just_sold":
      return {
        title: `Just Sold - ${address}`,
        hookText: `Just Sold in ${area} — What's yours worth?`,
        ctaText: `Comment "${kw}" for your free home estimate`,
        script: `Another home just sold in ${area}! We just closed ${address}, and qualified buyers are still actively searching this neighborhood. If you are wondering what your home could walk away with in today's market, comment "${kw}" or tap the link for a free estimated value breakdown.`,
      };
    case "what_money_buys":
      return {
        title: `What ${price} Buys in ${area}`,
        hookText: `What ${price} (${payment}) buys in ${area}`,
        ctaText: `Comment "${kw}" for the current list`,
        script: `Think you cannot afford to buy in ${area}? Here is what ${price} — around an estimated ${payment} — actually gets you right now. Step one: know what neighborhoods fit your monthly comfort zone. Step two: compare low-down-payment loan options, since estimates vary by program. Comment "${kw}" or tap the link and I will send you the current list of homes in your range.`,
      };
    case "myth_busting": {
      const myth = vars.mythTopic || "down_payment";
      if (myth === "credit_score") {
        return {
          title: `Buyer Tip: Credit Score Myth - ${area}`,
          hookText: `Stop waiting for perfect credit`,
          ctaText: `Comment "${kw}" for the buyer roadmap`,
          script: `Stop waiting for an 800 credit score to buy a home in ${area}. Tip one: several loan programs work with far more flexible credit profiles than most renters realize. Tip two: paying down just one high-utilization card can boost your score faster than waiting another year. Tip three: get your real numbers early so you have a clear plan. Comment "${kw}" or tap the link for our free buyer roadmap.`,
        };
      }
      if (myth === "seller_mistakes") {
        return {
          title: `Seller Tip: Avoid This Mistake - ${area}`,
          hookText: `Biggest mistake ${area} sellers make`,
          ctaText: `Comment "${kw}" for the seller checklist`,
          script: `Before you list your home in ${area}, avoid the number-one mistake sellers make: spending thousands on the wrong upgrades. Tip one: fresh paint, lighting, and curb appeal beat full kitchen gut-jobs on ROI. Tip two: pricing right in week one attracts the strongest offers. Comment "${kw}" or tap the link for my free seller prep checklist.`,
        };
      }
      if (myth === "after_offer") {
        return {
          title: `Buyer Tip: After Offer Accepted`,
          hookText: `Offer accepted — here is what happens next`,
          ctaText: `Comment "${kw}" for the closing checklist`,
          script: `Your offer just got accepted — here is what happens over the next 30 days. Step one: escrow deposit and home inspection so you know the true condition. Step two: appraisal and final loan underwriting. Step three: final walkthrough and getting your keys at closing. Comment "${kw}" or tap the link for the full step-by-step checklist.`,
        };
      }
      return {
        title: `Buyer Tip: 20% Down Payment Myth - ${area}`,
        hookText: `Stop believing the 20% down myth`,
        ctaText: `Comment "${kw}" for low-down options`,
        script: `Stop letting the 20 percent down payment myth keep you renting in ${area}. Tip one: many first-time and repeat buyers qualify with far less down. Tip two: local assistance programs and seller credits can help cover closing costs. Tip three: knowing your real monthly numbers takes ten minutes. Comment "${kw}" or tap the link and I will send you the breakdown.`,
      };
    }
    case "custom_prompt": {
      const rawCustom = (vars.customPrompt || "").trim();
      const firstLine = rawCustom.split(/[.!?\n]/)[0]?.trim().slice(0, 65) || `${area} Market Update`;
      return {
        title: `Custom Video - ${area}`,
        hookText: firstLine,
        ctaText: `Comment "${kw}" or tap the details link`,
        script:
          rawCustom ||
          `Hey everyone, it's ${agent} here in ${area}. Here is a quick custom update on what we are seeing in the market right now. Comment "${kw}" or tap the details link and I will send the full breakdown right over.`,
      };
    }
    case "signed_client_welcome":
      return {
        title: `Welcome ${clientName} - ${agent}`,
        hookText: `Welcome aboard, ${clientName}!`,
        ctaText: "Reply anytime with questions",
        script: `Hi ${clientName}! This is ${agent}, and I want to officially welcome you aboard. Thank you for trusting our team with your ${area} real estate goals. Next, we will finalize your game plan, line up your key milestones, and keep you updated every step of the way. If you need anything at all, just text or call us directly.`,
      };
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
  const isListing = templateId.startsWith("listing_");
  const orientationLabel = aspectRatio === "9:16" ? "vertical 9:16 (TikTok/Reels/Shorts)" : "horizontal 16:9 (YouTube/Facebook)";
  const langName = language === "es" ? "Spanish" : "English";
  const brokerage = vars.brokerageName?.trim() || "OperReach Real Estate";
  const agent = vars.agentName?.trim() || "the agent";
  const area = vars.area?.trim() || "Jacksonville, FL";
  const specsLine = [
    vars.price || "",
    vars.beds ? `${vars.beds} Beds` : "",
    vars.baths ? `${vars.baths} Baths` : "",
    vars.sqft ? `${vars.sqft} Sq Ft` : "",
  ]
    .filter(Boolean)
    .join(" • ");

  const strictQualityRules = [
    "STRICT VISUAL & FRAMING RULES:",
    "- NEVER render a single static talking-headshot or a giant close-up face filling the frame.",
    "- Frame the presenter in a natural WAIST-UP or HALF-BODY shot (zoomed out to show torso and hand gestures — NEVER crop tight on the face/headshot). During body scenes (seconds 3 to 24), keep full-screen dynamic real-estate B-roll on screen with the presenter only in a small corner Picture-in-Picture or voiceover so the video feels dynamic and multi-pose.",
    "- Keep narration continuous and brisk (25-35 seconds total) with ZERO silent pauses between sentences. Cut to a new visual every 2 to 4 seconds.",
    "- Include bold, clean burned-in captions throughout the entire video.",
    "- Include subtle, modern upbeat background music ducked cleanly under the presenter's voice.",
    "- Include clean brokerage branding (" + brokerage + ") and a final call-to-action end card: " + ctaText + (vars.captureUrl ? ` (${vars.captureUrl})` : "") + ".",
  ].join("\n");

  if (isListing) {
    return [
      `Create a polished 25-to-35-second ${orientationLabel} real-estate social media listing video in ${langName} hosted by ${agent} with ${brokerage}.`,
      `Use the attached real listing photos ONLY — do NOT invent fake rooms, alter the house, or generate imaginary interiors.`,
      "",
      "EXACT 4-SCENE STRUCTURE:",
      `1. HOOK (0-3s): Presenter framed waist-up or full-body standing in front of the property exterior (using the first attached exterior listing photo as the matched-lighting background), gesturing naturally toward the home. Big bold on-screen hook text: "${hookText}".`,
      `2. PROPERTY TOUR (3-25s): Cut every 3-4 seconds through the attached real listing photos with smooth slow pan/zoom transitions. Keep the presenter as a small clean picture-in-picture host in a bottom corner (or voiceover) while showing on-screen room labels and key property facts (${specsLine || vars.address || area}).`,
      `3. HIGHLIGHT (25-35s): Show the best room full-screen, then cut to the presenter in a waist-up medium shot in a bright realistic interior/office setting explaining the strongest selling point.`,
      `4. CLOSE (Last 5s): Presenter waist-up to camera delivering one clear call to action, followed by a branded end card with ${brokerage}, ${agent}${vars.agentPhone ? ` (${vars.agentPhone})` : ""}, and CTA: "${ctaText}".`,
      "",
      strictQualityRules,
      "",
      `SPOKEN SCRIPT (${langName}):`,
      spokenScript,
    ].join("\n");
  }

  if (templateId === "custom_prompt") {
    const customDirection = (vars.customPrompt || "").trim();
    const photoNote =
      (vars.photoCount || 0) > 0
        ? "Cut smoothly through the attached real property photos as B-roll whenever visuals are referenced."
        : `Cut every 3-4 seconds between the waist-up presenter, relevant real-estate B-roll in ${area}, and clean on-screen callout graphics.`;
    return [
      `Create a polished 25-to-35-second ${orientationLabel} multi-scene real-estate social video in ${langName} hosted by ${agent} with ${brokerage}.`,
      customDirection ? `AGENT CUSTOM TOPIC & DIRECTION: ${customDirection}` : "",
      "",
      "EXACT MULTI-SCENE STRUCTURE:",
      `1. HOOK (0-3s): Presenter framed waist-up in a bright modern home or office speaking direct to camera with natural hand gestures. Bold on-screen hook text: "${hookText}".`,
      `2. MAIN BODY (3-26s): ${photoNote} Highlight key points with crisp on-screen text overlays.`,
      `3. CLOSE (Last 5s): Presenter waist-up to camera delivering the CTA, ending with a branded end card for ${brokerage} and "${ctaText}".`,
      "",
      strictQualityRules,
      "",
      `SPOKEN SCRIPT OR TALKING POINTS (${langName}):`,
      spokenScript,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (templateId === "signed_client_welcome") {
    return [
      `Create a warm, polished 30-second ${orientationLabel} multi-scene client welcome video in ${langName} from ${agent} at ${brokerage}.`,
      "SCENE STRUCTURE:",
      `1. OPEN (0-5s): Presenter framed waist-up in a bright, realistic modern real estate office, warm smile, on-screen banner: "${hookText}".`,
      `2. NEXT STEPS (5-22s): Cut between the waist-up presenter and clean B-roll (homes in ${area}, reviewing a home plan, keys) with simple on-screen step bullets showing what happens next.`,
      `3. CLOSE (Last 8s): Presenter waist-up to camera with direct contact info (${agent}, ${brokerage}${vars.agentPhone ? `, ${vars.agentPhone}` : ""}) and warm sign-off.`,
      "",
      strictQualityRules,
      "",
      `SPOKEN SCRIPT (${langName}):`,
      spokenScript,
    ].join("\n");
  }

  // Buyer Tips / Myth-Busting / What Your Money Buys
  return [
    `Create a punchy 25-to-35-second ${orientationLabel} real-estate education social video in ${langName} hosted by ${agent} with ${brokerage}.`,
    "",
    "EXACT MULTI-SCENE STRUCTURE:",
    `1. HOOK (0-3s): Presenter framed waist-up in a realistic bright home, office, or neighborhood setting speaking direct to camera with natural hand gestures. Big bold on-screen hook text: "${hookText}".`,
    `2. TIPS BODY (3-38s): One tip per scene, cutting every 3-5 seconds between the waist-up presenter, relevant real-estate B-roll (house keys, touring a bright home, neighborhood street, signing papers), and clean on-screen text graphics highlighting each number or step.`,
    `3. CLOSE (Last 5-7s): Presenter waist-up to camera delivering one clear call to action, ending with a branded CTA card for ${brokerage} and "${ctaText}".`,
    "",
    strictQualityRules,
    "",
    `SPOKEN SCRIPT (${langName}):`,
    spokenScript,
  ].join("\n");
}