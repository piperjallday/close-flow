/**
 * Licensed-state guardrail for the ZIP listing drip.
 *
 * An agent/workspace may configure the state(s) they are licensed in
 * (Settings -> Workspace Settings -> "Licensed State(s)", stored in
 * tenants.mainline_config.licensed_states as an array of 2-letter codes).
 *
 * When a lead's drip criteria target a state outside that list, listing
 * sends pause and the lead is asked to confirm the place before anything
 * is sent: they may have meant the licensed state, or they may need a
 * referral to an agent licensed where they are actually looking.
 *
 * Backward compatible: no licensed states configured = no guardrail,
 * behavior is exactly as before.
 */

export const US_STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
  OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

const NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code])
);

/** Normalize any config shape (array, "FL, GA", "Florida") to unique state codes. */
export function normalizeLicensedStates(input: unknown): string[] {
  const raw: string[] = Array.isArray(input)
    ? input.map((v) => String(v || ""))
    : typeof input === "string"
      ? input.split(/[,;/|]+/)
      : [];
  const out = new Set<string>();
  for (const part of raw) {
    const t = part.trim();
    if (!t) continue;
    const upper = t.toUpperCase();
    if (US_STATE_NAMES[upper]) out.add(upper);
    else if (NAME_TO_CODE[t.toLowerCase()]) out.add(NAME_TO_CODE[t.toLowerCase()]);
  }
  return Array.from(out);
}

/**
 * Licensed states for a tenant row. Reads the documented config point
 * (mainline_config.licensed_states) and tolerates a few alternate keys so
 * older/manual setups still work. Empty array = guardrail off.
 */
export function licensedStatesFromTenant(tenant: any): string[] {
  if (!tenant) return [];
  const cfg = (tenant.mainline_config || {}) as Record<string, any>;
  return normalizeLicensedStates(
    cfg.licensed_states ??
      cfg.licensedStates ??
      cfg.service_states ??
      cfg.serviceStates ??
      tenant.licensed_states ??
      tenant.service_states ??
      []
  );
}

/** 3-digit ZIP prefix ranges -> state (standard USPS sectional ranges). */
const ZIP_PREFIX_RANGES: Array<[number, number, string]> = [
  [5, 5, "NY"], [10, 27, "MA"], [28, 29, "RI"], [30, 38, "NH"], [39, 49, "ME"],
  [50, 59, "VT"], [60, 69, "CT"], [70, 89, "NJ"], [100, 149, "NY"],
  [150, 196, "PA"], [197, 199, "DE"], [200, 205, "DC"], [206, 219, "MD"],
  [220, 246, "VA"], [247, 268, "WV"], [270, 289, "NC"], [290, 299, "SC"],
  [300, 319, "GA"], [320, 349, "FL"], [350, 369, "AL"], [370, 385, "TN"],
  [386, 397, "MS"], [398, 399, "GA"], [400, 427, "KY"], [430, 458, "OH"],
  [460, 479, "IN"], [480, 499, "MI"], [500, 528, "IA"], [530, 549, "WI"],
  [550, 567, "MN"], [570, 577, "SD"], [580, 588, "ND"], [590, 599, "MT"],
  [600, 629, "IL"], [630, 658, "MO"], [660, 679, "KS"], [680, 693, "NE"],
  [700, 714, "LA"], [716, 729, "AR"], [730, 749, "OK"], [750, 799, "TX"],
  [800, 816, "CO"], [820, 831, "WY"], [832, 838, "ID"], [840, 847, "UT"],
  [850, 865, "AZ"], [870, 884, "NM"], [889, 898, "NV"], [900, 961, "CA"],
  [967, 968, "HI"], [970, 979, "OR"], [980, 994, "WA"], [995, 999, "AK"],
];

/** State for a 5-digit ZIP, or null when the prefix is not a US state range. */
export function stateForZip(zip: string): string | null {
  const z = String(zip || "").trim();
  if (!/^\d{5}$/.test(z)) return null;
  const prefix = Number(z.slice(0, 3));
  for (const [lo, hi, code] of ZIP_PREFIX_RANGES) {
    if (prefix >= lo && prefix <= hi) return code;
  }
  return null;
}

/** States a drip criteria set targets (city/state queries + ZIPs + location text). */
export function detectTargetStates(
  zd: Record<string, any> | null | undefined,
  locationText?: string | null
): string[] {
  const out = new Set<string>();
  const drip = zd || {};
  for (const cs of Array.isArray(drip.cityStateQueries) ? drip.cityStateQueries : []) {
    const m = String(cs || "").match(/,\s*([A-Za-z]{2})\s*$/);
    if (m && US_STATE_NAMES[m[1].toUpperCase()]) out.add(m[1].toUpperCase());
  }
  for (const z of Array.isArray(drip.zipCodes) ? drip.zipCodes : []) {
    const st = stateForZip(String(z || ""));
    if (st) out.add(st);
  }
  const loc = String(locationText || "").trim();
  if (loc) {
    const m = loc.match(/,\s*([A-Za-z]{2})\b/);
    if (m && US_STATE_NAMES[m[1].toUpperCase()]) out.add(m[1].toUpperCase());
    else {
      const lower = ` ${loc.toLowerCase()} `;
      for (const [name, code] of Object.entries(NAME_TO_CODE)) {
        if (lower.includes(` ${name} `) || lower.includes(` ${name},`)) out.add(code);
      }
    }
  }
  return Array.from(out);
}

