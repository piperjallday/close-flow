export interface PrebuiltWorkflowStep {
  day: number;
  channel: "SMS" | "Email" | "Call";
  subject?: string;
  delay_label?: string;
  message: string;
  requireBooking?: boolean;
}

export interface PrebuiltWorkflowTemplate {
  slug: string;
  title: string;
  trigger_stage: string;
  target_role: string;
  description: string;
  requiresBookingUrl?: boolean;
  steps: PrebuiltWorkflowStep[];
}

export const OPERREACH_PREBUILT_WORKFLOWS: PrebuiltWorkflowTemplate[] = [
  {
    slug: "operreach_buyer_sprint_8x8",
    title: "Buyer 14-Day Sprint + KW 8x8 Cementing",
    trigger_stage: "New Leads",
    target_role: "Buyer",
    requiresBookingUrl: false,
    description:
      "High-converting Buyer 14-day speed sprint (instant email + SMS, lender/payment check, Alex Day 3 call, off-market/price-drop hooks) followed by weekly KW 8x8 touches.",
    steps: [
      {
        day: 0,
        channel: "Email",
        delay_label: "Instant (24/7)",
        subject: "Quick list + first steps for buying in {{area}}",
        message:
          "Hi {{first_name}},\n\nThanks for checking out homes in {{area}}! I put together a quick breakdown of current price drops, seller closing-cost credits, and what true monthly payments look like right now:\n\n{{capture_link}}\n\nAre you hoping to make a move in the next 1–3 months, or mapping things out for later this year? Hit reply with your ideal monthly budget or bedroom count and I'll send you the best matches.\n\n— {{agent_name}}",
      },
      {
        day: 0,
        channel: "SMS",
        delay_label: "Instant (Daytime)",
        message:
          "Hi {{first_name}}, it's {{agent_name}}! Thanks for checking out homes in {{area}}. Are you hoping to move in the next few months, or just browsing for now?",
      },
      {
        day: 1,
        channel: "SMS",
        delay_label: "Day 1",
        message:
          "Quick question {{first_name}} — are you paying cash, already pre-approved, or would a 5-minute payment & seller-credit check with {{lender_name}} be helpful?",
      },
      {
        day: 2,
        channel: "Email",
        delay_label: "Day 2",
        subject: "How {{area}} buyers are cutting $8k-$15k off closing costs",
        message:
          "Hi {{first_name}},\n\nTwo quick things most online portals don't show you in {{area}}:\n1. Which sellers are quietly offering $8,000–$15,000 toward buyer closing costs or rate buydowns.\n2. Low-down-payment options (3%–3.5% down) that keep cash in your pocket.\n\nReply with your target price range or favorite neighborhood and I'll pull the top 3 homes offering buyer incentives right now.\n\n— {{agent_name}}",
      },
      {
        day: 3,
        channel: "Call",
        delay_label: "Day 3",
        message:
          "Alex AI follow-up call — confirm {{area}} neighborhoods, timeline, and monthly payment comfort zone.",
      },
      {
        day: 5,
        channel: "SMS",
        delay_label: "Day 5",
        message:
          "Hey {{first_name}}, a couple of price reductions and off-market opportunities just popped up around {{area}}. What's your max price so I only text you ones worth seeing?",
      },
      {
        day: 8,
        channel: "Email",
        delay_label: "Day 8",
        subject: "3 things to check on any {{area}} home before writing an offer",
        message:
          "Hi {{first_name}},\n\nBefore falling in love with countertops in {{area}}, we always check three numbers that protect your wallet: roof age (for Florida insurance), HVAC age, and CDD/HOA fees — two same-priced homes can differ by $350+/mo!\n\nSee a house online you're curious about? Reply with the street address and I'll pull the full disclosure & permit history for you.\n\n— {{agent_name}}",
      },
      {
        day: 11,
        channel: "SMS",
        delay_label: "Day 11",
        message:
          "{{first_name}}, are there 1 or 2 neighborhoods in {{area}} you like best? Happy to set up clean price-drop alerts with zero spam.",
      },
      {
        day: 14,
        channel: "Email",
        delay_label: "Day 14",
        subject: "Your custom {{area}} home shortlist",
        message:
          "Hi {{first_name}},\n\nWhenever the timing feels right to tour homes or run real monthly numbers in {{area}}, your guide and shortlist link is always updated here:\n{{capture_link}}\n\nWant to hop on a quick 10-minute gameplan call? Grab a time here anytime: {{booking_link}}\n\n— {{agent_name}}",
      },
      {
        day: 21,
        channel: "SMS",
        delay_label: "Day 21",
        message:
          "Hi {{first_name}}, fresh inventory and seller credits hit {{area}} this week. Still eyeing a move this year, or holding tight for now?",
      },
      {
        day: 35,
        channel: "Email",
        delay_label: "Day 35",
        subject: "Updated {{area}} price drops & buying power check",
        message:
          "Hi {{first_name}},\n\nRates, seller incentives, and inventory in {{area}} shift every few weeks — meaning homes that felt out of reach last month can pencil out very differently today.\n\nCheck updated local options here: {{capture_link}} — or reply with any address you want me to research!\n\n— {{agent_name}}",
      },
      {
        day: 49,
        channel: "SMS",
        delay_label: "Day 49",
        message:
          "Hey {{first_name}}, checking in from {{agent_name}}'s team — want me to keep sending occasional {{area}} deals your way, or check back in a couple months?",
      },
    ],
  },
  {
    slug: "operreach_seller_sprint_8x8",
    title: "Seller 14-Day Sprint + KW 8x8 Cementing",
    trigger_stage: "New Leads",
    target_role: "Seller",
    description:
      "High-converting Seller valuation & listing sprint (instant valuation email + SMS, home upgrades check, Alex Day 3 consult call, repair ROI & net-sheet hooks).",
    steps: [
      {
        day: 0,
        channel: "Email",
        delay_label: "Instant (24/7)",
        subject: "Realistic sale range & net proceeds for {{property_address}}",
        message:
          "Hi {{first_name}},\n\nThanks for requesting a value check on {{property_address}}! Automated online estimates miss the details buyers actually pay a premium for — roof/HVAC updates, kitchen/bath finishes, lot position, and nearby pending contracts.\n\nYou can review your live neighborhood valuation tool here: {{capture_link}}\n\nReply and let me know any major updates you've made since owning it, and I'll send you a sharp street-level net sheet.\n\n— {{agent_name}}",
      },
      {
        day: 0,
        channel: "SMS",
        delay_label: "Instant (Daytime)",
        message:
          "Hi {{first_name}}, it's {{agent_name}}! Saw your valuation request for {{property_address}}. Are you thinking about selling in the next few months, or just checking your current equity?",
      },
      {
        day: 1,
        channel: "SMS",
        delay_label: "Day 1",
        message:
          "Quick question on {{property_address}}, {{first_name}} — have you updated the roof, kitchen, or flooring, or is it mostly original? That alone can swing your price range by $15k–$30k.",
      },
      {
        day: 3,
        channel: "Call",
        delay_label: "Day 3",
        message:
          "Alex AI seller check-in call — confirm property condition, timeline, and custom net-proceeds report.",
      },
      {
        day: 4,
        channel: "Email",
        delay_label: "Day 4",
        subject: "Before spending $1 on repairs before selling...",
        message:
          "Hi {{first_name}},\n\nOne of the biggest mistakes homeowners in {{area}} make is spending $10k+ on pre-listing projects buyers won't pay extra for — while skipping two $300 touch-ups that add real appraisal value.\n\nAre there 1 or 2 repairs you're debating right now? Reply and tell me what they are — I'll tell you honestly whether to do them or skip them.\n\n— {{agent_name}}",
      },
      {
        day: 7,
        channel: "SMS",
        delay_label: "Day 7",
        message:
          "{{first_name}}, if the numbers made sense on {{property_address}}, do you already know where you'd move next, or would lining up the next house come first?",
      },
      {
        day: 10,
        channel: "Email",
        delay_label: "Day 10",
        subject: "How to sell {{property_address}} without getting stuck between homes",
        message:
          "Hi {{first_name}},\n\nMost sellers hold back because they don't want to be homeless between closings. Today we regularly negotiate post-closing occupancy or contingent timelines so you move once, smoothly.\n\nWant to see what you'd actually walk away with after all fees and payoff? Grab a 10-minute slot here: {{booking_link}} (or just reply NET SHEET).\n\n— {{agent_name}}",
      },
      {
        day: 14,
        channel: "SMS",
        delay_label: "Day 14",
        message:
          "Hi {{first_name}}, a couple of nearby homes around {{area}} updated prices this week. Want me to text you monthly sold comps near {{property_address}} so you can track your equity?",
      },
      {
        day: 28,
        channel: "Email",
        delay_label: "Day 28",
        subject: "Recent sold comps near {{property_address}}",
        message:
          "Hi {{first_name}},\n\nBuyer demand for well-priced homes in {{area}} continues to shift neighborhood comps month by month. Whenever you want an updated equity or net-proceeds check on {{property_address}}, reply right here or check: {{capture_link}}\n\n— {{agent_name}}",
      },
      {
        day: 45,
        channel: "SMS",
        delay_label: "Day 45",
        message:
          "Hey {{first_name}}, quick check-in from {{agent_name}} — still thinking about making a move from {{property_address}} this year, or staying put for now?",
      },
    ],
  },
  {
    slug: "operreach_investor_sprint",
    title: "Investor 14-Day Buy-Box Sprint + Deal Nurture",
    trigger_stage: "New Leads",
    target_role: "Investor",
    description:
      "Fast buy-box qualification (strategy, target zips, max price, cash vs. financing) for real estate investors.",
    steps: [
      {
        day: 0,
        channel: "Email",
        delay_label: "Instant (24/7)",
        subject: "Off-market & price-drop deals in {{area}} — your buy box?",
        message:
          "Hi {{first_name}},\n\nSo I only send deals worth underwriting in {{area}}, reply with your 4 buy-box basics:\n1. Strategy (Long-term rental, flip, or BRRRR)\n2. Target zip codes / areas\n3. Max purchase price\n4. Cash or financing\n\nOr grab a quick 10-minute call here: {{booking_link}}\n\n— {{agent_name}}",
      },
      {
        day: 0,
        channel: "SMS",
        delay_label: "Instant (Daytime)",
        message:
          "Hi {{first_name}}, it's {{agent_name}}! So I only send deals that pencil out: are you looking for rentals, flips, or both around {{area}}?",
      },
      {
        day: 2,
        channel: "SMS",
        delay_label: "Day 2",
        message:
          "{{first_name}}, what's your target price cap around {{area}}, and are you buying cash or financing? I'll flag motivated price drops that fit.",
      },
      {
        day: 4,
        channel: "Call",
        delay_label: "Day 4",
        message: "Alex AI investor buy-box & funding check-in call.",
      },
      {
        day: 8,
        channel: "Email",
        delay_label: "Day 8",
        subject: "Stale-listing & motivated-seller opportunities in {{area}}",
        message:
          "Hi {{first_name}},\n\nSome of the cleanest investor spreads in {{area}} right now are coming from 45+ DOM listings where sellers are ready to negotiate price and credits. Reply with your target zip codes and max price and I'll send the best 3 on the board today.\n\n— {{agent_name}}",
      },
      {
        day: 14,
        channel: "SMS",
        delay_label: "Day 14",
        message:
          "Hey {{first_name}}, still actively acquiring around {{area}} this quarter, or holding off for now?",
      },
    ],
  },
  {
    slug: "operreach_kw_36_touch_monthly",
    title: "KW 36-Touch (30-Day Smart Check-In — Just Looking / Long-Term)",
    trigger_stage: "Long-Term Nurture",
    target_role: "All",
    description:
      "Low-pressure 30-day cadence for 'just browsing' and 6–12+ month prospects (kickoff confirmation email + 30/60/90-day smart market touches).",
    steps: [
      {
        day: 1,
        channel: "Email",
        delay_label: "Day 1",
        subject: "No rush at all — keeping an eye on {{area}} for you",
        message:
          "Hi {{first_name}},\n\nZero pressure from our end — planning ahead is the smartest way to buy or sell in {{area}}. I'll send a simple monthly snapshot so you can casually watch prices, rates, and standout listings until the timing is right.\n\nWhenever you want to peek at current numbers, your link is always here: {{capture_link}}\n\n— {{agent_name}}",
      },
      {
        day: 30,
        channel: "SMS",
        delay_label: "Day 30",
        message:
          "Hi {{first_name}}, friendly monthly check-in from {{agent_name}}! Still casually watching {{area}} for down the road, or have any timeline plans moved up?",
      },
      {
        day: 60,
        channel: "Email",
        delay_label: "Day 60",
        subject: "Quick 60-day {{area}} market & price pulse",
        message:
          "Hi {{first_name}},\n\nInventory, seller closing-cost credits, and sold comps in {{area}} shifted again this month. Reply anytime if a specific neighborhood or street has your eye and I'll pull the latest numbers for you!\n\n{{capture_link}}\n\n— {{agent_name}}",
      },
      {
        day: 90,
        channel: "SMS",
        delay_label: "Day 90",
        message:
          "Hey {{first_name}}, quarterly check-in from {{agent_name}} — are you thinking a move in {{area}} might happen in the next 3–6 months now, or still further out?",
      },
      {
        day: 95,
        channel: "Call",
        delay_label: "Day 95",
        message: "Alex 90-day friendly re-qualification check-in call.",
      },
    ],
  },
  {
    slug: "operreach_old_lead_revival",
    title: "Old-Lead Revival (14-Day Re-Engagement)",
    trigger_stage: "Contacted",
    target_role: "Revival (45+ Days Inactive)",
    description:
      "High-reply 14-day revival sequence for imported CSV leads and older contacts who haven't replied in 45+ days.",
    steps: [
      {
        day: 0,
        channel: "Email",
        delay_label: "Instant (24/7)",
        subject: "Are you still thinking about a move in {{area}}?",
        message:
          "Hi {{first_name}},\n\nWe connected a while back about real estate in {{area}}, and I realized I hadn't checked in recently. Have you already made a move, or is buying or selling still on your radar for this year?\n\nHit reply with a quick update so I know how best to help (and if you already bought or sold, congrats!).\n\n— {{agent_name}}",
      },
      {
        day: 1,
        channel: "SMS",
        delay_label: "Day 1",
        message:
          "Hi {{first_name}}, it's {{agent_name}} — quick question: are you still looking to buy or sell a home in {{area}} this year, or did your plans change?",
      },
      {
        day: 5,
        channel: "Email",
        delay_label: "Day 5",
        subject: "What's changed in {{area}} since we last connected",
        message:
          "Hi {{first_name}},\n\nA lot has changed in {{area}} over the past few months — more inventory choices, seller-paid closing cost credits for buyers, and updated equity benchmarks for homeowners.\n\nSee where things stand right now here: {{capture_link}}\n\n— {{agent_name}}",
      },
      {
        day: 9,
        channel: "SMS",
        delay_label: "Day 9",
        message:
          "Hey {{first_name}}, want me to send over an updated {{area}} home value report or a shortlist of recent price drops? Just reply VALUE or HOMES and I'll text it over!",
      },
      {
        day: 14,
        channel: "SMS",
        delay_label: "Day 14",
        message:
          "Hi {{first_name}}, last quick note from me for a while — whenever real estate in {{area}} comes back on your radar, feel free to text this number anytime! — {{agent_name}}",
      },
    ],
  },
  {
    slug: "operreach_sphere_nurture",
    title: "Sphere of Influence Monthly Value & Referral Track",
    trigger_stage: "Sphere",
    target_role: "Sphere / Past Contacts",
    description:
      "Prompt kickoff + true 30-day warm relationship & referral touches for friends, sphere, and referral partners.",
    steps: [
      {
        day: 1,
        channel: "Email",
        delay_label: "Day 1",
        subject: "Quick {{area}} market pulse + always in your corner",
        message:
          "Hi {{first_name}},\n\nHope you and the family are doing great! I'm sharing a quick monthly {{area}} real estate pulse with friends and clients so you always have a trusted resource whenever questions about home values, contractors, or neighborhoods come up.\n\nIf you're ever curious what homes on your street are going for right now, just hit reply!\n\n— {{agent_name}}",
      },
      {
        day: 30,
        channel: "SMS",
        delay_label: "Day 30",
        message:
          "Hey {{first_name}}, hope all is well! Quick note from {{agent_name}} — if you ever need a trusted local contractor recommendation or a quick home equity check in {{area}}, I'm always one text away.",
      },
      {
        day: 60,
        channel: "Email",
        delay_label: "Day 60",
        subject: "What homes around {{area}} are doing this month",
        message:
          "Hi {{first_name}},\n\nQuick 60-second update: well-prepped homes in {{area}} are still holding strong equity, while buyers have more negotiating room on closing costs than last year.\n\nKnow anyone talking about making a move this season? Feel free to connect us anytime — I'll take VIP care of them!\n\n— {{agent_name}}",
      },
      {
        day: 90,
        channel: "SMS",
        delay_label: "Day 90",
        message:
          "Hi {{first_name}}, hope you're having a great week! If anyone in your circle mentions buying or selling around {{area}}, I'd be grateful for the intro and will take awesome care of them. — {{agent_name}}",
      },
    ],
  },
  {
    slug: "operreach_past_buyer_sphere",
    title: "Past-Buyer Post-Close & Referral Nurture",
    trigger_stage: "Closed Deals",
    target_role: "Past Buyer",
    description:
      "Dedicated post-close track for buyers (settling-in check, contractor/homestead reminder, equity updates, and home anniversary).",
    steps: [
      {
        day: 3,
        channel: "Email",
        delay_label: "Day 3 Post-Close",
        subject: "Congrats again on the new home + helpful next steps!",
        message:
          "Hi {{first_name}},\n\nCongratulations again on closing! Don't forget to save your closing disclosure in a safe spot (and file for your Florida Homestead Exemption if this is your primary residence!).\n\nNeed a trusted handyman, locksmith, painter, or lawn pro in {{area}}? Just reply and I'll send my vetted list.\n\n— {{agent_name}}",
      },
      {
        day: 30,
        channel: "SMS",
        delay_label: "Day 30",
        message:
          "Hey {{first_name}}, happy 1 month in the new house! How is settling in going? Let me know if you need any local contractor recs! — {{agent_name}}",
      },
      {
        day: 90,
        channel: "SMS",
        delay_label: "Day 90",
        message:
          "Hi {{first_name}}, hope the home is treating you great! Quick favor — if a friend or coworker mentions buying or selling in {{area}}, I'd be honored if you shared my number. — {{agent_name}}",
      },
      {
        day: 180,
        channel: "Email",
        delay_label: "Day 180",
        subject: "6-month neighborhood equity check in {{area}}",
        message:
          "Hi {{first_name}},\n\nHard to believe it's been 6 months! A few homes in {{area}} closed recently — reply anytime you'd like to see what neighbors sold for and how your home's equity is tracking.\n\n— {{agent_name}}",
      },
      {
        day: 365,
        channel: "SMS",
        delay_label: "1-Year Anniversary",
        message:
          "Happy 1-year home anniversary, {{first_name}}! Curious what your place is worth today compared to when you bought? Reply YES and I'll text over a quick update! — {{agent_name}}",
      },
    ],
  },
  {
    slug: "operreach_past_seller_sphere",
    title: "Past-Seller Post-Close & Referral Nurture",
    trigger_stage: "Closed Deals",
    target_role: "Past Seller",
    description:
      "Dedicated post-close track for sellers (smooth-move check-in, tax closing statement reminder, next-purchase support, and referral touch).",
    steps: [
      {
        day: 3,
        channel: "Email",
        delay_label: "Day 3 Post-Close",
        subject: "Congrats on the sale of {{property_address}}!",
        message:
          "Hi {{first_name}},\n\nCongratulations again on closing {{property_address}} — it was a pleasure getting you across the finish line! Keep your final settlement statement handy for tax season, and reply anytime if you need another copy.\n\nWishing you the very best in this next chapter!\n\n— {{agent_name}}",
      },
      {
        day: 30,
        channel: "SMS",
        delay_label: "Day 30",
        message:
          "Hi {{first_name}}, hope the move went smoothly! If you ever want numbers on a property you're eyeing next or need anything in {{area}}, I'm one text away. — {{agent_name}}",
      },
      {
        day: 90,
        channel: "SMS",
        delay_label: "Day 90",
        message:
          "Hey {{first_name}}, hope the new chapter is treating you great! Quick favor: if any former neighbors or friends mention selling or buying in {{area}}, I'd be grateful for the intro. — {{agent_name}}",
      },
      {
        day: 365,
        channel: "SMS",
        delay_label: "1-Year Anniversary",
        message:
          "Hi {{first_name}}, can you believe it's been a year since we closed {{property_address}}? Hope everything is going great — reach out anytime real estate is back on your radar! — {{agent_name}}",
      },
    ],
  },
];

