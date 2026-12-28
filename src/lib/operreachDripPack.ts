export interface PrebuiltWorkflowStep {
  day: number;
  channel: "SMS" | "Email" | "Call";
  subject?: string;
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
      "Pre-built Buyer 14-day conversion sprint with Alex Day 0/3/14 calls, Connected Gmail + SMS value drops, followed by KW 8x8 weekly touches.",
    steps: [
      {
        day: 0,
        channel: "SMS",
        message:
          "Hi {{first_name}}, thanks for reaching out about buying in {{area}}. Quick question so I send the right info: are you hoping to buy in the next few months, or still in the planning stage?",
      },
      {
        day: 0,
        channel: "Email",
        subject: "Your first steps to buying in {{area}}",
        message:
          "Hi {{first_name}},\n\nThanks for your interest in buying a home in {{area}}. Before you tour anything, the smartest first step is knowing what monthly payment fits your life — list price is only part of it once taxes, insurance, and down payment are factored in.\n\nHere are your first steps: {{capture_link}}\n\nWant me to walk through it with you on a quick call? Grab a time anytime here: {{booking_link}}\n\nNo pressure, just answers.\n— {{agent_name}}",
      },
      {
        day: 1,
        channel: "SMS",
        message:
          "{{first_name}}, are you already pre-approved, or would an intro to {{lender_name}} help you see where you stand? Either way is fine.",
      },
      {
        day: 2,
        channel: "Email",
        subject: "You may not need 20% down in {{area}}",
        message:
          "Hi {{first_name}},\n\nA lot of buyers in {{area}} assume they need perfect credit and a 20% down payment. Many are closer than they think — and the ones who aren't just need a clear plan to get there.\n\nReply and tell me: what's your biggest question about buying right now?\n\n— {{agent_name}}",
      },
      {
        day: 3,
        channel: "Call",
        message:
          "Alex outbound qualification call #2 — confirm timeline, {{area}} criteria, and payment comfort.",
      },
      {
        day: 5,
        channel: "SMS",
        message:
          "{{first_name}}, want me to send you homes in {{area}} that fit your payment range as they come up? Just reply YES and I'll set it up.",
      },
      {
        day: 7,
        channel: "Email",
        subject: "3 mistakes that cost {{area}} buyers money",
        message:
          "Hi {{first_name}},\n\nQuick heads-up on three things that trip up buyers in {{area}}: touring before knowing your monthly comfort zone, waiting on pre-approval until after falling in love with a home, and waiting for a 'perfect' headline that never announces itself.\n\nWant a simple checklist to avoid all three? Reply CHECKLIST and I'll send it over.\n\n— {{agent_name}}",
      },
      {
        day: 10,
        channel: "SMS",
        message:
          "{{first_name}}, want me to keep sending options in {{area}}, or pause for now? Either answer is fine — I just don't want to send things you don't need.",
      },
      {
        day: 14,
        channel: "Email",
        subject: "Should I keep your {{area}} home search open?",
        message:
          "Hi {{first_name}},\n\nI haven't heard back, so I'll assume the timing isn't right yet. I'll check in occasionally with useful updates for {{area}} — and whenever you're ready, your first steps are right here: {{capture_link}}\n\nIf your timeline has changed, just reply and let me know.\n\n— {{agent_name}}",
      },
      // KW 8x8 Weekly Cementing Phase (Weeks 3 through 8)
      {
        day: 21,
        channel: "Email",
        subject: "What's happening in {{area}} this week",
        message:
          "Hi {{first_name}}, quick {{area}} snapshot: fresh listings and seller closing-cost credits are creating real openings for prepared buyers. Reply anytime if a home catches your eye and I'll pull the full history. — {{agent_name}}",
      },
      {
        day: 28,
        channel: "SMS",
        message:
          "Hi {{first_name}}, a few new homes & price reductions hit {{area}} this week. Want me to text over the ones that fit your range?",
      },
      {
        day: 35,
        channel: "Email",
        subject: "Has your monthly payment picture shifted?",
        message:
          "Hi {{first_name}}, rates, seller credits, and price adjustments move every month — meaning a home in {{area}} that felt out of reach may fit differently today. Want an updated breakdown? {{capture_link}} — {{agent_name}}",
      },
      {
        day: 42,
        channel: "SMS",
        message:
          "Hi {{first_name}}, quick check-in from {{agent_name}}'s team: still thinking about buying in {{area}} down the road, or has the plan changed?",
      },
      {
        day: 49,
        channel: "Email",
        subject: "One thing to check before touring homes in {{area}}",
        message:
          "Hi {{first_name}}, quick tip before touring in {{area}}: always check roof age, HVAC age, and CDD/HOA fees alongside the list price — two identically priced homes can differ by $350+/mo in true payment. Reply anytime if you want me to run numbers on an address! — {{agent_name}}",
      },
      {
        day: 56,
        channel: "Call",
        message: "Alex KW 8x8 Week-8 relationship check-in call.",
      },
    ],
  },
  {
    slug: "operreach_seller_sprint_8x8",
    title: "Seller 14-Day Sprint + KW 8x8 Cementing",
    trigger_stage: "New Leads",
    target_role: "Seller",
    description:
      "Pre-built Seller 14-day valuation & listing sprint with Alex calls, repair ROI emails, and KW 8x8 weekly neighborhood comp touches.",
    steps: [
      {
        day: 0,
        channel: "SMS",
        message:
          "Hi {{first_name}}, thanks for reaching out about selling {{property_address}}. Quick question: are you thinking of selling in the next few months, or just exploring what it could sell for right now?",
      },
      {
        day: 0,
        channel: "Email",
        subject: "What {{property_address}} could realistically sell for",
        message:
          "Hi {{first_name}},\n\nThanks for reaching out about {{property_address}}. One caution before relying on automated online estimates: algorithms haven't walked through your home. Condition, upgrades, and recent nearby pendings can move the realistic range significantly.\n\nYour first steps to an accurate price picture: {{capture_link}}\n\nWant to talk numbers directly? Grab a quick slot here: {{booking_link}}\n\nNo pressure, just a clear plan.\n— {{agent_name}}",
      },
      {
        day: 1,
        channel: "SMS",
        message:
          "{{first_name}}, have you done any updates to {{property_address}} recently, or is it mostly original? That one detail shifts the pricing range more than most owners expect.",
      },
      {
        day: 2,
        channel: "Email",
        subject: "Before you spend money fixing things up",
        message:
          "Hi {{first_name}},\n\nSellers in {{area}} often spend thousands on projects buyers don't pay extra for — and skip the small items buyers notice in the first 30 seconds.\n\nReply and tell me: is there a repair or update you've been debating because you aren't sure it'll pay off?\n\n— {{agent_name}}",
      },
      {
        day: 3,
        channel: "Call",
        message: "Alex outbound seller consult check-in call #2.",
      },
      {
        day: 5,
        channel: "SMS",
        message:
          "{{first_name}}, when you do sell, do you already know where you're headed next, or is that part still open? It changes how we time everything.",
      },
      {
        day: 7,
        channel: "Email",
        subject: "Sell first or buy first?",
        message:
          "Hi {{first_name}},\n\nThe #1 thing holding homeowners back is worrying about having nowhere to go between closings. With the right timeline and occupancy terms, your sale and next move can line up cleanly.\n\nWant me to map out what that could look like for you? Reply PLAN and I'll send the first steps.\n\n— {{agent_name}}",
      },
      {
        day: 10,
        channel: "SMS",
        message:
          "{{first_name}}, want me to keep you posted on what homes near {{property_address}} are selling for, or pause for now? Either is completely fine.",
      },
      {
        day: 14,
        channel: "Email",
        subject: "Keeping an eye on sales near {{property_address}}",
        message:
          "Hi {{first_name}},\n\nI haven't heard back, so I'll assume the timing isn't right yet. I'll send occasional sold-comp updates near {{property_address}} so you always know where your equity stands.\n\nIf plans shift — even 'sometime next year' — just reply and I'll pace updates around your timeline.\n\n— {{agent_name}}",
      },
      // KW 8x8 Weekly Cementing Phase
      {
        day: 21,
        channel: "Email",
        subject: "What sold near {{property_address}} recently",
        message:
          "Hi {{first_name}}, a few homes around {{area}} closed recently, and buyer demand on move-in-ready homes remains steady. Reply anytime you'd like the exact sold prices and how {{property_address}} compares. — {{agent_name}}",
      },
      {
        day: 28,
        channel: "SMS",
        message:
          "Hi {{first_name}}, a home in {{area}} just closed — want me to text over what it went for and what it means for {{property_address}}?",
      },
      {
        day: 42,
        channel: "Email",
        subject: "Your home's range may have shifted",
        message:
          "Hi {{first_name}}, neighborhood inventory and buyer incentives in {{area}} shift month to month. Whenever you want a fresh net-proceeds estimate, check here or reply directly: {{capture_link}} — {{agent_name}}",
      },
      {
        day: 56,
        channel: "SMS",
        message:
          "Hi {{first_name}}, quick check-in from {{agent_name}}: still thinking about selling {{property_address}} down the road, or staying put for a while?",
      },
    ],
  },
  {
    slug: "operreach_investor_sprint",
    title: "Investor 14-Day Buy-Box Sprint + Deal Nurture",
    trigger_stage: "New Leads",
    target_role: "Investor",
    description:
      "Criteria-first investor sprint collecting strategy, target zips, price cap, and funding without guaranteed return claims.",
    steps: [
      {
        day: 0,
        channel: "SMS",
        message:
          "Hi {{first_name}}, thanks for reaching out. So I only send deals that fit: are you looking for rentals, flips, or both — and in which areas?",
      },
      {
        day: 0,
        channel: "Email",
        subject: "Deals in {{area}} that match your buy box",
        message:
          "Hi {{first_name}},\n\nTo send opportunities worth opening, send over your 4 buy-box basics: strategy (rental/flip), target areas, price cap, and funding (cash or financing).\n\nReply with those four items or grab a quick call here: {{booking_link}}\n\n— {{agent_name}}",
      },
      {
        day: 1,
        channel: "SMS",
        message:
          "{{first_name}}, what's your target purchase price cap around {{area}}? That lets me filter out the noise right away.",
      },
      {
        day: 3,
        channel: "Call",
        message: "Alex outbound investor buy-box & funding check-in call.",
      },
      {
        day: 5,
        channel: "SMS",
        message:
          "{{first_name}}, are you acquiring with cash, financing, or a mix? It changes which motivated-seller and price-drop opportunities make sense to flag.",
      },
      {
        day: 7,
        channel: "Email",
        subject: "Price-drop and motivated-seller alerts in {{area}}",
        message:
          "Hi {{first_name}},\n\nSome of the strongest numbers in {{area}} come from stale listings and price reductions rather than day-one retail listings. Reply ALERTS with your buy box and I'll turn them on.\n\n— {{agent_name}}",
      },
      {
        day: 14,
        channel: "SMS",
        message:
          "{{first_name}}, want me to keep watching {{area}} for investor matches, or pause alerts for now? Either is fine.",
      },
    ],
  },
  {
    slug: "operreach_kw_36_touch_monthly",
    title: "KW 36-Touch (30-Day Smart Check-In — Just Looking / Long-Term)",
    trigger_stage: "Long-Term Nurture",
    target_role: "All",
    description:
      "30-day low-pressure check-in cadence for 'just looking' and 6-12+ month prospects (alternating monthly Gmail insights, 30-day SMS check-ins, and 90-day Alex re-qualification).",
    steps: [
      {
        day: 30,
        channel: "Email",
        subject: "What's happening in {{area}} this month",
        message:
          "Hi {{first_name}}, zero pressure — just sharing a quick {{area}} market pulse: fresh inventory, price adjustments, and neighborhood values from this month in case plans ever shift. Reply anytime you want details on a specific street! — {{agent_name}}",
      },
      {
        day: 30,
        channel: "SMS",
        message:
          "Hi {{first_name}}, quick 30-day check-in from {{agent_name}}'s team — hope all is well! Still just keeping an eye on {{area}} for down the road, or have any home plans shifted?",
      },
      {
        day: 60,
        channel: "Email",
        subject: "Monthly {{area}} home value & payment check",
        message:
          "Hi {{first_name}}, rates, incentives, and sold comps in {{area}} shifted again this month. Whenever you're curious how the numbers look for you, your link is always ready here: {{capture_link}} — {{agent_name}}",
      },
      {
        day: 60,
        channel: "SMS",
        message:
          "Hi {{first_name}}, a few standout deals and new listings hit {{area}} this month. Want me to text over a quick shortlist, or check back next month?",
      },
      {
        day: 90,
        channel: "SMS",
        message:
          "Hi {{first_name}}, quarterly check-in from {{agent_name}}: is a move in {{area}} on the radar for the next few months now, or still planning further out? Reply with a rough timeline and I'll time everything to match.",
      },
      {
        day: 90,
        channel: "Call",
        message: "Alex 90-day friendly re-qualification check-in call.",
      },
    ],
  },
  {
    slug: "operreach_old_lead_revival",
    title: "Old-Lead Revival (14-Day Re-Engagement)",
    trigger_stage: "Revival",
    target_role: "All",
    description: "4-touch 14-day revival for imported or 90+ day stale contacts.",
    steps: [
      {
        day: 0,
        channel: "Email",
        subject: "Still thinking about a move in {{area}}?",
        message:
          "Hi {{first_name}}, we connected a while back about {{area}}. No idea if plans changed — just checking in. If a move is back on the table this year, reply with your rough timeline. If not, no worries at all. — {{agent_name}}",
      },
      {
        day: 3,
        channel: "SMS",
        message:
          "Hi {{first_name}}, it's {{agent_name}}'s team. Still thinking about buying or selling around {{area}} this year, or should we close out your search notes? Either answer helps!",
      },
      {
        day: 7,
        channel: "Email",
        subject: "One useful market update for {{area}}",
        message:
          "Hi {{first_name}}, inventory and buyer closing-cost credits in {{area}} look very different than they did a few months ago. Whenever you want updated first steps for your situation, they're right here: {{capture_link}} — {{agent_name}}",
      },
      {
        day: 14,
        channel: "SMS",
        message:
          "{{first_name}}, last quick check-in: keep sending occasional {{area}} market updates, or pause? Reply KEEP or PAUSE.",
      },
    ],
  },
  {
    slug: "operreach_past_buyer_sphere",
    title: "Past-Buyer Post-Close & Referral Nurture",
    trigger_stage: "Closed Buyer",
    target_role: "Past Buyer",
    description:
      "Dedicated closed-buyer track (home equity updates, contractor help, home anniversary, and quarterly referral touch — never sent to past sellers).",
    steps: [
      {
        day: 30,
        channel: "Email",
        subject: "Settling in + local {{area}} home equity note",
        message:
          "Hi {{first_name}}, hope the home is treating you great! Whenever you need a trusted local contractor recommendation or a quick check on neighborhood values in {{area}}, just reply here. — {{agent_name}}",
      },
      {
        day: 90,
        channel: "SMS",
        message:
          "Hi {{first_name}}, hope the home is treating you well! If you ever need a contractor recommendation, an updated value check, or have a question, I'm one text away. — {{agent_name}}",
      },
      {
        day: 180,
        channel: "SMS",
        message:
          "Hi {{first_name}}, quick favor: if you know anyone thinking about buying or selling in {{area}}, I'd be honored if you passed my name along. I'll take great care of them! — {{agent_name}}",
      },
      {
        day: 365,
        channel: "SMS",
        message:
          "{{first_name}}, happy home anniversary! Curious what your place might be worth today compared to when you bought? Just reply and I'll put a quick range together. — {{agent_name}}",
      },
    ],
  },
  {
    slug: "operreach_past_seller_sphere",
    title: "Past-Seller Post-Close & Referral Nurture",
    trigger_stage: "Closed Seller",
    target_role: "Past Seller",
    description:
      "Dedicated closed-seller track (next-chapter check-ins, buying-again planning, and quarterly referral ask — never sends 'hope the home is treating you well' buyer copy).",
    steps: [
      {
        day: 30,
        channel: "Email",
        subject: "Hope the new chapter is treating you well",
        message:
          "Hi {{first_name}}, hope the move went smoothly! If you ever want numbers on a place you're eyeing next or have real estate questions anywhere in {{area}}, reply anytime. — {{agent_name}}",
      },
      {
        day: 90,
        channel: "SMS",
        message:
          "Hi {{first_name}}, hope the move treated you well! If you ever need a value check on a place you're eyeing, a contractor recommendation, or have a question, I'm one text away. — {{agent_name}}",
      },
      {
        day: 180,
        channel: "SMS",
        message:
          "Hi {{first_name}}, quick favor: if you know anyone thinking about selling or buying in {{area}}, I'd be honored if you passed my name along. I'll take great care of them! — {{agent_name}}",
      },
      {
        day: 365,
        channel: "SMS",
        message:
          "{{first_name}}, can you believe it's been a year since we sold {{property_address}}? Hope the new chapter is treating you right — if buying again is ever on the horizon, I'd love to help plan it. — {{agent_name}}",
      },
    ],
  },
  {
    slug: "operreach_sphere_nurture",
    title: "Sphere of Influence Monthly Value & Referral Track",
    trigger_stage: "Sphere",
    target_role: "Sphere",
    description: "Warm monthly market/community emails + quarterly low-pressure SMS for sphere contacts who haven't transacted yet.",
    steps: [
      {
        day: 14,
        channel: "Email",
        subject: "Quick {{area}} real estate pulse",
        message:
          "Hi {{first_name}}, quick local note on what's moving in {{area}} this month. If you or anyone you know is curious about a neighborhood or home value, I'm always happy to pull the real numbers! — {{agent_name}}",
      },
      {
        day: 75,
        channel: "SMS",
        message:
          "Hi {{first_name}}, just checking in! If buying or selling ever crosses your mind — or someone you know mentions a move in {{area}} — I'm always happy to answer questions, zero pressure. — {{agent_name}}",
      },
    ],
  },
];