export type LicensedGuardStatus =
  | "unconfigured" // no licensed states set: guardrail off, current behavior
  | "in-area" // every detected target state is licensed
  | "out-of-area" // at least one detected target state is not licensed
  | "unknown"; // licensed states set but no target state could be detected

export interface LicensedGuardResult {
  status: LicensedGuardStatus;
  licensedStates: string[];
  detectedStates: string[];
  outStates: string[];
}

export function evaluateLicensedStateGuard(params: {
  licensedStates: string[];
  zipDrip?: Record<string, any> | null;
  locationText?: string | null;
}): LicensedGuardResult {
  const licensedStates = normalizeLicensedStates(params.licensedStates);
  const detectedStates = detectTargetStates(params.zipDrip, params.locationText);
  if (licensedStates.length === 0) {
    return { status: "unconfigured", licensedStates, detectedStates, outStates: [] };
  }
  if (detectedStates.length === 0) {
    return { status: "unknown", licensedStates, detectedStates, outStates: [] };
  }
  const outStates = detectedStates.filter((s) => !licensedStates.includes(s));
  return {
    status: outStates.length > 0 ? "out-of-area" : "in-area",
    licensedStates,
    detectedStates,
    outStates,
  };
}

/**
 * Stamp guardrail flags onto zip_drip. Out-of-area pauses listing sends
 * until the lead confirms; in-area/unknown/unconfigured clears stale flags
 * (a confirmed-out referral flag is preserved).
 */
export function applyLicensedGuardToZipDrip(
  zd: Record<string, any> | null | undefined,
  guard: LicensedGuardResult
): Record<string, any> {
  const prev = { ...(zd || {}) };
  if (guard.status === "out-of-area") {
    const alreadyConfirmedOut =
      prev.locationConfirmation?.status === "confirmed-out" &&
      guard.outStates.includes(prev.locationConfirmation?.detectedState);
    return {
      ...prev,
      outOfServiceArea: true,
      needsLocationConfirmation: !alreadyConfirmedOut,
      referralNeeded: alreadyConfirmedOut ? true : Boolean(prev.referralNeeded),
      sendsPaused: true,
      detectedState: guard.outStates[0],
      detectedStates: guard.detectedStates,
      licensedStates: guard.licensedStates,
      guardStatus: guard.status,
    };
  }
  return {
    ...prev,
    outOfServiceArea: false,
    needsLocationConfirmation: false,
    sendsPaused: false,
    detectedState: guard.detectedStates[0] || null,
    detectedStates: guard.detectedStates,
    licensedStates: guard.licensedStates,
    guardStatus: guard.status,
  };
}

