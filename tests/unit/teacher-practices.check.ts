/**
 * I-197: who shows on /teachers under which practice, and with which roles (lib/practices.ts,
 * deriveRoles in lib/teachers.ts). The default CI directory must not change.
 *
 * Run:  npx tsx tests/unit/teacher-practices.check.ts        (exits non-zero on failure)
 */
import { isNeighborPracticeTeacher, listedPractices, matchesPractices, rolesFor } from "@/lib/practices";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`);
}

const CI = "contact_improvisation";
check("yoga is not a listed practice", listedPractices([CI, "yoga", "water_dance"]), [CI, "water_dance"]);
check("no tags", listedPractices(null), []);
check("Axis teacher is admitted", isNeighborPracticeTeacher({ is_teacher: true, discipline: ["axis_syllabus"] }), true);
check("yoga teacher is not", isNeighborPracticeTeacher({ is_teacher: true, discipline: ["yoga"] }), false);
check("CI alone does not count as a neighbor", isNeighborPracticeTeacher({ is_teacher: true, discipline: [CI] }), false);
check("not a teacher", isNeighborPracticeTeacher({ is_teacher: false, discipline: ["bmc"] }), false);

const axisOnly = { inCiList: false, practices: ["axis_syllabus"], roles: ["teacher"], ciRoles: [] };
const axisWhoOrganizesCi = { inCiList: true, practices: ["axis_syllabus"], roles: ["teacher", "organizer"], ciRoles: ["organizer"] };
const ciAndWater = { inCiList: true, practices: [CI, "water_dance"], roles: ["teacher"], ciRoles: ["teacher"] };
const ciMusician = { inCiList: true, practices: [], roles: ["musician"], ciRoles: ["musician"] };
const all = [axisOnly, axisWhoOrganizesCi, ciAndWater, ciMusician];
const shown = (selected: string[]) => all.map((p) => matchesPractices(p, selected));
check("CI view is the CI directory", shown([CI]), [false, true, true, true]);
check("Axis view", shown(["axis_syllabus"]), [true, true, false, false]);
check("two practices are either-or", shown(["axis_syllabus", "water_dance"]), [true, true, true, false]);
check("all practices", shown([]), [true, true, true, true]);
check("CI view keeps the CI role", rolesFor(axisWhoOrganizesCi, [CI]), ["organizer"]);
check("Axis view shows the teacher", rolesFor(axisWhoOrganizesCi, ["axis_syllabus"]), ["teacher", "organizer"]);

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILURE(S)`);
process.exit(failed === 0 ? 0 : 1);
