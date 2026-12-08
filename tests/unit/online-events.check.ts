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
  buildEventFallbackDescription,
  getEventLocation,
  normalizeEventFormat,
} from "@/lib/event-display";
import { fbGroupsForEvent } from "@/lib/fb-groups";
import {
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

console.log("--- facebook groups ---");
check(
  "no Facebook group for an online program, however long",
  fbGroupsForEvent({ country: null, startDate: "2027-01-10", endDate: "2027-06-30", format: "online" }).length,
  0,
);

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
