// I-200: moving, calling off and renewing the dates of a series. Run: npx --yes tsx tests/unit/series-dates.check.ts
import assert from "node:assert/strict";

import {
  changedRows, dateProblems, describeShift, draftFrom, endDateFor, firstRenewalDate, formatSeriesDay, laterRows,
  moveLater, staleWeekday, type SeriesDateRow,
} from "../../lib/series-dates";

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

// Renewal: unchanged series, exception on the last date (earlier and later), long lapsed.
assert.equal(firstRenewalDate("2027-06-21", 14, null, TODAY), "2027-07-05");
assert.equal(firstRenewalDate("2027-06-14", 14, "2027-07-05", TODAY), "2027-07-05");
assert.equal(firstRenewalDate("2027-06-28", 14, "2027-07-05", TODAY), "2027-07-05");
assert.equal(firstRenewalDate("2027-12-20", 14, "2027-07-05", TODAY), "2028-01-03");
assert.equal(firstRenewalDate("2026-10-05", 14, null, TODAY), "2026-12-28");

console.log("series-dates: ok");
