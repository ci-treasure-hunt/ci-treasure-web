/**
 * I-209: behavioural checks for the event intake machine: the guide sections in the prompt
 * (lib/intake/prompt.ts), the checks on the model's answer (lib/intake/check.ts), Telegram messages
 * (lib/intake/telegram.ts) and the bot's answers (lib/intake/answer.ts). Calls no model and no Telegram.
 *
 * Run:  npx tsx tests/unit/intake.check.ts        (exits non-zero on failure)
 */
import { describeEvent } from "@/lib/intake/answer";
import { checkEvent, type Warning } from "@/lib/intake/check";
import { htmlToText, linksToOpen } from "@/lib/intake/page";
import { guideSection, systemPrompt } from "@/lib/intake/prompt";
import { blockingReason, isSameEvent, toFormData, type SaveOutcome } from "@/lib/intake/save";
import type { ReadEvent } from "@/lib/intake/schema";
import { decide, ownEventIds, postFromParts, toPosts, type TelegramMessage } from "@/lib/intake/telegram";
import { validateOrganizerEvent } from "@/lib/organizer-events";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

const good: ReadEvent = {
  title: "Falling Softly with Alex Example",
  type: "workshop",
  start_date: "2027-03-06", // a Saturday
  end_date: "2027-03-07",
  start_weekday: "saturday",
  end_weekday: "sunday",
  year_stated: true,
  recurring: false,
  start_time: "10:00",
  end_time: "16:00",
  format: "in_person",
  timezone: "",
  timezone_stated: false,
  city: "Berlin",
  country: "DE",
  venue_name: "",
  venue_address: "",
  practices: ["contact_improvisation"],
  description: "A weekend about falling.",
  prices: [{ amount: 120, currency: "EUR", description: "", valid_from: "", valid_through: "" }],
  price_notes: "",
  links: [{ type: "website", url: "example.org/falling" }],
  features: [],
  level: "",
  languages: [],
  people: [],
  contact_email: "",
  contact_phones: [],
  notes: "",
};
const text = "Falling Softly, more on www.example.org/falling";
const warnings = (change: Partial<ReadEvent>, source = text) => checkEvent({ ...good, ...change }, "2027-01-15", source).warnings;

console.log("--- warnings ---");
check("complete event", warnings({}), []);
check("printed weekday does not fit the date", warnings({ start_date: "2027-03-05" }), ["weekday_mismatch"]);
check("no date", warnings({ start_date: "", end_date: "" }), ["no_date"]);
check("a day that does not exist", warnings({ start_date: "2027-02-30" }), ["bad_date"]);
check("end before start", warnings({ end_date: "2027-02-28" }), ["end_before_start"]);
check("already over", warnings({ start_date: "2027-01-09", end_date: "2027-01-10" }), ["date_passed"]);
check("running since before the post", warnings({ start_date: "2027-01-09", end_date: "2027-01-17" }), []);
check("year not stated", warnings({ year_stated: false }), ["year_not_stated"]);
check("weekly jam needs no year", warnings({ year_stated: false, recurring: true }), []);
check("no country", warnings({ country: "" }), ["no_place"]);
const online = { format: "online" as const, city: "", country: "", timezone: "Europe/Berlin", timezone_stated: true };
check("online needs no place", warnings(online), []);
check("online without a time zone", warnings({ ...online, timezone: "" }), ["no_timezone"]);
check("a time zone that does not exist", warnings({ ...online, timezone: "Europe/Nowhere" }), ["no_timezone"]);
check("abbreviation is not a time zone", warnings({ ...online, timezone: "EST" }), ["no_timezone"]);
check("time zone assumed", warnings({ ...online, timezone_stated: false }), ["timezone_assumed"]);
check("no price", warnings({ prices: [] }), ["no_price"]);
check("link only on the flyer", warnings({}, ""), ["link_not_in_text"]);
check("unsafe link", warnings({ links: [{ type: "website", url: "javascript:alert(1)" }] }), ["link_removed", "no_link"]);
check("phone number in the description", warnings({ description: "Call +49 170 1234567" }), ["contact_in_text"]);

check("a date is not a phone number", warnings({ notes: "Next is 2027-03-06, then 2027-04-03." }), []);