export function stateListLabel(codes: string[]): string {
  const names = codes.map((c) => US_STATE_NAMES[c] || c);
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

/** Exact confirmation text sent to the lead (one question, easy reply). */
export function buildLocationConfirmationMessage(params: {
  detectedState: string;
  licensedStates: string[];
}): string {
  const detected = US_STATE_NAMES[params.detectedState] || params.detectedState;
  const licensed = stateListLabel(params.licensedStates);
  return (
    `Just to confirm — you're looking in ${detected}, not ${licensed}? ` +
    `I'm licensed in ${licensed}, so I can send you ${licensed} listings directly. ` +
    `If ${detected} is right, I can connect you with a trusted agent there instead. ` +
    `Reply ${params.licensedStates[0] || "here"} if you meant ${licensed}, or ${params.detectedState} if ${detected} is correct.`
  );
}

export type ConfirmationVerdict = "corrected-in" | "confirmed-out" | null;

/** Read the lead's reply to the confirmation question. */
export function interpretConfirmationReply(
  text: string,
  guard: { detectedState?: string | null; licensedStates: string[] }
): ConfirmationVerdict {
  const t = ` ${String(text || "").trim().toLowerCase()} `;
  if (!t.trim()) return null;
  const mentions = (code: string) =>
    new RegExp(`\\b${code.toLowerCase()}\\b`).test(t) ||
    t.includes(` ${(US_STATE_NAMES[code] || "").toLowerCase()} `) ||
    t.includes(` ${(US_STATE_NAMES[code] || "").toLowerCase()},`) ||
    t.includes(` ${(US_STATE_NAMES[code] || "").toLowerCase()}.`);
  const detected = guard.detectedState || "";
  const saysNotDetected =
    detected &&
    new RegExp(
      `\\b(not|no|nope|isn't|isnt|wasn't|wasnt)\\b[^.]{0,20}\\b(${detected.toLowerCase()}|${(US_STATE_NAMES[detected] || "").toLowerCase()})\\b`
    ).test(t);
  if (guard.licensedStates.some(mentions) || saysNotDetected) return "corrected-in";
  if (detected && mentions(detected)) return "confirmed-out";
  if (/^\s*(yes|yeah|yep|correct|that's right|thats right|right|confirmed)\b/.test(t)) {
    return "confirmed-out";
  }
  return null;
}

/**
 * Lead corrected to the licensed state: drop out-of-area criteria, keep the
 * rest of their search (price, beds, land), and re-enable the drip.
 */
export function correctZipDripToLicensedState(
  zd: Record<string, any> | null | undefined,
  licensedStates: string[]
): Record<string, any> {
  const prev = { ...(zd || {}) };
  const keepZip = (z: string) => {
    const st = stateForZip(z);
    return !st || licensedStates.includes(st);
  };
  const zipCodes = (Array.isArray(prev.zipCodes) ? prev.zipCodes : []).filter(keepZip);
  const cityStateQueries = (
    Array.isArray(prev.cityStateQueries) ? prev.cityStateQueries : []
  ).filter((cs: string) => {
    const m = String(cs || "").match(/,\s*([A-Za-z]{2})\s*$/);
    return !m || licensedStates.includes(m[1].toUpperCase());
  });
  const hasArea = zipCodes.length > 0 || cityStateQueries.length > 0;
  return {
    ...prev,
    enabled: true,
    zipCodes,
    cityStateQueries,
    towns: hasArea ? prev.towns || [] : [],
    cachedMatches: hasArea ? prev.cachedMatches || [] : [],
    outOfServiceArea: false,
    needsLocationConfirmation: false,
    referralNeeded: false,
    sendsPaused: false,
    guardStatus: "in-area",
    licensedStates,
    locationConfirmation: {
      status: "corrected-in",
      detectedState: prev.detectedState || null,
      confirmedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };
}

/** Lead confirmed out-of-state: drip stays paused, flag for referral. */
export function confirmOutOfAreaZipDrip(
  zd: Record<string, any> | null | undefined
): Record<string, any> {
  const prev = { ...(zd || {}) };
  return {
    ...prev,
    outOfServiceArea: true,
    needsLocationConfirmation: false,
    referralNeeded: true,
    sendsPaused: true,
    locationConfirmation: {
      status: "confirmed-out",
      detectedState: prev.detectedState || null,
      confirmedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };
}

/** Plain-language card text for /drip, or null when nothing to flag. */
export function licensedGuardDiagnostic(
  zd: Record<string, any> | null | undefined
): string | null {
  const drip = zd || {};
  if (!drip.outOfServiceArea && !drip.needsLocationConfirmation && !drip.referralNeeded) {
    return null;
  }
  const detected = drip.detectedState || (drip.detectedStates || [])[0] || "?";
  const licensed = (Array.isArray(drip.licensedStates) ? drip.licensedStates : []).join("/") || "your state";
  const stage = drip.referralNeeded
    ? "Confirmed out of state — referral needed. Listing sends paused."
    : drip.confirmationSentAt
      ? "Confirmation sent — awaiting reply. Listing sends paused."
      : "Confirmation needed before sending listings.";
  return `Looking in ${detected} — outside your licensed state (${licensed}). ${stage}`;
}

/** True when listing sends must pause for this lead. */
export function zipDripSendsPaused(zd: Record<string, any> | null | undefined): boolean {
  const drip = zd || {};
  return Boolean(drip.sendsPaused || drip.needsLocationConfirmation || drip.referralNeeded);
}

/**
 * Agent alert: one open task per lead for the out-of-licensed-state flag
 * (same tasks table/pattern the concierge lender-setup alert uses).
 * Best-effort: never throws into the calling route.
 */
export async function ensureLicensedStateTask(
  supabase: any,
  params: {
    tenantId: string;
    lead: any;
    detectedState: string;
    licensedStates: string[];
    stage: "confirmation-sent" | "referral-needed";
  }
): Promise<void> {
  try {
    if (!params.tenantId || !params.lead?.id) return;
    const { data: existing } = await supabase
      .from("tasks")
      .select("id")
      .eq("tenant_id", params.tenantId)
      .eq("lead_id", params.lead.id)
      .eq("task_type", "Licensed State")
      .eq("completed", false)
      .maybeSingle();
    if (existing) return;
    const leadDisplay = String(params.lead.full_name || "Lead").trim() || "Lead";
    const detected = US_STATE_NAMES[params.detectedState] || params.detectedState;
    const licensed = stateListLabel(params.licensedStates);
    await supabase.from("tasks").insert([
      {
        tenant_id: params.tenantId,
        lead_id: params.lead.id,
        title:
          params.stage === "referral-needed"
            ? `${leadDisplay} confirmed looking in ${detected} (you are licensed in ${licensed}) — referral needed, listing drip paused`
            : `${leadDisplay} is looking in ${detected}, outside your licensed state (${licensed}) — confirmation sent, listing drip paused`,
        task_type: "Licensed State",
        priority: "High",
        due_date: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        assigned_to_email: params.lead.assigned_agent_email || null,
        created_by_email: "ai-concierge@operreach.com",
        completed: false,
      },
    ]);
  } catch {
    // Alert is best-effort; the /drip card flag still shows the state.
  }
}
