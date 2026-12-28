/**
 * I-199: checks for the sold-out status.
 *
 * Run:  npx tsx tests/unit/event-availability.check.ts        (exits non-zero on failure)
 */
import { readFileSync } from "node:fs";

import { eventStatusBadge, normalizeAvailability, shownAvailability, type EventAvailability } from "@/lib/event-availability";
import { collapseRecurringSeries, type EventListItem } from "@/lib/event-display";
import { buildRichCaption, soldOutText } from "../../supabase/functions/_shared/announce-format";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

const TODAY = "2027-01-10";
const base = { type: "workshop", startDate: "2027-02-01", endDate: "2027-02-03", cancelled: false, availability: null };
const label = (e: Partial<Parameters<typeof eventStatusBadge>[0]>) => eventStatusBadge({ ...base, ...e }, TODAY)?.label ?? null;

check("unknown values become null", ["", "open", undefined, "sold_out"].map(normalizeAvailability), [null, null, null, "sold_out"]);
check("no status: no badge", label({}), null);
check("sold out", label({ availability: "sold_out" }), "Sold out");
check("waiting list says sold out too", label({ availability: "waitlist" }), "Sold out · Waiting list");
check("cancelled wins", label({ availability: "sold_out", cancelled: true }), "Cancelled");
check("ended event: no badge", label({ availability: "sold_out", startDate: "2027-01-01", endDate: "2027-01-05" }), null);
check("running event keeps it", label({ availability: "sold_out", startDate: "2027-01-08", endDate: "2027-01-12" }), "Sold out");
check(
  "started class series: booking closed instead",
  shownAvailability({ type: "class", startDate: "2027-01-01", endDate: "2027-03-01", availability: "sold_out" }, TODAY),
  null,
);

const date = (day: string, availability: EventAvailability | null, cancelled = false) =>
  ({ ...base, id: day, startDate: day, endDate: day, availability, cancelled, recurringSeriesId: "s" }) as unknown as EventListItem;
const lead = (events: EventListItem[]) => {
  const [first, ...rest] = collapseRecurringSeries(events);
  return [rest.length, first.startDate, eventStatusBadge(first, TODAY)?.label ?? null];
};
const mixed = [date("2027-02-01", "sold_out"), date("2027-02-08", null), date("2027-02-15", "waitlist")];
check("series, next date full, later open", lead(mixed), [0, "2027-02-01", "Next date sold out"]);
check("series, every date full", lead([mixed[0], mixed[2]]), [0, "2027-02-01", "Sold out"]);
check("series, only other date is cancelled", lead([mixed[0], date("2027-02-08", null, true)]), [0, "2027-02-01", "Sold out"]);
check("series, next date open, later full", lead([mixed[1], mixed[2]]), [0, "2027-02-08", null]);
check("filter on: next open date leads", lead(mixed.filter((e) => !e.availability)), [0, "2027-02-08", null]);

const ev = {
  type: "workshop", title: "T", short_id: "abcd", country: "DE", start_date: "2027-02-01", end_date: "2027-02-03",
  price: null, level: null, discipline: null,
};
check("Telegram: open post has no line", buildRichCaption(ev, [], "Berlin").includes("Sold out"), false);
check("Telegram: waiting list line", buildRichCaption({ ...ev, availability: "waitlist" }, [], "Berlin").split("\n")[3], "🎟️ Sold out, waiting list open");
check("Telegram: cancelled wins", soldOutText({ availability: "sold_out", cancelled: true }), null);

// Not importable here (server-only modules), so read the source: one full date must not mark others.
const actions = readFileSync("app/events/actions.ts", "utf8");
const propagated = actions.slice(actions.indexOf("const SERIES_PROPAGATED_COLUMNS"), actions.indexOf("] as const;"));
check("'apply to series' copies something", propagated.includes('"title"'), true);
check("'apply to series' leaves the status alone", propagated.includes("availability"), false);
check("new series dates start open", readFileSync("lib/series.ts", "utf8").includes("availability"), false);

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILURE(S)`);
process.exit(failed === 0 ? 0 : 1);
