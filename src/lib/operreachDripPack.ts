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
      "Buyer 14-day speed sprint (instant email + SMS, lender/payment check, assistant Day 3 call, match/price-drop hooks) followed by weekly KW 8x8 touches. Automated messages speak as the assistant for the agent's team.",
    steps: [
      {
        day: 0,
        channel: "Email",
        delay_label: "Instant (24/7)",
        subject: "Quick list + first steps for buying in {{area}}",
        message:
          "Hi {{first_name}},\n\nThanks for checking out homes in {{area}}. Here's your starting link with current options and first steps:\n\n{{capture_link}}\n\nAre you hoping to move in the next 1–3 months, or mapping things out for later this year? Reply with your ideal monthly budget or bedroom count and I'll send matches that fit.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 0,
        channel: "SMS",
        delay_label: "Instant (Daytime)",
        message:
          "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase}}. Thanks for checking out homes in {{area}} — what drew you to the area?",
      },
      {
        day: 1,
        channel: "SMS",
        delay_label: "Day 1",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Is financing already lined up, or would a quick payment check with {{lender_name}} help?",
      },
      {
        day: 2,
        channel: "Email",
        delay_label: "Day 2",
        subject: "Two costs {{area}} buyers should check before touring",
        message:
          "Hi {{first_name}},\n\nTwo things worth checking on any {{area}} home before you tour:\n1. The full monthly picture — taxes, insurance, and any HOA dues, not just the list price.\n2. Which down-payment options you actually qualify for, so your cash-to-close is clear up front.\n\nReply with your target price range or favorite neighborhood and I'll pull homes that fit.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 3,
        channel: "Call",
        delay_label: "Day 3",
        message:
          "{{assistant_name}} AI follow-up call — confirm {{area}} neighborhoods, timeline, and monthly payment comfort zone.",
      },
      {
        day: 5,
        channel: "SMS",
        delay_label: "Day 5",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. In {{area}}, what matters most — keeping the price down, the right location, or the most space?",
      },
      {
        day: 8,
        channel: "Email",
        delay_label: "Day 8",
        subject: "3 things to check on any {{area}} home before writing an offer",
        message:
          "Hi {{first_name}},\n\nBefore falling in love with countertops in {{area}}, check three numbers that change the real monthly cost: {{insurance_roof_note}}, HVAC age, and {{community_fees_label}}. Two same-priced homes can carry very different monthly costs.\n\nSee a house online you're curious about? Reply with the street address and I'll pull the disclosure & permit history.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 11,
        channel: "SMS",
        delay_label: "Day 11",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Which feature is non-negotiable for you — beds, yard, garage, something else? I'll filter {{area}} homes to that.",
      },
      {
        day: 14,
        channel: "Email",
        delay_label: "Day 14",
        subject: "Your custom {{area}} home shortlist",
        message:
          "Hi {{first_name}},\n\nWhenever the timing feels right to tour homes or run real monthly numbers in {{area}}, your guide and shortlist link is here:\n{{capture_link}}\n\nWant a quick 10-minute gameplan call?\nGrab a time here: {{booking_link}}\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 21,
        channel: "SMS",
        delay_label: "Day 21",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. If the right {{area}} home came along, would you be ready — or need time to line things up first?",
      },
      {
        day: 35,
        channel: "Email",
        delay_label: "Day 35",
        subject: "Updated {{area}} price drops & buying power check",
        message:
          "Hi {{first_name}},\n\nRates and inventory in {{area}} shift every few weeks, so a home that felt out of reach last month can look different today.\n\nCheck current options here: {{capture_link}} — or reply with any address you want researched.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 49,
        channel: "SMS",
        delay_label: "Day 49",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Keep sending occasional {{area}} matches, or check back in a couple months?",
      },
    ],
  },
  {
    slug: "operreach_seller_sprint_8x8",
    title: "Seller 14-Day Sprint + KW 8x8 Cementing",
    trigger_stage: "New Leads",
    target_role: "Seller",
    description:
      "Seller valuation & listing sprint (instant valuation email + SMS, home upgrades check, assistant Day 3 consult call, repair ROI & net-sheet hooks).",
    steps: [
      {
        day: 0,
        channel: "Email",
        delay_label: "Instant (24/7)",
        subject: "Realistic sale range & net proceeds for {{property_address}}",
        message:
          "Hi {{first_name}},\n\nThanks for requesting a value check on {{property_address}}! Automated online estimates miss the details buyers actually pay a premium for — roof/HVAC updates, kitchen/bath finishes, lot position, and nearby pending contracts.\n\nYou can review your live neighborhood valuation tool here: {{capture_link}}\n\nReply with any major updates you've made since owning it, and I'll send a street-level net sheet.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 0,
        channel: "SMS",
        delay_label: "Instant (Daytime)",
        message:
          "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase}}. Thanks for the value request on {{property_address}} — considering selling, or mainly curious what it's worth?",
      },
      {
        day: 1,
        channel: "SMS",
        delay_label: "Day 1",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. On {{property_address}} — roof, kitchen, or flooring updated, or mostly original? It affects the range.",
      },
      {
        day: 3,
        channel: "Call",
        delay_label: "Day 3",
        message:
          "{{assistant_name}} AI seller check-in call — confirm property condition, timeline, and custom net-proceeds report.",
      },
      {
        day: 4,
        channel: "Email",
        delay_label: "Day 4",
        subject: "Before spending $1 on repairs before selling...",
        message:
          "Hi {{first_name}},\n\nA common pre-listing mistake in {{area}}: spending on projects buyers won't pay extra for, while skipping small fixes that help a home show well.\n\nDebating 1 or 2 repairs right now? Reply with what they are and I'll tell you honestly whether to do them or skip them.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 7,
        channel: "SMS",
        delay_label: "Day 7",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. If you sold {{property_address}}, would you buy another place, relocate, or rent for a while?",
      },
      {
        day: 10,
        channel: "Email",
        delay_label: "Day 10",
        subject: "How to sell {{property_address}} without getting stuck between homes",
        message:
          "Hi {{first_name}},\n\nMany sellers hold back because they don't want to be stuck between closings. Post-closing occupancy or contingent timelines can sometimes be negotiated so you move once.\n\nWant to see what you'd walk away with after fees and payoff? Reply NET SHEET.\nOr grab a 10-minute slot here: {{booking_link}}\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 14,
        channel: "SMS",
        delay_label: "Day 14",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Want the recent sold comps near {{property_address}} so you can see where it would land?",
      },
      {
        day: 28,
        channel: "Email",
        delay_label: "Day 28",
        subject: "Recent sold comps near {{property_address}}",
        message:
          "Hi {{first_name}},\n\nSold comps near {{property_address}} shift month by month. Whenever you want an updated equity or net-proceeds check, reply here or check: {{capture_link}}\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 45,
        channel: "SMS",
        delay_label: "Day 45",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. No pressure — has anything changed on {{property_address}}, or still staying put for now?",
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
        subject: "Deals in {{area}} — your buy box?",
        message:
          "Hi {{first_name}},\n\nSo I only send deals worth underwriting in {{area}}, reply with your 4 buy-box basics:\n1. Strategy (long-term rental, flip, or BRRRR)\n2. Target zip codes / areas\n3. Max purchase price\n4. Cash or financing\n\nOr grab a quick 10-minute call here: {{booking_link}}\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 0,
        channel: "SMS",
        delay_label: "Instant (Daytime)",
        message:
          "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase}}. Rentals, flips, or both around {{area}}? I'll only send deals that fit.",
      },
      {
        day: 2,
        channel: "SMS",
        delay_label: "Day 2",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. For {{area}} deals, what matters most — cash flow, appreciation, or a quick flip? And cash or financing?",
      },
      {
        day: 4,
        channel: "Call",
        delay_label: "Day 4",
        message: "{{assistant_name}} AI investor buy-box & funding check-in call.",
      },
      {
        day: 8,
        channel: "Email",
        delay_label: "Day 8",
        subject: "Longer-listed homes in {{area}} worth a second look",
        message:
          "Hi {{first_name}},\n\nHomes that have sat longer in {{area}} are sometimes worth a second look against your buy box — the numbers still have to work. Reply with target zip codes and max price and I'll send the best fits I find.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 14,
        channel: "SMS",
        delay_label: "Day 14",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Still acquiring in {{area}} this quarter, or holding off?",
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
        subject: "No rush at all — watching {{area}} at your pace",
        message:
          "Hi {{first_name}},\n\nZero pressure from our end — planning ahead is the smartest way to buy or sell in {{area}}. I'll send a simple monthly snapshot so you can casually watch prices, rates, and standout listings until the timing is right.\n\nWhenever you want to peek at current numbers, your link is here: {{capture_link}}\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 30,
        channel: "SMS",
        delay_label: "Day 30",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Still watching {{area}} for down the road, or has your timeline moved up?",
      },
      {
        day: 60,
        channel: "Email",
        delay_label: "Day 60",
        subject: "Quick 60-day {{area}} market & price pulse",
        message:
          "Hi {{first_name}},\n\nInventory and sold comps in {{area}} shift month to month. Reply anytime if a neighborhood or street has your eye and I'll pull the latest numbers.\n\n{{capture_link}}\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 90,
        channel: "SMS",
        delay_label: "Day 90",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Could a move in {{area}} happen in the next 3–6 months, or still further out?",
      },
      {
        day: 95,
        channel: "Call",
        delay_label: "Day 95",
        message: "{{assistant_name}} 90-day friendly re-qualification check-in call.",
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
          "Hi {{first_name}},\n\nWe connected a while back about real estate in {{area}}, and I realized I hadn't checked in recently. Have you already made a move, or is buying or selling still on your radar for this year?\n\nReply with a quick update so I know how best to help — and if you already bought or sold, congrats.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 1,
        channel: "SMS",
        delay_label: "Day 1",
        message:
          "Hi {{first_name}}, it's {{assistant_name}} with {{team_phrase}}. Still looking to buy or sell in {{area}} this year, or did plans change?",
      },
      {
        day: 5,
        channel: "Email",
        delay_label: "Day 5",
        subject: "What's changed in {{area}} since we last connected",
        message:
          "Hi {{first_name}},\n\nInventory and prices in {{area}} have shifted since we last connected.\n\nSee where things stand here: {{capture_link}}\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 9,
        channel: "SMS",
        delay_label: "Day 9",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Reply VALUE for a home value report or HOMES for a shortlist — which helps?",
      },
      {
        day: 14,
        channel: "SMS",
        delay_label: "Day 14",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team — last note for a while. When real estate in {{area}} is back on your radar, text this number anytime.",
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
          "Hi {{first_name}},\n\nHope you and the family are doing great! I'm sharing a quick monthly {{area}} real estate pulse with friends and clients so you always have a trusted resource whenever questions about home values, contractors, or neighborhoods come up.\n\nIf you're ever curious what homes on your street are going for, just reply.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 30,
        channel: "SMS",
        delay_label: "Day 30",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Need a local contractor rec or a quick {{area}} equity check? One text away.",
      },
      {
        day: 60,
        channel: "Email",
        delay_label: "Day 60",
        subject: "What homes around {{area}} are doing this month",
        message:
          "Hi {{first_name}},\n\nQuick update: if you want to know what homes around {{area}} are selling for, or what yours might be worth now, reply and I'll pull the numbers.\n\nKnow anyone talking about a move this season? Happy to help them.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 90,
        channel: "SMS",
        delay_label: "Day 90",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. If anyone you know mentions buying or selling in {{area}}, an intro means a lot.",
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
          "Hi {{first_name}},\n\nCongratulations again on closing. Save your closing disclosure somewhere safe, and {{homestead_note}}.\n\nNeed a handyman, locksmith, painter, or lawn pro in {{area}}? Reply and I'll send recommendations.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 30,
        channel: "SMS",
        delay_label: "Day 30",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team — happy 1 month in the new house. How is settling in going?",
      },
      {
        day: 90,
        channel: "SMS",
        delay_label: "Day 90",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Hope the home is treating you well — if a friend mentions buying or selling in {{area}}, sharing our number means a lot.",
      },
      {
        day: 180,
        channel: "Email",
        delay_label: "Day 180",
        subject: "6-month neighborhood equity check in {{area}}",
        message:
          "Hi {{first_name}},\n\nHard to believe it's been 6 months. Reply anytime you'd like to see what nearby {{area}} homes sold for and how your equity is tracking.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 365,
        channel: "SMS",
        delay_label: "1-Year Anniversary",
        message:
          "Happy 1-year home anniversary, {{first_name}}! {{assistant_name}} with {{agent_name}}'s team — reply YES for a quick value update.",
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
          "Hi {{first_name}},\n\nCongratulations again on closing {{property_address}} — it was a pleasure getting you across the finish line! Keep your final settlement statement handy for tax season, and reply anytime if you need another copy.\n\nWishing you the best in this next chapter.\n\n— {{assistant_name}}, {{team_phrase}}",
      },
      {
        day: 30,
        channel: "SMS",
        delay_label: "Day 30",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. Hope the move went smoothly — want numbers on a next property in {{area}}?",
      },
      {
        day: 90,
        channel: "SMS",
        delay_label: "Day 90",
        message:
          "Hey {{first_name}}, {{assistant_name}} with {{agent_name}}'s team. If former neighbors or friends mention selling or buying in {{area}}, an intro means a lot.",
      },
      {
        day: 365,
        channel: "SMS",
        delay_label: "1-Year Anniversary",
        message:
          "Hi {{first_name}}, {{assistant_name}} with {{agent_name}}'s team — a year since {{property_address}} closed. Reach out anytime real estate is back on your radar.",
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
      // Upgrade untouched prebuilt steps that still carry retired copy:
      // hardcoded Florida references, unverified market claims, or
      // agent first-person automated texts. Agent-customized steps without
      // those markers are left alone.
      const curText = curSteps
        .map((st: any) => `${st?.subject || ""} ${st?.message || ""}`)
        .join("\n");
      const hasRetiredCopy =
        /Northeast Florida|Florida insurance|CDD\/HOA|Florida Homestead|off-market opportunities|seller-paid closing|seller credits|serious buyers are still moving|\$15k|it's \{\{agent_name\}\}!|— \{\{agent_name\}\}|closing-cost help|negotiation room|keeping an eye|just browsing\?|What's your max price|neighborhoods do you like best/i.test(
          curText
        );
      const needsStepUpgrade =
        !curSteps[0]?.delay_label ||
        hasRetiredCopy ||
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