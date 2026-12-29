/**
 * I-073: checks for the date range filter.
 *
 * Run:  npx tsx tests/unit/event-date-range.check.ts        (exits non-zero on failure)
 */
import { matchesDateRange, normalizeDateRange, parseDateParam } from "@/lib/event-date-range";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

check(
  "only real dates pass, half-typed years do not",
  ["2027-03-10", "0002-03-10", "0202-03-10", "2027-02-30", "2027-3-1", "x", "", null].map(parseDateParam),
  ["2027-03-10", "", "", "", "", "", "", ""],
);
check("swapped dates are put in order", normalizeDateRange("2027-03-24", "2027-03-10"), { from: "2027-03-10", to: "2027-03-24" });
check("an open end stays open", normalizeDateRange("2027-03-24", ""), { from: "2027-03-24", to: "" });

const trip = { from: "2027-03-10", to: "2027-03-24" };
const ev = (startDate: string, endDate: string, more = {}) => ({ startDate, endDate, ...more });
const cases = [
  ["ends on arrival day", ev("2027-03-01", "2027-03-10"), true, false],
  ["ended the day before", ev("2027-03-01", "2027-03-09"), false, false],
  ["exactly the range", ev("2027-03-10", "2027-03-24"), true, true],
  ["inside", ev("2027-03-15", "2027-03-19"), true, true],
  ["starts on the last day, runs on", ev("2027-03-24", "2027-03-31"), true, false],
  ["starts the day after", ev("2027-03-25", "2027-03-31"), false, false],
  ["longer than the range", ev("2027-03-01", "2027-04-30"), true, false],
] as const;
for (const [label, event, overlap, fits] of cases) {
  check(label, [matchesDateRange(event, trip), matchesDateRange(event, trip, true)], [overlap, fits]);
}

const series = { classSeries: { sessions: 6, weeks: 6, weekdays: [1] } as never };
check("a class series already running can't be joined", matchesDateRange(ev("2027-03-01", "2027-04-12", series), trip), false);
check("a class series starting in the range", matchesDateRange(ev("2027-03-15", "2027-04-26", series), trip), true);
check("a self-paced course has no dates to match", matchesDateRange(ev("2027-01-01", "2027-12-31", { selfPaced: true }), trip), false);
check("no range: everything passes", matchesDateRange(ev("2027-01-01", "2027-12-31", { selfPaced: true }), { from: "", to: "" }), true);
check("only from", ["2027-03-09", "2027-03-10"].map((d) => matchesDateRange(ev(d, d), { from: "2027-03-10", to: "" })), [false, true]);
check("only to", ["2027-03-24", "2027-03-25"].map((d) => matchesDateRange(ev(d, d), { from: "", to: "2027-03-24" })), [true, false]);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
