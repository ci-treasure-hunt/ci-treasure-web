// I-200: moving, calling off and renewing the dates of a series. Run: npx --yes tsx tests/unit/series-dates.check.ts
import assert from "node:assert/strict";

import {
  addedProblems, changedRows, dateProblems, describeShift, draftFrom, endDateFor, formatSeriesDay, laterRows,
  moveLater, staleWeekday, type SeriesDateRow,
} from "../../lib/series-dates";
import {
  commonMonthly, describeRhythm, firstRenewalDate, monthlyFrom, nextInRhythm, parseRhythm, planRhythm, rhythmRule, type Rhythm,
} from "../../lib/series-rhythm";

const TODAY = "2026-12-28";
const row = (startDate: string, over: Partial<SeriesDateRow> = {}): SeriesDateRow => ({
  id: startDate, title: "Monday Morning CI Class", startDate, endDate: startDate, startTime: "10:30:00",
  cancelled: false, updatedAt: "x", locked: false, ...over,
});
const set = (rows: SeriesDateRow[], id: string, date: string) => ({ ...draftFrom(rows), [id]: { date, cancelled: false } });

// Yoad's class: every second Monday, listed in the wrong weeks. One change plus "move them all".
const yoad = [
  row("2026-12-14", { locked: true }), row("2026-12-28", { cancelled: true }), row("2027-01-11"), row("2027-01-25"),
  row("2027-02-08"), row("2027-02-22"),
];
let draft = moveLater(yoad, set(yoad, "2027-01-11", "2027-01-18"), "2027-01-11", 7);
assert.deepEqual(yoad.map((r) => draft[r.id].date), [
  "2026-12-14", "2026-12-28", "2027-01-18", "2027-02-01", "2027-02-15", "2027-03-01",
]);
assert.equal(changedRows(yoad, draft).length, 4);
assert.deepEqual(dateProblems(yoad, draft, TODAY), {});
assert.equal(staleWeekday(yoad, draft), null);

// Weekly dates move onto each other's old days without a conflict; order of changes doesn't matter.
const weekly = [row("2027-01-05"), row("2027-01-12"), row("2027-01-19")];
draft = moveLater(weekly, set(weekly, "2027-01-05", "2027-01-12"), "2027-01-05", 7);
assert.deepEqual(dateProblems(weekly, draft, TODAY), {});
// Only this one: lands on its neighbour, so it is blocked.
assert.match(dateProblems(weekly, set(weekly, "2027-01-05", "2027-01-12"), TODAY)["2027-01-05"], /already has Tue, Jan 12, 2027/);
// Same day at another time is fine.
const two = [row("2027-01-05"), row("2027-01-12", { startTime: "19:00:00" })];
assert.deepEqual(dateProblems(two, set(two, "2027-01-05", "2027-01-12"), TODAY), {});

// A holiday stays put when the others move, and a date landing on it is blocked until resolved.
const holiday = [row("2027-01-05"), row("2027-01-12", { cancelled: true }), row("2027-01-19")];
assert.deepEqual(laterRows(holiday, draftFrom(holiday), "2027-01-05").map((r) => r.id), ["2027-01-19"]);
draft = moveLater(holiday, set(holiday, "2027-01-05", "2027-01-12"), "2027-01-05", 7);
assert.equal(draft["2027-01-12"].date, "2027-01-12");
assert.match(dateProblems(holiday, draft, TODAY)["2027-01-05"], /not happening/);
draft["2027-01-05"].cancelled = true;
assert.deepEqual(dateProblems(holiday, draft, TODAY), {});

// Past, empty and impossible dates.
for (const bad of ["2026-12-27", "", "2027-02-30"]) {
  assert.ok(dateProblems(weekly, set(weekly, "2027-01-05", bad), TODAY)["2027-01-05"], bad);
}
// Locked rows never change.
const locked = [row("2027-01-05", { locked: true })];
assert.equal(changedRows(locked, set(locked, "2027-01-05", "2027-01-06")).length, 0);

// New weekday: the title is pointed out.
assert.equal(staleWeekday(yoad, set(yoad, "2027-01-11", "2027-01-12")), "Monday");

assert.equal(endDateFor({ startDate: "2027-01-30", endDate: "2027-02-01" }, "2027-02-27"), "2027-03-01");
assert.equal(describeShift(7), "one week later");
assert.equal(describeShift(-1), "one day earlier");
assert.equal(describeShift(-14), "2 weeks earlier");
assert.equal(describeShift(10), "10 days later");
assert.equal(formatSeriesDay("2026-12-28", TODAY), "Mon, Dec 28");

const every2: Rhythm = { unit: "weeks", every: 2 };
// Renewal: unchanged series, exception on the last date (earlier and later), long lapsed.
assert.equal(firstRenewalDate("2027-06-21", every2, null, TODAY), "2027-07-05");
assert.equal(firstRenewalDate("2027-06-14", every2, "2027-07-05", TODAY), "2027-07-05");
assert.equal(firstRenewalDate("2027-06-28", every2, "2027-07-05", TODAY), "2027-07-05");
assert.equal(firstRenewalDate("2027-12-20", every2, "2027-07-05", TODAY), "2028-01-03");
assert.equal(firstRenewalDate("2026-10-05", every2, null, TODAY), "2026-12-28");

