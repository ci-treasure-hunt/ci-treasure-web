/**
 * I-209 A6: behavioural checks for events from public calendars (lib/intake/calendar.ts, lib/intake/place.ts).
 * No network, no database.
 *
 * Run:  npx tsx tests/unit/intake-calendar.check.ts        (exits non-zero on failure)
 */
import { calendarEntrySchema, entryLink, entryRef, guessType, looksOnline, splitTitle, toReadEvent, venueFields, type CalendarEntry } from "@/lib/intake/calendar";
import { checkEvent } from "@/lib/intake/check";
import { locationQueries, placeFromHit, regionCountry } from "@/lib/intake/place";
import { blockingReason, toFormData } from "@/lib/intake/save";
import { validateOrganizerEvent } from "@/lib/organizer-events";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

const entry: CalendarEntry = {
  title: "[Utrecht] Falling Softly with Alex Example",
  start_date: "2027-03-06",
  end_date: "2027-03-07",
  location: "Studio Example, Examplestraat 1, Utrecht",
  description: "Call +31 6 12345678. More: https://example.org/falling.",
  url: "",
  source: "Example calendar",
  region: "Netherlands",
  practice: "contact_improvisation",
};

console.log("--- entry ---");
check("valid", calendarEntrySchema.safeParse(entry).success, true);
check("bad date refused", calendarEntrySchema.safeParse({ ...entry, start_date: "6.3.2027" }).success, false);
check("bad practice refused", calendarEntrySchema.safeParse({ ...entry, practice: "x'; drop" }).success, false);
check("city in front of the title", splitTitle(entry.title), { title: "Falling Softly with Alex Example", place: "Utrecht" });
check("title without city", splitTitle("PDX CI +/- Festival"), { title: "PDX CI +/- Festival", place: "" });
check("link from the text", entryLink(entry), "https://example.org/falling");
check("own link first", entryLink({ ...entry, url: "https://example.org/own" }), "https://example.org/own");
check("online", looksOnline({ ...entry, location: "Zoom" }), true);
check("not online", looksOnline(entry), false);
check("same entry, same name", entryRef(entry), entryRef({ ...entry, description: "changed" }));
check("other day, other name", entryRef(entry) === entryRef({ ...entry, start_date: "2027-03-05" }), false);
check("two cities, two names", entryRef(entry) === entryRef({ ...entry, location: "Delft" }), false);

console.log("--- type ---");
for (const [title, type] of [
  ["Texel CI Jam Festival", "festival"],
  ["LBCI Fest", "festival"],
  ["5 Night CI Residential", "retreat"],
  ["The CI Gathering + Intensive", "intensive"],
  ["SomaticBODY Year Training", "training"],
  ["Wiener Winterjam", "long_jam"],
  ["WATA 1", "workshop"],
]) check(title, guessType(title), type);

console.log("--- place ---");
check("country code", regionCountry("Paris, FR"), "FR");
check("country name", regionCountry("Belgium"), "BE");
check("worldwide", regionCountry("Worldwide"), null);
check("queries", locationQueries("Studio Example, Examplestraat 1, Utrecht"), ["Studio Example, Examplestraat 1, Utrecht", "Examplestraat 1, Utrecht", "Utrecht"]);
check("no place", locationQueries("  "), []);
check("a link is no place", locationQueries("https://example.org"), []);
check("town", placeFromHit({ address: { town: "Tuscania", country_code: "it" } }), { city: "Tuscania", country: "IT" });
check("council name", placeFromHit({ address: { city: "City of Edinburgh", country_code: "gb" } }), { city: "Edinburgh", country: "GB" });
check("council only", placeFromHit({ address: { city: "Example Regional Council", village: "Magshimim", country_code: "il" } }), { city: "Magshimim", country: "IL" });
check("brackets left out", locationQueries("Plankgasse 42, Köln (c/o studio)")[0], "Plankgasse 42, Köln");
check("only a country", placeFromHit({ address: { country_code: "it" } }), null);

console.log("--- event ---");
const ready = checkEvent(toReadEvent(entry, { city: "Utrecht", country: "NL", source: "location" }), "2027-01-15", entry.description);
check("can be saved", blockingReason(ready.warnings), null);
check("passes the website's validation", validateOrganizerEvent(toFormData(ready.event, null, [])), null);
check("original text is not in the public description", ready.event.description, "");
check("address kept", ready.event.venue_address, entry.location);
check("no address from a guessed city", toReadEvent(entry, { city: "Utrecht", country: "NL", source: "title" }).venue_address, "");
check("venue name", venueFields("Rockingham Community Centre", "London"), { venue_name: "Rockingham Community Centre", venue_address: "" });
check("only the city again", venueFields("Delft, Netherlands", "Delft"), { venue_name: "", venue_address: "" });
const noPlace = checkEvent(toReadEvent(entry, null), "2027-01-15", "");
check("without a place it is not saved", blockingReason(noPlace.warnings), "the city or country is missing");

process.exit(failed ? 1 : 0);
