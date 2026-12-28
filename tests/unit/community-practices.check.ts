/**
 * I-197: behavioural checks for sanitizeCommunityPractices (lib/practices.ts), which decides what
 * lands in communities.discipline from the public Add form and the admin editor.
 *
 * Run:  npx tsx tests/unit/community-practices.check.ts        (exits non-zero on failure)
 *
 * Same shape as community-links.check.ts, and run by the same "Unit checks" step in checks.yml.
 */
import { communityTypeLabel } from "@/lib/admin-communities";
import { sanitizeCommunityPractices } from "@/lib/practices";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`);
}

check("nothing picked falls back to CI", sanitizeCommunityPractices([]), ["contact_improvisation"]);
check("not an array falls back to CI", sanitizeCommunityPractices("water_dance"), ["contact_improvisation"]);
check("self-select values kept, in order", sanitizeCommunityPractices(["dance_improvisation", "water_dance"]), ["dance_improvisation", "water_dance"]);
check("duplicates collapse", sanitizeCommunityPractices(["bmc", "bmc"]), ["bmc"]);
check("unknown and free text dropped", sanitizeCommunityPractices(["yoga", "Tantra", 42, "butoh"]), ["butoh"]);
check("only unknown values fall back to CI", sanitizeCommunityPractices(["yoga"]), ["contact_improvisation"]);
check("curated tag already on the row survives", sanitizeCommunityPractices(["contact_improvisation", "aikido"], ["aikido"]), ["contact_improvisation", "aikido"]);
check("curated tag not on the row is dropped", sanitizeCommunityPractices(["contact_improvisation", "aikido"], []), ["contact_improvisation"]);

check("general type on a CI group is unchanged", communityTypeLabel("General CI Community", ["contact_improvisation", "water_dance"]), "General CI Community");
check("general type on a non-CI group reads as Community", communityTypeLabel("General CI Community", ["water_dance"]), "Community");
check("other types are unchanged", communityTypeLabel("Collective", ["water_dance"]), "Collective");
check("no type stays empty", communityTypeLabel(null, ["water_dance"]), null);

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILURE(S)`);
process.exit(failed === 0 ? 0 : 1);
