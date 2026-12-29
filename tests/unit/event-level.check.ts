/**
 * I-073: checks for the level filter.
 *
 * Run:  npx tsx tests/unit/event-level.check.ts        (exits non-zero on failure)
 */
import { EVENT_LEVELS, matchesLevels, parseLevels } from "@/lib/event-level";
import { LEVEL_OPTIONS } from "@/lib/organizer-events";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

const all = ["all_levels", "beginner", "intermediate", "advanced", "mixed", null, undefined];
const matched = (selected: string[]) => all.filter((level) => matchesLevels({ level }, selected));

check("the filter offers the same levels as the event form", EVENT_LEVELS.map((l) => l.value), LEVEL_OPTIONS.filter(Boolean));
check("nothing selected keeps every event", matched([]).length, all.length);
check("one level", matched(["beginner"]), ["beginner"]);
check("all levels includes the retired 'mixed'", matched(["all_levels"]), ["all_levels", "mixed"]);
check("two levels are combined with or", matched(["intermediate", "advanced"]), ["intermediate", "advanced"]);
check("events without a level match no selection", matched(EVENT_LEVELS.map((l) => l.value)), ["all_levels", "beginner", "intermediate", "advanced", "mixed"]);
check("the URL value is cleaned", parseLevels("advanced,nonsense,beginner,"), ["beginner", "advanced"]);
check("no URL value", [parseLevels(null), parseLevels("")], [[], []]);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