const LEGACY_DUPLICATE_TITLES = new Set([
  "new buyer 5-day speed-to-lead",
  "nurture",
  "nurture campaign",
  "closed deal review & referral check-in",
  "showing confirmation & agreement prep",
  "property alert",
  "lead follow-up",
  "new app workflow",
  "review request",
]);

export async function ensureOperReachDripPackInstalled(params: {
  supabase: any;
  tenant: any;
}): Promise<{ installed: number; status: "Active" | "Draft"; missingSetup: string[] }> {
  const { supabase, tenant } = params;
  if (!tenant?.id) return { installed: 0, status: "Draft", missingSetup: ["tenant"] };

  const missingSetup: string[] = [];
  if (
    !tenant.twilio_phone_number &&
    !tenant.mainline_phone_number &&
    !process.env.TWILIO_PHONE_NUMBER
  ) {
    missingSetup.push("Dedicated SMS/Voice Phone Line");
  }

  const targetStatus: "Active" | "Draft" =
    missingSetup.length === 0 ? "Active" : "Draft";

  const [{ data: existing }, { data: activeEnrolls }] = await Promise.all([
    supabase
      .from("workflows")
      .select("id, title, steps, trigger_stage, status")
      .eq("tenant_id", tenant.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("workflow_enrollments")
      .select("workflow_id")
      .eq("tenant_id", tenant.id),
  ]);

  const enrolledWfIds = new Set(
    (activeEnrolls || []).map((e: any) => String(e.workflow_id))
  );

  // 1. Clean up duplicate exact-title rows & empty legacy duplicates that have 0 enrollments
  const seenTitles = new Map<string, any>();
  const duplicateIdsToDelete: string[] = [];

  for (const row of existing || []) {
    const key = String(row.title || "").trim().toLowerCase();
    if (LEGACY_DUPLICATE_TITLES.has(key) && !enrolledWfIds.has(String(row.id))) {
      duplicateIdsToDelete.push(row.id);
      continue;
    }
    if (seenTitles.has(key)) {
      const keeper = seenTitles.get(key);
      if (!enrolledWfIds.has(String(row.id))) {
        duplicateIdsToDelete.push(row.id);
      } else if (!enrolledWfIds.has(String(keeper.id))) {
        duplicateIdsToDelete.push(keeper.id);
        seenTitles.set(key, row);
      }
    } else {
      seenTitles.set(key, row);
    }
  }

  if (duplicateIdsToDelete.length > 0) {
    await supabase.from("workflows").delete().in("id", duplicateIdsToDelete);
  }

  // 2. Insert missing official workflows OR upgrade untouched legacy step arrays (like the old 2-step Day 14/75 Sphere track)
  const toInsert: any[] = [];
  for (const tpl of OPERREACH_PREBUILT_WORKFLOWS) {
    const match = seenTitles.get(tpl.title.toLowerCase());
    if (!match) {
      toInsert.push({
        tenant_id: tenant.id,
        title: tpl.title,
        trigger_stage: tpl.trigger_stage,
        subtext: `${tpl.target_role} • ${tpl.description}`,
        status: targetStatus,
        steps: tpl.steps,
      });
    } else {
      const curSteps = Array.isArray(match.steps) ? match.steps : [];
      const needsStepUpgrade =
        !curSteps[0]?.delay_label ||
        (tpl.slug === "operreach_sphere_nurture" && curSteps.length <= 2);
      if (needsStepUpgrade) {
        await supabase
          .from("workflows")
          .update({
            trigger_stage: tpl.trigger_stage,
            subtext: `${tpl.target_role} • ${tpl.description}`,
            steps: tpl.steps,
          })
          .eq("id", match.id);
      }
    }
  }

  if (toInsert.length > 0) {
    await supabase.from("workflows").insert(toInsert);
  }

  return { installed: toInsert.length, status: targetStatus, missingSetup };
}