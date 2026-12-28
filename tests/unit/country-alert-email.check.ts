/**
 * Checks for supabase/functions/_shared/country-alert-email.ts (I-195): the country alert email.
 *
 * Run:  npx tsx tests/unit/country-alert-email.check.ts        (exits non-zero on failure)
 */
import assert from "node:assert/strict";
import { countryAlertEmail, type AlertEvent } from "../../supabase/functions/_shared/country-alert-email";

const token = "0b9f6d0e-1111-4222-8333-444455556666";
const event = (n: number, extra: Partial<AlertEvent> = {}): AlertEvent => ({
  shortId: `ab${n}`,
  title: `Jam ${n}`,
  startDate: "2027-03-05",
  endDate: "2027-03-07",
  city: "Kathmandu",
  ...extra,
});

const one = countryAlertEmail("Nepal", "nepal", token, [event(1)]);
assert.equal(one.subject, "New in Nepal: Jam 1");
assert.ok(one.text.includes("March 5, 2027 to March 7, 2027, Kathmandu"));
assert.ok(one.text.includes("https://citreasurehunt.com/events/ab1-jam-1"));

const single = countryAlertEmail("Nepal", "nepal", token, [event(1, { endDate: "2027-03-05", city: null })]);
assert.ok(single.text.includes("\nMarch 5, 2027\n"), "one day, no city: just the date");

const many = countryAlertEmail("the Philippines", "philippines", token, Array.from({ length: 11 }, (_, i) => event(i)));
assert.equal(many.subject, "11 new Contact Improvisation events in the Philippines");
assert.equal(many.text.match(/\/events\//g)?.length, 8, "long lists are capped");
assert.ok(many.text.includes("And 3 more."));

for (const mail of [one, single, many]) {
  assert.ok(mail.text.includes(`https://citreasurehunt.com/country-alerts/${token}`), "always a way to stop");
}

console.log("ALL PASS");
