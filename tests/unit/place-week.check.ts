/**
 * I-133: checks for the week view on city pages.
 *
 * Run:  npx tsx tests/unit/place-week.check.ts        (exits non-zero on failure)
 */
import { buildWeekEntries, getWeek, type WeekSource } from "@/lib/place-week";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

const event = (over: Partial<WeekSource>): WeekSource => ({
  id: "e", href: "/events/e", title: "E", type: "jam", venue: null, startDate: "2027-01-07", endDate: "2027-01-07",
  startTime: "20:00:00", endTime: "23:30:00", availability: null, segments: null, ...over,
});

const jam = buildWeekEntries([event({ segments: [{ title: "Class", startTime: "20:00" }, { title: "Jam", startTime: "21:30" }] })]);
check("one-day event: one entry with its parts", jam.map((e) => [e.startDate, e.time, e.note]), [["2027-01-07", "20:00–23:30", "Class 20:00, Jam 21:30"]]);

const course = buildWeekEntries([event({
  type: "class", startDate: "2027-01-05", endDate: "2027-01-19", startTime: "20:15:00", endTime: "22:00:00",
  segments: [{ title: "Session 1", startDate: "2027-01-05" }, { title: "Session 2", startDate: "2027-01-12", cancelled: true }, { title: "Session 3", startDate: "2027-01-19" }],
})]);
check("course: only the sessions that take place", course.map((e) => [e.startDate, e.time]), [["2027-01-05", "20:15–22:00"], ["2027-01-19", "20:15–22:00"]]);
check("course: says it is booked as a whole", course[0].note, "Session 1 of a course booked as a whole");

const training = buildWeekEntries([event({
  type: "training", startDate: "2026-09-11", endDate: "2027-06-06",
  segments: [{ title: "Module 3", startDate: "2026-11-06", endDate: "2026-11-08" }, { title: "Module 4", startDate: "2027-03-12", endDate: "2027-03-14" }],
})]);
check("training in modules is absent between modules", getWeek(training, "2027-01-04").spanning, []);
check("training shows in the week of a module", getWeek(training, "2027-03-08").spanning.map((e) => e.note), ["Module 4"]);

const intensive = buildWeekEntries([event({ type: "intensive", startDate: "2027-01-02", endDate: "2027-01-08" })]);
check("multi-day event is listed once, already running", getWeek(intensive, "2027-01-04").spanning.length, 1);
check("multi-day event is not repeated on days", getWeek(intensive, "2027-01-04").days.flatMap((d) => d.entries), []);
check("multi-day event gone after its last day", getWeek(intensive, "2027-01-09").spanning, []);

const week = getWeek(buildWeekEntries([event({ id: "late" }), event({ id: "early", startTime: "10:00:00" })]), "2027-01-01");
check("seven days, across the month", [week.days.length, week.end], [7, "2027-01-07"]);
check("last day included, sorted by time", week.days[6].entries.map((e) => e.key), ["early", "late"]);

process.exit(failed ? 1 : 0);
