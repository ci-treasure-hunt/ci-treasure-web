/**
 * I-198: behavioural checks for the per-date length rule in validateOrganizerEvent
 * (lib/organizer-events.ts). A repeating event's end date is the end of one date, and a one-off
 * jam or class runs a few hours; a share with its end date years out must be refused.
 *
 * Run:  npx tsx tests/unit/event-validation.check.ts        (exits non-zero on failure)
 *
 * Same shape as url-safety.check.ts, and run by the same "Unit checks" step in checks.yml.
 */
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
    title: "Test event",
    city: "Seoul",
    country: "KR",
    discipline: ["contact_improvisation"],
    startTime: "18:30",
    ...overrides,
  };
}

const create = { enforceMinDuration: true, optionalSingleDayTime: true };
const isLengthError = (msg: string | null) => Boolean(msg && /one date only|lasts a few hours/.test(msg));

console.log("--- repeating events ---");
// The live case: first Friday monthly, entered as a list of dates, end date ten years out.
check(
  "monthly jam with a 10-year end date is refused",
  isLengthError(
    validateOrganizerEvent(
      form({
        type: "jam",
        startDate: "2027-01-01",
        endDate: "2036-12-26",
        repeat: "dates",
        repeatDates: "2027-02-05, 2027-03-05, 2027-04-02",
      }),
      create,
    ),
  ),
  true,
);
check(
  "monthly jam on one evening passes",
  validateOrganizerEvent(
    form({ type: "jam", startDate: "2027-01-01", endDate: "2027-01-01", repeat: "dates", repeatDates: "2027-02-05" }),
    create,
  ),
  null,
);
check(
  "weekly jam running overnight passes",
  validateOrganizerEvent(
    form({ type: "jam", startDate: "2027-01-01", endDate: "2027-01-02", repeat: "weekly", repeatUntil: "2027-02-26" }),
    create,
  ),
  null,
);
check(
  "weekly class with end date at repeat-until is refused",
  isLengthError(
    validateOrganizerEvent(
      form({
        type: "class",
        dropIn: "yes",
        startDate: "2027-01-05",
        endDate: "2027-03-30",
        repeat: "weekly",
        repeatUntil: "2027-03-30",
      }),
      create,
    ),
  ),
  true,
);

console.log("--- one-off jam / class ---");
check(
  "one-off jam over three weeks is refused",
  isLengthError(validateOrganizerEvent(form({ type: "jam", startDate: "2027-01-01", endDate: "2027-01-22" }), create)),
  true,
);
check(
  "weekend jam passes",
  validateOrganizerEvent(form({ type: "jam", startDate: "2027-01-01", endDate: "2027-01-03" }), create),
  null,
);
check(
  "a long festival is not affected",
  validateOrganizerEvent(form({ type: "festival", startDate: "2027-07-01", endDate: "2027-07-20" }), create),
  null,
);

console.log("--- edit never re-checks ---");
check(
  "editing a class series row that spans weeks passes",
  validateOrganizerEvent(form({ type: "class", startDate: "2027-01-05", endDate: "2027-03-30" })),
  null,
);

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
