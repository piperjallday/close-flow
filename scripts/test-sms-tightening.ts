/**
 * Render-checks for the SMS tightening pass. Fictional leads only; no sends.
 * Run: npx tsx scripts/test-sms-tightening.ts
 */
import {
  buildLeadVariables,
  buildSourceBasedEntrySms,
  renderSafeDripTemplate,
  appendSmsOptOut,
  shouldSuppressGenericDripSms,
  isZipDripActivelySending,
} from "../src/lib/dripRenderer";
import { renderTrackSmsMessage } from "../src/lib/dripTracks";
import { OPERREACH_PREBUILT_WORKFLOWS } from "../src/lib/operreachDripPack";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
const stopCount = (s: string) => (s.match(/reply\s+stop/gi) || []).length;
const noTokens = (s: string) => !/\{\{[^}]*\}\}/.test(s);

const tenantFL = {
  id: "tenant-fl",
  agent_name: "Frankie Guerrido",
  brokerage: "RE/MAX Specialists",
  ai_assistant_name: "Alex",
  mainline_config: { licensed_states: ["FL"] },
};
const tenantTX = {
  id: "tenant-tx",
  agent_name: "Sam Rivera",
  brokerage: "Lone Star Realty",
  ai_assistant_name: "Alex",
  mainline_config: { licensed_states: ["TX"] },
};

// --- Area fallback: out-of-state / unknown area never says Northeast Florida
const txBuyer = {
  full_name: "Jamie Lee",
  lead_role: "Buyer",
  location: "Austin, TX",
  qualification_data: {},
};
const unknownBuyer = {
  full_name: "Jamie Lee",
  lead_role: "Buyer",
  location: "",
  qualification_data: {},
};
check(
  "TX buyer area is Austin, TX",
  buildLeadVariables({ lead: txBuyer, tenant: tenantTX }).area === "Austin, TX"
);
check(
  "unknown area falls back to 'your area'",
  buildLeadVariables({ lead: unknownBuyer, tenant: tenantTX }).area === "your area"
);
const trackUnknown = renderTrackSmsMessage({
  template: "ad_day1",
  track: "ad_speed",
  lead: unknownBuyer,
  firstName: "Jamie",
  area: "",
  assistantName: "Alex",
  agentName: "Sam Rivera",
  workspaceName: "Lone Star Realty",
});
check("track SMS unknown area: no Northeast Florida", !/Northeast Florida/.test(trackUnknown), trackUnknown);
check("track SMS unknown area reads naturally", /right home in your area/.test(trackUnknown), trackUnknown);

// --- Florida-conditional copy
const flVars = buildLeadVariables({ lead: txBuyer, tenant: tenantFL });
const txVars = buildLeadVariables({ lead: txBuyer, tenant: tenantTX });
check("FL workspace gets CDD/HOA label", flVars.community_fees_label === "CDD/HOA fees");
check("TX workspace gets neutral fees label", txVars.community_fees_label === "HOA/community fees");
check("TX homestead note is neutral", !/Florida/.test(txVars.homestead_note), txVars.homestead_note);
check("FL homestead note names Florida", /Florida Homestead/.test(flVars.homestead_note));

// --- Booking link: no capture-link fallback, sentence dropped when unconfigured
check("booking_link empty without calendar", txVars.booking_link === "");
const bookingRender = renderSafeDripTemplate({
  rawBody: "Hi {{first_name}}, want a quick call?\nGrab a time here: {{booking_link}}\n— {{assistant_name}}",
  ctx: { lead: txBuyer, tenant: tenantTX },
});
check(
  "booking sentence dropped, no capture link substituted",
  bookingRender.ok && !/operreach\.com/.test(bookingRender.body) && noTokens(bookingRender.body),
  bookingRender.body
);

