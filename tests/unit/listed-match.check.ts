/**
 * I-141: behavioural checks for similarTitles (lib/listed-match.ts), the fuzzy title match behind
 * the MCP connector's check_listed and submit_event duplicate check.
 *
 * Run:  npx tsx tests/unit/listed-match.check.ts        (exits non-zero on failure)
 *
 * The "should match" pairs are real misses from an agent research batch on 2026-12-22: the same
 * event on the same start date, titled by the organizer one way and listed by us another.
 */
import { similarTitles } from "@/lib/listed-match";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

console.log("--- same event, same start date, different wording: match ---");
check(
  "Riding Momentum",
  similarTitles("Riding Momentum — 5 days Intensive CI Workshop", "Riding Momentum with Hugh Stanier", true),
  true,
);
check(
  "Dancing the Flowing Arc",
  similarTitles("Deep Dive into CI — Module 4: Dancing the Flowing Arc", "Dancing the Flowing Arc with Simonetta Alessandri", true),
  true,
);
check(
  "Training Ground Goa (already matched before)",
  similarTitles("Training Ground Goa — Feldenkrais & CI", "Training Ground Goa: Feldenkrais & CI", true),
  true,
);

console.log("--- same wording rule still needs 60% when the dates differ ---");
check(
  "Riding Momentum, different start date",
  similarTitles("Riding Momentum — 5 days Intensive CI Workshop", "Riding Momentum with Hugh Stanier", false),
  false,
);
check(
  "near-identical titles a few days apart",
  similarTitles("Portugal Contact Festival 2027", "Portugal Contact Festival", false),
  true,
);

console.log("--- different events on the same date: the same-day rule adds no match ---");
// Pairs from a scan of all same-day events in the DB (2026-12-22), plus generic workshops.
check(
  "Berlin: morning jam vs a different Friday class",
  similarTitles("Contact Improvisation Jam Berlin - Friday Morning (Weekly)", "Friday Night Underscore Berlin", true),
  false,
);
check(
  "two New Year events in different places",
  similarTitles("Embodied New Year Silent Retreat", "Emerging Hearts New Year's Eve Residential CI Jam 2026/27", true),
  false,
);
check(
  "format words alone don't count",
  similarTitles("5 Day Intensive Workshop Lisbon", "Intensive Workshop Weekend Porto", true),
  false,
);
check(
  "one shared place name only",
  similarTitles("Lisbon Contact Jam", "Spirals and Falls Lisbon", true),
  false,
);

if (failed) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");