// Rhythms.
const weeks = (every: 1 | 2 | 3 | 4): Rhythm => ({ unit: "weeks", every });
for (const rule of ["FREQ=WEEKLY;INTERVAL=3", "FREQ=MONTHLY;BYDAY=1FR", "FREQ=MONTHLY;BYDAY=-1SU"]) {
  assert.equal(rhythmRule(parseRhythm(rule)!), rule);
}
assert.equal(parseRhythm("FREQ=DAILY"), null);
assert.equal(describeRhythm(monthlyFrom("2027-01-01")), "every first Friday of the month");
// The Seoul and Bonn-Beuel jams.
assert.deepEqual([1, 2, 3].reduce((d) => [...d, nextInRhythm(monthlyFrom("2027-01-01"), d[d.length - 1])], ["2027-01-01"]), [
  "2027-01-01", "2027-02-05", "2027-03-05", "2027-04-02",
]);
assert.deepEqual([1, 2, 3].reduce((d) => [...d, nextInRhythm(monthlyFrom("2027-01-24"), d[d.length - 1])], ["2027-01-24"]), [
  "2027-01-24", "2027-02-28", "2027-03-28", "2027-04-25",
]);
// A fifth weekday means the last one; December rolls over.
assert.equal(nextInRhythm(monthlyFrom("2027-01-29"), "2027-01-29"), "2027-02-26");
assert.equal(nextInRhythm(monthlyFrom("2027-12-03"), "2027-12-03"), "2028-01-07");
assert.equal(rhythmRule(commonMonthly(["2027-01-02", "2027-02-06", "2027-03-07"])!), "FREQ=MONTHLY;BYDAY=1SA");

const jam = ["2027-01-05", "2027-01-12", "2027-01-19", "2027-01-26", "2027-02-02"].map((d) => row(d));
const LIMIT = "2027-06-29";
const plan = (rows: SeriesDateRow[], r: Rhythm, start: string, end = "2027-02-02") => planRhythm(rows, r, start, end, LIMIT);
// Weekly to every two weeks: kept dates keep their event, the others go.
assert.deepEqual(plan(jam, weeks(2), "2027-01-05"), {
  moved: {}, removed: ["2027-01-12", "2027-01-26"], added: [], next: "2027-02-16",
});
// And back: the gaps are filled.
const thin = [jam[0], jam[2], jam[4]];
assert.deepEqual(plan(thin, weeks(1), "2027-01-05"), {
  moved: {}, removed: [], added: ["2027-01-12", "2027-01-26"], next: "2027-02-09",
});
// From a later date on: earlier dates stay.
assert.deepEqual(plan(jam, weeks(2), "2027-01-19").removed, ["2027-01-26"]);
// New weekday, weekly: every date moves by a day, including the one just before the start.
assert.deepEqual(plan(jam, weeks(1), "2027-01-06", "2027-02-03"), {
  moved: Object.fromEntries(jam.map((r) => [r.id, `${r.startDate.slice(0, 8)}${String(Number(r.startDate.slice(8)) + 1).padStart(2, "0")}`])),
  removed: [], added: [], next: "2027-02-10",
});
// Weekly to monthly: first Tuesdays stay.
assert.deepEqual(plan(jam, monthlyFrom("2027-01-05"), "2027-01-05").removed, ["2027-01-12", "2027-01-19", "2027-01-26"]);
// A cancelled date stays and nothing is planned on top of it.
const withHoliday = [jam[0], row("2027-01-12", { cancelled: true }), jam[2]];
assert.deepEqual(plan(withHoliday, weeks(1), "2027-01-05", "2027-01-19"), { moved: {}, removed: [], added: [], next: "2027-01-26" });
// An exception falls back into the rhythm.
assert.deepEqual(plan([jam[0], row("2027-01-14"), jam[2]], weeks(1), "2027-01-05", "2027-01-19").moved, { "2027-01-14": "2027-01-12" });
// Nothing is added beyond the six-month limit.
assert.deepEqual(planRhythm([jam[0]], weeks(1), "2027-01-05", "2027-01-19", "2027-01-12").added, ["2027-01-12"]);

// Removed dates no longer block their day; added ones are checked too.
const dropped = { ...draftFrom(jam), "2027-01-12": { date: "2027-01-12", cancelled: false, removed: true } };
assert.deepEqual(addedProblems(jam, dropped, ["2027-01-12"], TODAY, LIMIT), {});
assert.deepEqual(Object.keys(addedProblems(jam, dropped, ["2027-01-05", "", "2027-07-01", "2027-01-13", "2027-01-13"], TODAY, LIMIT)), ["0", "1", "2", "4"]);
assert.equal(changedRows(jam, dropped).length, 1);

console.log("series-dates: ok");
