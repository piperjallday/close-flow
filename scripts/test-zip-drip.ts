/**
 * End-to-end verification for pullLiveMatchesForZipDrip across lead profiles.
 * Run: npx tsx scripts/test-zip-drip.ts
 */
import {
  pullLiveMatchesForZipDrip,
  enrichLeadProfile,
  analyzeTextForLeadProfile,
} from "../src/lib/zipDripEngine";

const scenarios = [
  {
    name: "1) Standard FL home buyer, multi-ZIP, max $200,600",
    params: { zipCodes: ["32177", "32148", "32656", "32007"], maxPrice: 200600 },
  },
  {
    name: "2) Land buyer, wantLand, max $35,000",
    params: { zipCodes: ["32073", "32068", "32043"], wantLand: true, maxPrice: 35000 },
  },
  {
    name: "3) Out-of-state buyer, WV ZIPs",
    params: { zipCodes: ["25428", "25413"] },
  },
  {
    name: "4) City & state only, Austin, TX",
    params: { cityStateQueries: ["Austin, TX"] },
  },
];

async function main() {
  let failures = 0;
  for (const sc of scenarios) {
    const started = Date.now();
    const matches = await pullLiveMatchesForZipDrip({ ...sc.params, limit: 16 });
    const withUrl = matches.filter((m) => m.listingUrl).length;
    const withImg = matches.filter((m) => m.imageUrl).length;
    console.log(
      `\n${sc.name}\n  -> ${matches.length} listings (${withUrl} with listingUrl, ${withImg} with imageUrl) in ${Date.now() - started}ms`
    );
    for (const m of matches.slice(0, 3)) {
      console.log(
        `     $${m.price.toLocaleString()} ${m.beds}bd/${m.baths}ba ${m.address}\n       ${m.listingUrl}\n       ${m.imageUrl}`
      );
    }
    if (matches.length === 0 || withUrl === 0) failures += 1;
  }

  console.log("\nProfile parsing checks:");
  const checks: Array<[string, string | undefined]> = [
    ["Looking for a half acre lot under 30k near Orange Park", undefined],
    ["I want to buy a 3 bed house in Boise, ID under 450k", undefined],
    ["searching for land in Inwood WV, budget $35,000", undefined],
    ["We are looking in Austin, 3/2 rancher, pre-approved", "5125551234"],
    ["thinking about selling my house, what is it worth", undefined],
  ];
  for (const [text, phone] of checks) {
    const p = await enrichLeadProfile(text, { phone });
    console.log(
      `  "${text}"\n    role=${p.role} towns=${JSON.stringify(p.towns)} zips=${JSON.stringify(p.zipCodes)} cityState=${JSON.stringify(p.cityStateQueries)} max=${p.maxPrice} beds=${p.minBeds} wantLand=${p.wantLand} kw=${JSON.stringify(p.keywords)} signal=${p.hasSignal}`
    );
  }
  console.log(
    "  photo-format unit:",
    analyzeTextForLeadProfile("land under $30,000 in 32073").zipCodes
  );

  console.log(failures === 0 ? "\nALL SCENARIOS PASS" : `\n${failures} SCENARIO(S) RETURNED 0`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
