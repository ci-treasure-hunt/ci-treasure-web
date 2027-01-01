/**
 * I-197: which practice a non-CI community page points to (lib/practice-family.ts).
 *
 * Run:  npx tsx tests/unit/practice-family.check.ts        (exits non-zero on failure)
 */
import { neighborPracticeFamily, ownCountryFirst, relatedNeighborPractices } from "@/lib/practice-family";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`);
}

const water = ["water_dance", "aquatic_bodywork"];
check("a CI group keeps the country view", neighborPracticeFamily(["contact_improvisation"]), null);
check("CI plus water keeps the country view", neighborPracticeFamily(["water_dance", "contact_improvisation"]), null);
check("no tags means CI", [neighborPracticeFamily([]), neighborPracticeFamily(null)], [null, null]);
check("axis points to its page", neighborPracticeFamily(["axis_syllabus"]), { practices: ["axis_syllabus"], label: "Axis Syllabus", path: "/axis-syllabus" });
check("water dance covers bodywork", neighborPracticeFamily(["water_dance"])?.practices, water);
check("bodywork covers water dance", neighborPracticeFamily(["aquatic_bodywork"])?.path, "/water-dance");
check("a practice with a page wins over one without", neighborPracticeFamily(["contemporary_dance", "axis_syllabus"])?.path, "/axis-syllabus");
check("a practice without a page still works", neighborPracticeFamily(["contemporary_dance"]), { practices: ["contemporary_dance"], label: "Contemporary Dance", path: null });
check("webhook: CI alone touches no practice", relatedNeighborPractices(["contact_improvisation"]), []);
check("webhook: water touches both water tags once", relatedNeighborPractices(["contact_improvisation", ...water]), water);
const events = [{ id: 1, country: "FR" }, { id: 2, country: "IT" }, { id: 3, country: null }, { id: 4, country: "IT" }];
check("own country first, dates kept", ownCountryFirst(events, "IT").map((e) => e.id), [2, 4, 1, 3]);
check("worldwide group: by date only", ownCountryFirst(events, null).map((e) => e.id), [1, 2, 3, 4]);

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