const contact = { contact_email: "alex@example.org", contact_phones: [{ channel: "phone" as const, number: "+49 170 1234567" }] };
check("contacts from the text", warnings(contact, `${text}, alex@example.org, +49 (170) 123-4567`), []);
check("contacts only in the image", warnings(contact), ["contact_not_in_text"]);
check("number without country code", warnings({ contact_phones: [{ channel: "phone", number: "0170 1234567" }] }), ["contact_unusable"]);

console.log("--- cleaned values ---");
const cleaned = checkEvent({ ...good, end_date: "", start_time: "25:00" }, "2027-01-15", text).event;
check("missing end is the start", cleaned.end_date, "2027-03-06");
check("time zone only for online events", checkEvent({ ...good, timezone: "Europe/Berlin" }, "2027-01-15", text).event.timezone, "");
check("impossible time is dropped", cleaned.start_time, "");
check("link gets https", cleaned.links[0].url, "https://example.org/falling");

console.log("--- prompt ---");
check("one guide section only", guideSection("TITLE").includes("DESCRIPTION\n"), false);
check("section keeps its rules", guideSection("DESCRIPTION").includes("American spelling"), true);
check("no tool instructions in the prompt", /submit_event|search_venues|_slugs/.test(systemPrompt()), false);

console.log("--- Telegram messages ---");
const message = (change: Partial<TelegramMessage>): TelegramMessage => ({
  message_id: 5,
  date: Date.UTC(2027, 0, 15, 12) / 1000,
  chat: { id: -1 },
  ...change,
});
const photo = (id: string) => [
  { file_id: `${id}-small`, width: 90, height: 90 },
  { file_id: `${id}-big`, width: 1280, height: 1280 },
];
const album = toPosts([
  message({ message_id: 8, media_group_id: "a", photo: photo("two") }),
  message({ message_id: 7, media_group_id: "a", photo: photo("one"), caption: "Our workshop" }),
]);
check("album is one post", album.length, 1);
check("album keeps the order and the big images", album[0].fileIds, ["one-big", "two-big"]);
check("album is answered at its first message", album[0].messageId, 7);
check("messages from bots are skipped", toPosts([message({ text: "x", from: { is_bot: true } })]), []);
check(
  "forwarded post counts from its original day",
  toPosts([message({ text: "x", forward_origin: { date: Date.UTC(2027, 0, 2, 12) / 1000 } })])[0].sentOn,
  "2027-01-02",
);
check("late evening in Berlin is the next day", toPosts([message({ text: "x", date: Date.UTC(2027, 0, 15, 23, 30) / 1000 })])[0].sentOn, "2027-01-16");
const linked = message({ text: "Register here", entities: [{ type: "text_link", offset: 9, length: 4, url: "https://example.org/r" }] });
check("link behind a word is kept", toPosts([linked])[0].text.includes("here: https://example.org/r"), true);

const decision = (change: Partial<TelegramMessage>) => decide(toPosts([message(change)])[0]);
check("short chat message costs nothing", decision({ text: "test 2" }), "ignore");
check("only a link", decision({ text: "Look: https://example.org/very/long/address/of/an/event" }), "only_link");
check("a text", decision({ text: "Workshop with Alex Example, March 6 and 7 in Berlin, 120 EUR" }), "read");
check("a photo without text", decision({ photo: photo("p") }), "read");
check("a PDF", decision({ document: { file_id: "d", mime_type: "application/pdf" } }), "unreadable_file");

const ten = Array.from({ length: 10 }, (_, i) => message({ message_id: 20 + i, media_group_id: "b", photo: photo(`p${i}`) }));
check("all images of a full album are read", toPosts(ten)[0].fileIds.length, 10);
check("our own event link", ownEventIds("More: https://citreasurehunt.com/events/yJk8-colonia-de-movimiento and www.citreasurehunt.com/events/yJk8"), ["yJk8"]);
check("other pages are not events", ownEventIds("https://citreasurehunt.com/events/pending https://example.org/events/yJk8"), []);