export async function ensureOperReachDripPackInstalled(params: {
  supabase: any;
  tenant: any;
}): Promise<{ installed: number; status: "Active" | "Draft"; missingSetup: string[] }> {
  const { supabase, tenant } = params;
  if (!tenant?.id) return { installed: 0, status: "Draft", missingSetup: ["tenant"] };

  const missingSetup: string[] = [];
  if (!tenant.twilio_phone_number && !tenant.mainline_phone_number && !process.env.TWILIO_PHONE_NUMBER) {
    missingSetup.push("Dedicated SMS/Voice Phone Line");
  }

  // Campaigns activate immediately when phone/workspace exists; missing optional booking_url falls back to capture link cleanly
  const targetStatus: "Active" | "Draft" = missingSetup.length === 0 ? "Active" : "Draft";

  const { data: existing } = await supabase
    .from("workflows")
    .select("id, title")
    .eq("tenant_id", tenant.id);

  const existingTitles = new Set(
    (existing || []).map((w: any) => String(w.title || "").trim().toLowerCase())
  );

  const toInsert = OPERREACH_PREBUILT_WORKFLOWS.filter(
    (tpl) => !existingTitles.has(tpl.title.toLowerCase())
  ).map((tpl) => ({
    tenant_id: tenant.id,
    title: tpl.title,
    trigger_stage: tpl.trigger_stage,
    status: targetStatus,
    steps: tpl.steps,
  }));

  if (toInsert.length > 0) {
    await supabase.from("workflows").insert(toInsert);
  }

  return { installed: toInsert.length, status: targetStatus, missingSetup };
}