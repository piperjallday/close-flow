/**
 * Licensed-state guardrail logic test (fictional leads only, no network/DB).
 * Run: npx tsx scripts/test-licensed-state-guard.ts
 */
import {
  normalizeLicensedStates,
  licensedStatesFromTenant,
  stateForZip,
  evaluateLicensedStateGuard,
  applyLicensedGuardToZipDrip,
  buildLocationConfirmationMessage,
  interpretConfirmationReply,
  correctZipDripToLicensedState,
  confirmOutOfAreaZipDrip,
  licensedGuardDiagnostic,
  zipDripSendsPaused,
} from "../src/lib/licensedStateGuard";

let failures = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : `  -> ${JSON.stringify(detail)}`}`);
  if (!cond) failures++;
}

// Config parsing / tenant read
check("normalize 'FL, Georgia'", JSON.stringify(normalizeLicensedStates("FL, Georgia")) === '["FL","GA"]');
check(
  "tenant mainline_config.licensed_states",
  JSON.stringify(licensedStatesFromTenant({ mainline_config: { licensed_states: ["FL"] } })) === '["FL"]'
);
check("no config = guardrail off", licensedStatesFromTenant({ mainline_config: {} }).length === 0);

// ZIP -> state
check("ZIP 78701 -> TX", stateForZip("78701") === "TX");
check("ZIP 32073 -> FL", stateForZip("32073") === "FL");
check("ZIP 25428 -> WV", stateForZip("25428") === "WV");

// 1) FL agent + TX buyer -> confirmation + paused
const txDrip = {
  enabled: true,
  towns: ["Austin"],
  zipCodes: ["78701"],
  cityStateQueries: ["Austin, TX"],
  maxPrice: 400000,
};
const g1 = evaluateLicensedStateGuard({ licensedStates: ["FL"], zipDrip: txDrip });
check("FL agent + TX buyer = out-of-area", g1.status === "out-of-area" && g1.outStates[0] === "TX", g1);
const flagged: Record<string, any> = {
  ...applyLicensedGuardToZipDrip(txDrip, g1),
  confirmationSentAt: new Date().toISOString(),
};
check(
  "flagged: paused + needs confirmation",
  flagged.outOfServiceArea && flagged.needsLocationConfirmation && zipDripSendsPaused(flagged),
  flagged
);
const msg = buildLocationConfirmationMessage({ detectedState: "TX", licensedStates: ["FL"] });
check(
  "confirmation wording",
  msg.includes("you're looking in Texas, not Florida?") &&
    msg.includes("I'm licensed in Florida") &&
    msg.includes("trusted agent there"),
  msg
);
check(
  "card diagnostic",
  (licensedGuardDiagnostic(flagged) || "").includes(
    "Looking in TX — outside your licensed state (FL). Confirmation sent"
  ),
  licensedGuardDiagnostic(flagged)
);

// Reply handling
check(
  "reply 'FL' = corrected-in",
  interpretConfirmationReply("FL", { detectedState: "TX", licensedStates: ["FL"] }) === "corrected-in"
);
check(
  "reply 'Sorry, Florida' = corrected-in",
  interpretConfirmationReply("Sorry, Florida", { detectedState: "TX", licensedStates: ["FL"] }) ===
    "corrected-in"
);
check(
  "reply 'TX is correct' = confirmed-out",
  interpretConfirmationReply("TX is correct", { detectedState: "TX", licensedStates: ["FL"] }) ===
    "confirmed-out"
);
check(
  "reply 'yes' = confirmed-out",
  interpretConfirmationReply("yes", { detectedState: "TX", licensedStates: ["FL"] }) ===
    "confirmed-out"
);
const corrected = correctZipDripToLicensedState(flagged, ["FL"]);
check(
  "corrected: out criteria dropped, drip re-enabled, budget kept",
  corrected.zipCodes.length === 0 &&
    corrected.cityStateQueries.length === 0 &&
    !zipDripSendsPaused(corrected) &&
    corrected.maxPrice === 400000,
  corrected
);
const confirmedOut = confirmOutOfAreaZipDrip(flagged);
check(
  "confirmed-out: referral flagged, sends stay paused",
  confirmedOut.referralNeeded && zipDripSendsPaused(confirmedOut) &&
    (licensedGuardDiagnostic(confirmedOut) || "").includes("referral needed"),
  confirmedOut
);

// 2) FL agent + FL buyer -> normal
const g2 = evaluateLicensedStateGuard({
  licensedStates: ["FL"],
  zipDrip: { zipCodes: ["32073"], cityStateQueries: ["Orange Park, FL"] },
});
check("FL agent + FL buyer = in-area", g2.status === "in-area", g2);
check("in-area not paused", !zipDripSendsPaused(applyLicensedGuardToZipDrip({}, g2)));

// 3) FL+TX licensed agent + TX buyer -> normal
const g3 = evaluateLicensedStateGuard({ licensedStates: ["FL", "TX"], zipDrip: txDrip });
check("FL+TX agent + TX buyer = in-area", g3.status === "in-area", g3);

// 4) No licensed states configured -> unchanged
const g4 = evaluateLicensedStateGuard({ licensedStates: [], zipDrip: txDrip });
check("unconfigured = no blocking", g4.status === "unconfigured" && g4.outStates.length === 0, g4);
check(
  "unconfigured drip untouched/paused=false",
  !zipDripSendsPaused(applyLicensedGuardToZipDrip(txDrip, g4))
);

// ZIP-only criteria resolve to a state
const g5 = evaluateLicensedStateGuard({
  licensedStates: ["FL"],
  zipDrip: { zipCodes: ["78701"] },
});
check("ZIP-only TX criteria caught", g5.status === "out-of-area", g5);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
