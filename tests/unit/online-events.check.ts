/**
 * I-191: behavioural checks for online events. An online program has no place: the form accepts it
 * without city/country but asks for a timezone, display helpers say "Online" instead of a broken
 * "null, Online", and no Facebook group is suggested for it.
 *
 * Run:  npx tsx tests/unit/online-events.check.ts        (exits non-zero on failure)
 *
 * Same shape as event-validation.check.ts, and run by the same "Unit checks" step in checks.yml.
 */
import {
  SELF_PACED_LABEL,
  buildEventFallbackDescription,
  formatEventDateRange,
  getEventLocation,
  looksOnline,
  normalizeEventFormat,
} from "@/lib/event-display";
import { fbGroupsForEvent } from "@/lib/fb-groups";
import {
  applySelfPacedDates,
  createEmptyOrganizerEventFormData,
  validateOrganizerEvent,
  type OrganizerEventFormData,
} from "@/lib/organizer-events";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

function form(overrides: Partial<OrganizerEventFormData>): OrganizerEventFormData {
  return {
    ...createEmptyOrganizerEventFormData(),
    title: "Moving with the land",
    type: "training",
    startDate: "2027-01-10",
    endDate: "2027-06-30",
    discipline: ["contact_improvisation"],
    ...overrides,
  };
}

const create = { enforceMinDuration: true, optionalSingleDayTime: true };

console.log("--- validation ---");
check(
  "online event without city/country but with a timezone is accepted",
  validateOrganizerEvent(form({ format: "online", timezone: "Europe/London" }), create),
  null,
);
check(
  "online event without a timezone is refused",
  validateOrganizerEvent(form({ format: "online", timezone: "" }), create),
  "Pick the timezone your live sessions run in.",
);
check(
  "online event with a made-up timezone is refused",
  validateOrganizerEvent(form({ format: "online", timezone: "Mars/Olympus" }), create),
  "Pick a timezone from the list.",
);
check(
  "in-person event still needs a city",
  validateOrganizerEvent(form({ format: "in_person", country: "DE" }), create),
  "City is required.",
);
check(
  "hybrid event still needs a city",
  validateOrganizerEvent(form({ format: "hybrid", country: "DE" }), create),
  "City is required.",
);

console.log("--- display ---");
check("unknown format falls back to in_person", normalizeEventFormat("zoom"), "in_person");
check("online location reads Online", getEventLocation({ city: null, country: null, format: "online" }), "Online");
check(
  "in-person location unchanged",
  getEventLocation({ city: "Berlin", country: "DE", format: "in_person" }),
  "Berlin, Germany",
);
check(
  "fallback description for an online event",
  buildEventFallbackDescription("training", null, null).startsWith("A Contact Improvisation training online."),
  true,
);

console.log("--- self-paced ---");
const sp = applySelfPacedDates(
  form({ format: "online", selfPaced: true, type: "class", startDate: "", endDate: "", startTime: "18:00" }),
  "2026-12-08",
  "2027-03-31",
);
check("self-paced runs from today to the listing end", [sp.startDate, sp.endDate], ["2026-12-08", "2027-03-31"]);
check("self-paced drops times and repeats", [sp.startTime, sp.endTime, sp.repeat], ["", "", ""]);
check("self-paced gets UTC when no timezone is given", sp.timezone, "UTC");
check("self-paced class spanning months is accepted (no timezone asked)", validateOrganizerEvent(sp, create), null);
check(
  "self-paced keeps an earlier start on edit",
  applySelfPacedDates(form({ format: "online", selfPaced: true, startDate: "2026-12-01" }), "2026-12-20", "2027-03-31").startDate,
  "2026-12-01",
);
check(
  "self-paced is ignored for an in-person event",
  applySelfPacedDates(form({ format: "in_person", selfPaced: true }), "2026-12-08", "2027-03-31").selfPaced,
  false,
);
check(
  "self-paced shows a label instead of dates",
  formatEventDateRange({ startDate: "2026-12-08", endDate: "2027-03-31", selfPaced: true }),
  SELF_PACED_LABEL,
);
check("'Online' typed as a city means online", [looksOnline("Online"), looksOnline(" zoom "), looksOnline("on line")], [true, true, true]);
check("a real city is not online", [looksOnline("Berlin"), looksOnline("Online Studio Berlin")], [false, false]);

console.log("--- facebook groups ---");
check(
  "no Facebook group for an online program, however long",
  fbGroupsForEvent({ country: null, startDate: "2027-01-10", endDate: "2027-06-30", format: "online" }).length,
  0,
);

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