// --- Source entry: persona, STOP once, assistantName honored, referral fallback
const entryCases: Array<[string, any, any]> = [
  ["keyword", { full_name: "Jamie Lee", lead_role: "Buyer", source: "social", qualification_data: { cta_keyword: "PLAN" } }, tenantFL],
  ["valuation", { full_name: "Pat Kim", lead_role: "Seller", source: "home valuation", qualification_data: { property_address: "12 Oak St" } }, tenantFL],
  ["inbound call", { full_name: "Pat Kim", lead_role: "Buyer", source: "inbound call", qualification_data: {} }, { ...tenantFL, ai_assistant_name: "Jordan" }],
  ["open house", { full_name: "Pat Kim", lead_role: "Buyer", source: "qr open house", qualification_data: { listing_address: "9 Pine Ave" } }, tenantFL],
  ["listing", { full_name: "Pat Kim", lead_role: "Buyer", source: "listing inquiry", qualification_data: { listing_address: "9 Pine Ave" } }, tenantFL],
  ["referral known", { full_name: "Pat Kim", lead_role: "Buyer", source: "referral", location: "Austin, TX", qualification_data: { referrer_name: "Maria" } }, tenantTX],
  ["referral missing detail", { full_name: "Pat Kim", lead_role: "Buyer", source: "referral", location: "", qualification_data: {} }, tenantTX],
  ["website", { full_name: "Pat Kim", lead_role: "Buyer", source: "website widget", location: "", qualification_data: {} }, tenantTX],
];
for (const [name, lead, tenant] of entryCases) {
  const sms = buildSourceBasedEntrySms({ lead, tenant }) || "";
  check(`source entry ${name}: STOP once`, stopCount(sms) === 1, sms);
  check(`source entry ${name}: no tokens / no NE Florida`, noTokens(sms) && !/Northeast Florida/.test(sms), sms);
  check(`source entry ${name}: assistant persona`, /it's (Alex|Jordan) with/.test(sms), sms);
  console.log(`  [${name}] (${sms.length} chars) ${sms}`);
}
const inboundEntry = buildSourceBasedEntrySms({
  lead: entryCases[2][1],
  tenant: entryCases[2][2],
}) || "";
check("inbound entry uses configured assistantName, not hardcoded Alex", /it's Jordan with/.test(inboundEntry) && !/with Alex/.test(inboundEntry), inboundEntry);
const referralMissing = buildSourceBasedEntrySms({ lead: entryCases[6][1], tenant: tenantTX }) || "";
check("referral missing source_detail reads naturally", /Someone mentioned/.test(referralMissing), referralMissing);

// --- appendSmsOptOut idempotent
check("appendSmsOptOut adds once", stopCount(appendSmsOptOut("Hi there.")) === 1);
check(
  "appendSmsOptOut no double-append",
  stopCount(appendSmsOptOut(appendSmsOptOut("Hi there."))) === 1 &&
    stopCount(appendSmsOptOut("Hi. Reply STOP to opt out.")) === 1
);

// --- Track templates: all roles, honest copy, STOP once, shorter
const templates = ["ad_day1", "ad_day5", "hot_day1", "hot_day4", "ad_day14", "hot_day14", "ad_day24", "mid_day2", "mid_value", "long_soft", "mid_checkin"];
const claimRe = /seller-paid|off-market|serious buyers|moving fast|just popped up|Northeast Florida/i;
for (const role of ["Buyer", "Seller", "Investor", "Unclassified"]) {
  for (const template of templates) {
    const sms = renderTrackSmsMessage({
      template,
      track: "warm_midterm",
      lead: {
        full_name: "Jamie Lee",
        lead_role: role,
        location: "Austin, TX",
        qualification_data: { zip_drip: { maxPrice: 350000 }, property_address: "12 Oak St" },
      },
      firstName: "Jamie",
      area: "Austin, TX",
      assistantName: "Alex",
      agentName: "Sam Rivera",
      workspaceName: "Lone Star Realty",
      tenantId: "tenant-tx",
    });
    check(`track ${role}/${template}: STOP once, honest, no tokens`,
      stopCount(sms) === 1 && !claimRe.test(sms) && noTokens(sms), sms);
  }
}
const confirmBudget = renderTrackSmsMessage({
  template: "ad_day5", track: "ad_speed",
  lead: { lead_role: "Buyer", qualification_data: { zip_drip: { maxPrice: 350000 } } },
  firstName: "Jamie", area: "Austin, TX", assistantName: "Alex",
  agentName: "Sam Rivera", workspaceName: "Lone Star Realty",
});
check("known budget used in priority question, not re-asked cold", /Within your \$350,000 range/.test(confirmBudget), confirmBudget);
console.log(`  [track buyer ad_day5] (${confirmBudget.length} chars) ${confirmBudget}`);

// --- Prebuilt pack: render every step for fictional leads, both tenants
const packLeads: Record<string, any> = {
  Buyer: { full_name: "Jamie Lee", lead_role: "Buyer", location: "Austin, TX", qualification_data: {} },
  Seller: { full_name: "Pat Kim", lead_role: "Seller", location: "Austin, TX", qualification_data: { property_address: "12 Oak St" } },
  Investor: { full_name: "Chris Ray", lead_role: "Investor", location: "Austin, TX", qualification_data: {} },
  "Past Buyer": { full_name: "Jamie Lee", lead_role: "Buyer", location: "Austin, TX", qualification_data: {} },
  "Past Seller": { full_name: "Pat Kim", lead_role: "Seller", location: "Austin, TX", qualification_data: { property_address: "12 Oak St" } },
};
for (const wf of OPERREACH_PREBUILT_WORKFLOWS) {
  const lead = packLeads[wf.target_role] || packLeads.Buyer;
  for (const step of wf.steps) {
    for (const tenant of [tenantTX, tenantFL]) {
      const r = renderSafeDripTemplate({ rawBody: step.message, rawSubject: step.subject || "", ctx: { lead, tenant } });
      const label = `${wf.slug} d${step.day} ${step.channel} (${tenant.id})`;
      check(`pack ${label}: renders, no tokens`, r.ok && noTokens(r.body) && noTokens(r.subject), r.body);
      check(`pack ${label}: no fabricated claims`, !claimRe.test(r.body) && !/\$15k|\$8k|\$350\/mo/.test(r.body), r.body);
      if (tenant.id === "tenant-tx") {
        check(`pack ${label}: no Florida copy for TX workspace`,
          !/Florida|CDD/.test(r.body), r.body);
      }
      if (step.channel === "SMS") {
        const sms = appendSmsOptOut(r.body);
        check(`pack ${label}: STOP once after append`, stopCount(sms) === 1, sms);
        check(`pack ${label}: assistant persona, not agent first-person`,
          /assistant_name|Alex/.test(sms) && !/it's Sam Rivera|it's Frankie/.test(sms), sms);
      }
    }
  }
}

// --- Pipeline suppression rule
const now = Date.now();
const zipActive = {
  qualification_data: {
    zip_drip: { enabled: true, confirmed: true, zipCodes: ["78701"], maxPrice: 350000, lastSentAt: new Date(now).toISOString() },
  },
};
const zipRecentUnconfirmed = {
  qualification_data: {
    zip_drip: { enabled: true, confirmed: false, zipCodes: ["78701"], lastSentAt: new Date(now - 2 * 864e5).toISOString() },
  },
};
const zipStaleUnconfirmed = {
  qualification_data: {
    zip_drip: { enabled: true, confirmed: false, zipCodes: ["78701"], lastSentAt: new Date(now - 40 * 864e5).toISOString() },
  },
};
const zipPausedGuard = {
  qualification_data: {
    zip_drip: { enabled: true, confirmed: true, zipCodes: ["78701"], sendsPaused: true, outOfServiceArea: true },
  },
};
const noZip = { qualification_data: {} };
check("confirmed zip_drip suppresses generic", shouldSuppressGenericDripSms(zipActive, now) === true);
check("recently-sent unconfirmed zip_drip suppresses generic", shouldSuppressGenericDripSms(zipRecentUnconfirmed, now) === true);
check("stale unconfirmed zip_drip does not suppress", shouldSuppressGenericDripSms(zipStaleUnconfirmed, now) === false);
check("guardrail-paused zip_drip does not suppress", shouldSuppressGenericDripSms(zipPausedGuard, now) === false);
check("no zip_drip does not suppress", shouldSuppressGenericDripSms(noZip, now) === false);
check("isZipDripActivelySending matches suppression", isZipDripActivelySending(zipActive, now) === true);

// --- ZIP printed once (send-matches copy shape)
const towns = ["Orange Park"];
const zips = ["32073", "32068"];
const areaDisplay = towns.slice(0, 3).join(", ");
const unconfirmed = appendSmsOptOut(
  `Hi Jamie, it's Alex with Frankie Guerrido's team at RE/MAX Specialists. 16 homes with photos & prices in ${areaDisplay}: https://operreach.com/p/matches/x Do these ZIP codes (${zips.join(", ")}) cover everywhere you want, or add/remove any?`
);
for (const z of zips) {
  check(`ZIP ${z} printed once in unconfirmed text`, unconfirmed.split(z).length - 1 === 1, unconfirmed);
}
console.log(`  [send-matches unconfirmed] (${unconfirmed.length} chars) ${unconfirmed}`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
