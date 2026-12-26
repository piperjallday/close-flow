export type VideoTemplateId =
  | "listing_just_listed"
  | "listing_open_house"
  | "listing_price_drop"
  | "listing_just_sold"
  | "what_money_buys"
  | "myth_busting"
  | "signed_client_welcome";

export type VideoLanguage = "en" | "es";
export type VideoAspectRatio = "9:16" | "16:9";

export interface VideoTemplateVariables {
  agentName?: string;
  brokerageName?: string;
  area?: string;
  address?: string;
  price?: string;
  monthlyPayment?: string;
  beds?: string;
  baths?: string;
  openHouseDate?: string;
  mythTopic?: "down_payment" | "credit_score" | "seller_mistakes" | "after_offer";
  ctaKeyword?: string;
  clientFirstName?: string;
  clientRole?: "Buyer" | "Seller";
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
    description: "3-second hook showcasing a new listing with price, specs, and tour CTA.",
    defaultCtaKeyword: "TOUR",
  },
  {
    id: "listing_open_house",
    category: "social",
    name: "Listing: Open House",
    description: "Weekend open house invite designed for Reels, TikTok, and Shorts.",
    defaultCtaKeyword: "OPEN",
  },
  {
    id: "listing_price_drop",
    category: "social",
    name: "Listing: Price Drop",
    description: "High-urgency price improvement alert to pull in active buyers.",
    defaultCtaKeyword: "DEAL",
  },
  {
    id: "listing_just_sold",
    category: "social",
    name: "Listing: Just Sold",
    description: "Social proof video that converts nearby homeowners into seller leads.",
    defaultCtaKeyword: "VALUE",
  },
  {
    id: "what_money_buys",
    category: "social",
    name: "What Your Money Buys",
    description: "Shows what a target price or monthly payment actually gets in your area.",
    defaultCtaKeyword: "LIST",
  },
  {
    id: "myth_busting",
    category: "social",
    name: "Myth-Busting / Mistakes",
    description: "Short, saveable educational scripts on down payments, credit, or seller mistakes.",
    defaultCtaKeyword: "GUIDE",
  },
  {
    id: "signed_client_welcome",
    category: "verified_client",
    name: "Signed-Client Welcome (Verified Only)",
    description: "Short personal welcome video generated ONLY after a client signs an agreement.",
    defaultCtaKeyword: "",
  },
];