console.log("--- web pages ---");
check(
  "links worth opening",
  linksToOpen("See https://example.org/a. and (www.example.org/b), https://www.facebook.com/share/x https://citreasurehunt.com/events/abcd-x https://example.org/a"),
  ["https://example.org/a", "https://www.example.org/b"],
);
check("internal addresses are left to the fetch guard, other schemes never match", linksToOpen("file:///etc/passwd javascript:alert(1)"), []);
const page = htmlToText(
  '<html><head><style>p{color:red}</style><script>var x = "<p>no</p>";</script><script type="application/ld+json">{"startDate":"2027-03-06"}</script></head>' +
    '<body><!-- hidden --><h1>Falling&nbsp;Softly</h1><p>120&euro; &amp; more</p><a href="https://example.org/r">Register</a> <a href="https://example.org/i">Imprint</a></body></html>',
);
check("page text", page.includes("Falling Softly\n120€ & more"), true);
check("scripts, styles and comments are left out", /color|var x|hidden/.test(page), false);
check("event data is kept", page.includes('"startDate":"2027-03-06"'), true);
check("only registration links keep their address", [page.includes("(https://example.org/r)"), page.includes("example.org/i")], [true, false]);
const started = Date.now();
htmlToText("<".repeat(1_000_000));
htmlToText("<script>".repeat(200_000));
htmlToText("<a href=x>".repeat(200_000));
check("a prepared page cannot block us", Date.now() - started < 3000, true);
const late = postFromParts("tg:-1:album:b", [{ id: 9, text: "", file_id: "two" }, { id: 8, text: "Hi", file_id: "one" }], "2027-01-15");
check("stored album in any order", [late.chatId, late.messageId, late.fileIds], [-1, 8, ["one", "two"]]);

console.log("--- answers ---");
const site = "https://example.org";
const saved: SaveOutcome = { kind: "saved", eventId: "id-1", similar: null };
const match = { shortId: "abcd", title: "T", startDate: good.start_date, status: "published", slug: "abcd-t" };
const answer = describeEvent(good, ["no_time"], saved, site);
check("dates with weekday", answer.includes("Sat, 6 Mar 2027 to Sun, 7 Mar 2027"), true);
check("warning in words", answer.includes("time missing"), true);
check("saved for review", answer.includes("Saved for review, not published: https://example.org/admin/events/pending/id-1/preview"), true);
check("possible duplicate", describeEvent(good, [], { ...saved, similar: { ...match, match: "similar_title_nearby" } }, site).includes("Maybe the same as: https://example.org/events/abcd-t"), true);
check("already listed", describeEvent(good, [], { kind: "listed", match: { ...match, match: "same_link" } }, site).includes("Already listed: https://example.org/events/abcd-t"), true);
const refused = (w: Warning) => describeEvent(good, [w], { kind: "not_saved", reason: blockingReason([w]) ?? "" }, site);
check("no date: asks for the post again", refused("no_date").includes("I found no date. Please send"), true);
check("over: does not ask again", refused("date_passed").includes("Please send"), false);

const withContact = describeEvent({ ...good, ...contact }, [], saved, site);
check("answer names the kind of contact only", [withContact.includes("protected: email, phone"), /1234567|alex@/.test(withContact)], [true, false]);

console.log("--- saving ---");
check("contacts go into the protected fields", [toFormData({ ...good, ...contact }, null, []).contactEmail, toFormData({ ...good, ...contact }, null, []).phoneContacts.length], ["alex@example.org", 1]);
check("online event is valid with a time zone", validateOrganizerEvent(toFormData({ ...good, ...online }, null, [])), null);
check("no time zone stops saving", blockingReason(["no_timezone"]), "it is online and I found no time zone");
check("assumed time zone does not", blockingReason(["timezone_assumed"]), null);
check("answer shows the time zone", describeEvent({ ...good, ...online }, [], saved, site).includes("10:00 to 16:00 (Europe/Berlin time)\n📍 Online"), true);
check("missing price does not stop saving", blockingReason(["no_price", "year_not_stated"]), null);
check("same link, same day", isSameEvent({ ...match, match: "same_link" }, "DE", good), true);
check("same link, another day", isSameEvent({ ...match, match: "same_link", startDate: "2027-05-01" }, "DE", good), false);
check("same title and day in another country", isSameEvent({ ...match, match: "same_title_and_date" }, "IT", good), false);
check("similar title is not sure", isSameEvent({ ...match, match: "similar_title_nearby" }, "DE", good), false);
const form = toFormData(good, null, [
  { id: "p1", name: "Alex Example", role: "teacher" },
  { id: "p1", name: "Alex Example", role: "facilitator" },
  { id: "p1", name: "Alex Example", role: "organizer" },
]);
check("form is valid", validateOrganizerEvent(form), null);
check("one link per person and side", [form.teachers.length, form.organizers.length], [1, 1]);

console.log(failed ? `\n${failed} FAILED` : "\nall passed");
process.exit(failed ? 1 : 0);
