/**
 * Render/behavior checks for conversation-first + behavior-aware SMS.
 * Fictional leads only; no sends. Run: npx tsx scripts/test-sms-conversation.ts
 */
import {
  buildMatchSendSms,
  buildUnopenedMatchReminderSms,
  buildPropertyClickSms,
  buildGalleryCheckInSms,
  evaluateBehaviorFollowUp,
  hasRepeatedInterest,
  shouldCountDistinctPageOpen,
} from "../src/lib/behaviorFollowUp";
import { renderTrackSmsMessage } from "../src/lib/dripTracks";
import { OPERREACH_PREBUILT_WORKFLOWS } from "../src/lib/operreachDripPack";
import { renderSafeDripTemplate, appendSmsOptOut } from "../src/lib/dripRenderer";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name} ${detail}`); }
}
const stopCount = (s: string) => (s.match(/reply\s+stop/gi) || []).length;
const banned = /seller-paid|closing-cost help|negotiation room|keeping an eye|saw you (viewed|clicking|checking)|off-market|serious buyers|\{\{/i;
const persona = { assistantName: "Alex", teamPhraseShort: "Sam Rivera's team" };

// --- Match send: confirm + priority in one text, ZIPs once, STOP once
const unconfirmed = buildMatchSendSms({
  firstName: "Jamie", persona, countNote: "16 homes",
  areaDisplay: "Orange Park", matchPageUrl: "https://operreach.com/p/matches/x",
  confirmed: false,
  zipQuestion: "Do these ZIP codes (32073, 32068) cover everywhere you want, or add/remove any?",
});
check("unconfirmed: area confirmation kept", /Do these ZIP codes \(32073, 32068\) cover/.test(unconfirmed), unconfirmed);
check("unconfirmed: priority question present", /keeping the price down, the right location, or the most space/.test(unconfirmed), unconfirmed);
check("unconfirmed: ZIP printed once", unconfirmed.split("32073").length - 1 === 1, unconfirmed);
check("unconfirmed: STOP once, no banned copy", stopCount(unconfirmed) === 1 && !banned.test(unconfirmed), unconfirmed);
console.log(`  [match unconfirmed] (${unconfirmed.length}) ${unconfirmed}`);

const confirmed = buildMatchSendSms({
  firstName: "Jamie", persona, countNote: "16 homes",
  areaDisplay: "ZIP 32073", matchPageUrl: "https://operreach.com/p/matches/x",
  confirmed: true,
});
check("confirmed: invites address reply", /text me the address/.test(confirmed), confirmed);
check("confirmed: no ZIP re-confirmation", !/cover everywhere/.test(confirmed), confirmed);
check("confirmed: STOP once", stopCount(confirmed) === 1, confirmed);
console.log(`  [match confirmed] (${confirmed.length}) ${confirmed}`);

// --- Unopened reminder offers narrowing, not just the link
const reminder = buildUnopenedMatchReminderSms({
  firstName: "Jamie", persona, areaLabel: "Orange Park",
  matchPageUrl: "https://operreach.com/p/matches/x",
});
check("reminder: narrow by price/location/bedrooms", /narrow them by price, location, or bedrooms/.test(reminder), reminder);
check("reminder: STOP once, honest", stopCount(reminder) === 1 && !banned.test(reminder), reminder);
console.log(`  [unopened reminder] (${reminder.length}) ${reminder}`);

// --- Property click: favorite first, priorities after several, no negotiation promise
const click1 = buildPropertyClickSms({ firstName: "Jamie", persona, shortStreet: "12 Oak St", viewedCount: 1 });
check("click: favorite question", /Was 12 Oak St one of your favorites/.test(click1), click1);
check("click: honest disclosure offer, no negotiation promise",
  /disclosures on file/.test(click1) && !/negotiat/.test(click1), click1);
const click3 = buildPropertyClickSms({ firstName: "Jamie", persona, shortStreet: "12 Oak St", viewedCount: 3 });
check("click x3: priority question", /what matters most: price, location, or space/.test(click3), click3);
check("click: STOP once, not creepy", stopCount(click1) === 1 && stopCount(click3) === 1 && !banned.test(click1 + click3), click1);

// --- Gallery check-in: liked / didn't work
const gallery = buildGalleryCheckInSms({ firstName: "Jamie", persona, propName: "12 Oak St" });
check("gallery: liked/didn't-work question", /anything you liked, or something that didn't quite work/.test(gallery), gallery);
check("gallery: STOP once", stopCount(gallery) === 1, gallery);
console.log(`  [gallery] (${gallery.length}) ${gallery}`);

// --- Behavior gate: fires once path, suppresses on reply/opt-out/pause/cap
const baseLead = { full_name: "Jamie Lee", status: "Contacted", qualification_data: { zip_drip: { enabled: true } } };
check("gate: normal lead sends", evaluateBehaviorFollowUp({ lead: baseLead }).action === "send");
check("gate: opt-out suppresses",
  evaluateBehaviorFollowUp({ lead: { ...baseLead, sms_opted_out: true } }).action === "suppress");
check("gate: DNC suppresses",
  evaluateBehaviorFollowUp({ lead: { ...baseLead, status: "Archived / DNC" } }).action === "suppress");
check("gate: recent reply suppresses",
  evaluateBehaviorFollowUp({ lead: baseLead, hasRecentInboundReply: true }).action === "suppress");
check("gate: ai_paused suppresses",
  evaluateBehaviorFollowUp({ lead: { ...baseLead, qualification_data: { ai_paused: true } } }).action === "suppress");
check("gate: reply_pause_until future suppresses",
  evaluateBehaviorFollowUp({
    lead: { ...baseLead, qualification_data: { reply_pause_until: new Date(Date.now() + 864e5).toISOString() } },
  }).action === "suppress");
check("gate: licensed-state pause suppresses",
  evaluateBehaviorFollowUp({
    lead: { ...baseLead, qualification_data: { zip_drip: { sendsPaused: true } } },
  }).action === "suppress");
check("gate: marketing cap suppresses",
  evaluateBehaviorFollowUp({ lead: baseLead, capAllowed: false }).action === "suppress");
check("gate: booked appointment suppresses",
  evaluateBehaviorFollowUp({ lead: { ...baseLead, qualification_data: { appointment_booked_at: new Date().toISOString() } } }).action === "suppress");
check("gate: confirmed appointment status suppresses",
  evaluateBehaviorFollowUp({ lead: { ...baseLead, qualification_data: { appointment_status: "confirmed" } } }).action === "suppress");
check("gate: active transaction suppresses",
  evaluateBehaviorFollowUp({ lead: { ...baseLead, status: "Under Contract" } }).action === "suppress");

// --- Repeated interest threshold
check("repeated: 3 viewed = yes",
  hasRepeatedInterest({ qualification_data: { zip_drip: { viewedAddresses: ["a", "b", "c"] } } }));
check("repeated: 3 opens = yes",
  hasRepeatedInterest({ qualification_data: { photos_open_count: 3 } }));
check("repeated: 1 viewed/1 open = no",
  !hasRepeatedInterest({ qualification_data: { zip_drip: { viewedAddresses: ["a"], openCount: 1 } } }));
check("page open: first open counts", shouldCountDistinctPageOpen(null, 1_000_000));
check("page open: rapid repeat ignored", !shouldCountDistinctPageOpen(new Date(1_000_000).toISOString(), 1_000_000 + 5 * 60 * 1000));
check("page open: later visit counts", shouldCountDistinctPageOpen(new Date(1_000_000).toISOString(), 1_000_000 + 31 * 60 * 1000));

// --- Varied discovery in tracks: role-known, no buy/sell re-ask, no banned copy
const trackCases: Array<[string, string, RegExp]> = [
  ["Buyer", "ad_day1", /ready to move, or need time/],
  ["Buyer", "ad_day5", /keep the payment lower or get more features/],
  ["Buyer", "hot_day14", /non-negotiable/],
  ["Seller", "ad_day1", /considering selling, or mainly curious/],
  ["Seller", "ad_day5", /updated .*much over the years, or is it mostly original/],
  ["Seller", "hot_day1", /already leaning toward selling/],
  ["Seller", "ad_day24", /buy another place, relocate, or rent/],
  ["Investor", "ad_day5", /cash flow, appreciation, or a quick flip/],
  ["Investor", "hot_day14", /buy box/],
];
for (const [role, template, re] of trackCases) {
  const sms = renderTrackSmsMessage({
    template, track: "warm_midterm",
    lead: { full_name: "Jamie Lee", lead_role: role, location: "Austin, TX",
      qualification_data: { zip_drip: { maxPrice: 350000 }, property_address: "12 Oak St" } },
    firstName: "Jamie", area: "Austin, TX", assistantName: "Alex",
    agentName: "Sam Rivera", workspaceName: "Lone Star Realty", tenantId: "tenant-tx",
  });
  check(`discovery ${role}/${template}`, re.test(sms) && stopCount(sms) === 1 && !banned.test(sms), sms);
  check(`discovery ${role}/${template}: no buy/sell re-ask`,
    !/buying, selling|BUYING or SELLING/.test(sms), sms);
}

// --- Pack SMS steps: discovery copy present, banned copy absent everywhere
const tenantTX = { id: "tenant-tx", agent_name: "Sam Rivera", brokerage: "Lone Star Realty",
  ai_assistant_name: "Alex", mainline_config: { licensed_states: ["TX"] } };
const packLead = { full_name: "Jamie Lee", lead_role: "Buyer", location: "Austin, TX",
  qualification_data: { property_address: "12 Oak St" } };
let packSms = "";
for (const wf of OPERREACH_PREBUILT_WORKFLOWS) {
  for (const step of wf.steps) {
    const r = renderSafeDripTemplate({ rawBody: step.message, rawSubject: step.subject || "",
      ctx: { lead: packLead, tenant: tenantTX } });
    check(`pack ${wf.slug} d${step.day}: renders clean`, r.ok && !banned.test(r.body + r.subject), r.body);
    if (step.channel === "SMS") packSms += appendSmsOptOut(r.body) + "\n";
  }
}
for (const phrase of [/what drew you to the area/, /keeping the price down, the right location, or the most space/,
  /non-negotiable/, /considering selling, or mainly curious/, /buy another place, relocate, or rent/,
  /cash flow, appreciation, or a quick flip/]) {
  check(`pack contains discovery: ${phrase.source.slice(0, 40)}`, phrase.test(packSms));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