export function canGenerateVerifiedClientVideo(lead: any): {
  allowed: boolean;
  reason?: string;
} {
  if (!lead) {
    return { allowed: false, reason: "Lead record not found." };
  }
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
    return {
      allowed: false,
      reason: "Blocked: lead is opted out or archived.",
    };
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
): { title: string; script: string; ctaText: string } {
  const agent = vars.agentName?.trim() || "your local agent";
  const area = vars.area?.trim() || "Jacksonville";
  const address = vars.address?.trim() || `this ${area} home`;
  const price = vars.price?.trim() || "$375,000";
  const payment = vars.monthlyPayment?.trim() || "$2,200 a month";
  const specs =
    vars.beds && vars.baths ? `${vars.beds} bedrooms and ${vars.baths} baths` : "great space and modern updates";
  const openDate = vars.openHouseDate?.trim() || "this weekend";
  const kw = (vars.ctaKeyword || "INFO").trim().toUpperCase();
  const clientName = vars.clientFirstName?.trim() || "there";

  if (language === "es") {
    switch (templateId) {
      case "listing_just_listed":
        return {
          title: `Recién Listada - ${address}`,
          ctaText: `Comenta "${kw}" o toca el enlace en mi perfil`,
          script: `¡No te pierdas esta casa recién listada en ${area}! Ubicada en ${address}, ofrece ${specs} por ${price}. Si estás buscando mudarte pronto, esta opción puede ser ideal para ti. Comenta "${kw}" o toca el enlace en mi perfil para recibir las fotos y agendar tu visita privada hoy mismo.`,
        };
      case "listing_open_house":
        return {
          title: `Open House - ${address}`,
          ctaText: `Comenta "${kw}" para recibir la dirección y horario`,
          script: `¿Buscas casa en ${area}? Te invito a nuestro Open House ${openDate} en ${address}. Tiene ${specs} y está listada en ${price}. Ven a conocerla en persona sin compromiso. Comenta "${kw}" o toca el enlace para recibir el horario exacto y reservar tu espacio.`,
        };
      case "listing_price_drop":
        return {
          title: `Baja de Precio - ${address}`,
          ctaText: `Comenta "${kw}" para ver el nuevo precio`,
          script: `¡Atención compradores en ${area}! Acabamos de bajar el precio en ${address}. Ahora en ${price}, con ${specs}. Las oportunidades así no duran mucho en este mercado. Comenta "${kw}" o toca el enlace en mi perfil para ver todos los detalles antes de que se venda.`,
        };
      case "listing_just_sold":
        return {
          title: `Vendida en ${area} - ${address}`,
          ctaText: `Comenta "${kw}" para conocer el valor estimado de tu casa`,
          script: `¡Otra casa vendida en ${area}! Acabamos de cerrar ${address} y todavía hay compradores buscando en tu vecindario. Si tienes curiosidad por saber cuánto vale tu propiedad hoy, comenta "${kw}" o toca el enlace para recibir un estimado gratuito y sin compromiso.`,
        };
      case "what_money_buys":
        return {
          title: `Qué Compra Tu Dinero en ${area}`,
          ctaText: `Comenta "${kw}" para recibir la lista actualizada`,
          script: `¿Crees que no puedes comprar casa en ${area}? Mira lo que ${price} — o alrededor de ${payment} estimado — puede conseguirte hoy en día. Hay opciones reales con programas de asistencia disponibles. Comenta "${kw}" o toca el enlace y te envío la lista actual de casas en tu presupuesto.`,
        };
      case "myth_busting":
        return {
          title: `Mito Inmobiliario - ${area}`,
          ctaText: `Comenta "${kw}" para recibir la guía gratuita`,
          script: `Deja de creer que necesitas un veinte por ciento de enganche o crédito perfecto para comprar casa en ${area}. Muchos compradores califican con mucho menos de lo que imaginan y existen programas de ayuda para el pago inicial. Comenta "${kw}" o toca el enlace en mi perfil y te envío los pasos simples para empezar.`,
        };
      case "signed_client_welcome":
        return {
          title: `Bienvenida - ${clientName}`,
          ctaText: "Responde a este mensaje cuando quieras",
          script: `¡Hola ${clientName}! Soy ${agent}, y quiero darte la bienvenida oficial a nuestro equipo. Gracias por confiar en nosotros para tu próximo paso en ${area}. Ya estamos preparando todo para ti. Si tienes cualquier pregunta en cualquier momento, solo responde a este mensaje o llámanos directamente. ¡Vamos a lograrlo juntos!`,
        };
    }
  }

  // English scripts (3-second hook + clear single CTA)
  switch (templateId) {
    case "listing_just_listed":
      return {
        title: `Just Listed - ${address}`,
        ctaText: `Comment "${kw}" or tap the link in bio`,
        script: `Stop scrolling if you are looking for a home in ${area}. Just listed at ${address}, this home features ${specs} for ${price}. Homes with this layout move fast. Comment "${kw}" or tap the link in my bio and I will send you the full photo tour and private showing times.`,
      };
    case "listing_open_house":
      return {
        title: `Open House - ${address}`,
        ctaText: `Comment "${kw}" for times & directions`,
        script: `Want to tour a standout home in ${area} with zero pressure? Join me at our open house ${openDate} at ${address}. It offers ${specs} listed at ${price}. Comment "${kw}" or tap the capture link and I will text you the exact hours and property sheet.`,
      };
    case "listing_price_drop":
      return {
        title: `Price Drop - ${address}`,
        ctaText: `Comment "${kw}" for the updated details`,
        script: `Big price improvement in ${area}! ${address} just dropped to ${price}, giving you ${specs} at a much stronger value. If you have been waiting for the right deal to jump in, comment "${kw}" or tap the link in my bio and I will send the updated breakdown right over.`,
      };
    case "listing_just_sold":
      return {
        title: `Just Sold - ${address}`,
        ctaText: `Comment "${kw}" for your free home value estimate`,
        script: `Another home just sold in ${area}! We just closed ${address}, and buyers are still actively looking in this neighborhood. If you are wondering what your home could sell for in today's market, comment "${kw}" or tap the link for a free estimated value breakdown.`,
      };
    case "what_money_buys":
      return {
        title: `What ${price} Buys in ${area}`,
        ctaText: `Comment "${kw}" for the current list`,
        script: `Think you cannot afford to buy in ${area}? Here is what ${price} — around an estimated ${payment} — actually gets you right now. You have more options than you think, and estimates vary by loan program. Comment "${kw}" or tap the link in my bio and I will send you the current list of homes in your range.`,
      };
    case "myth_busting": {
      const myth = vars.mythTopic || "down_payment";
      if (myth === "credit_score") {
        return {
          title: `Credit Score Myth - ${area}`,
          ctaText: `Comment "${kw}" for the buyer roadmap`,
          script: `You do not need an 800 credit score to buy a home in ${area}. That myth keeps thousands of renters paying someone else's mortgage every year. Several loan programs work with far more flexible credit profiles. Comment "${kw}" or tap the link in my bio and I will send you our simple buyer roadmap.`,
        };
      }
      if (myth === "seller_mistakes") {
        return {
          title: `Top Seller Mistake in ${area}`,
          ctaText: `Comment "${kw}" for your seller prep checklist`,
          script: `The biggest mistake ${area} homeowners make before listing is over-upgrading the wrong rooms while skipping simple pricing strategy. Before you spend a dollar on repairs, know what buyers actually pay extra for. Comment "${kw}" or tap the link for my free seller prep checklist.`,
        };
      }
      if (myth === "after_offer") {
        return {
          title: `What Happens After Offer Accepted`,
          ctaText: `Comment "${kw}" for the step-by-step guide`,
          script: `Your offer just got accepted — now what? Over the next 30 days you move through escrow deposit, home inspection, appraisal, and final underwriting before getting the keys. Want the exact checklist so nothing catches you off guard? Comment "${kw}" or tap the link in my bio.`,
        };
      }
      return {
        title: `Down Payment Myth - ${area}`,
        ctaText: `Comment "${kw}" for low-down-payment options`,
        script: `Stop letting the 20 percent down payment myth hold you back from buying in ${area}. Many first-time and repeat buyers qualify with far less down, plus local assistance programs may help with closing costs. Comment "${kw}" or tap the link in my bio and I will send you the breakdown.`,
      };
    }
    case "signed_client_welcome":
      return {
        title: `Welcome ${clientName} - ${agent}`,
        ctaText: "Reply anytime with questions",
        script: `Hi ${clientName}! This is ${agent}, and I want to officially welcome you aboard. Thank you for trusting our team with your ${area} real estate goals. Next, we will lock in your game plan and keep you updated every step of the way. If you need anything at all, just text or call us directly — we are excited to get started with you!`,
      };
  }
}