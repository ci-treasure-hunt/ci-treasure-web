/**
 * I-209 B7: behavioural checks for the weekly website scan (lib/intake/robots.ts, lib/intake/page-scan.ts).
 * No network, no database, no model.
 *
 * Run:  npx tsx tests/unit/intake-page.check.ts        (exits non-zero on failure)
 */
import { htmlToText } from "@/lib/intake/page";
import { findListed, pageEventRef, pickEvent, sortEvents, type PageEvent } from "@/lib/intake/page-scan";
import { checkRobots } from "@/lib/intake/robots";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

console.log("--- robots.txt ---");
const url = "https://example.org/events/list?page=1";
const allowed = (text: string) => checkRobots(text, url).allowed;
check("empty file", allowed(""), true);
check("everything closed", allowed("User-agent: *\nDisallow: /"), false);
check("empty disallow allows all", allowed("User-agent: *\nDisallow:"), true);
check("other folder closed", allowed("User-agent: *\nDisallow: /admin"), true);
check("longer rule wins", allowed("User-agent: *\nDisallow: /events\nAllow: /events/list"), true);
check("same length: allow wins", allowed("User-agent: *\nDisallow: /events\nAllow: /events"), true);
check("our own group counts before *", allowed("User-agent: *\nDisallow:\n\nUser-agent: citreasurehunt\nDisallow: /"), false);
check("group for another bot", allowed("User-agent: GPTBot\nDisallow: /"), true);
check("closed to the model provider", allowed("User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /"), false);
check("wildcard", allowed("User-agent: *\nDisallow: /*page="), false);
check("end sign, no match", allowed("User-agent: *\nDisallow: /events$"), true);
check("end sign, match", allowed("User-agent: *\nDisallow: /events/*=1$"), false);
check("comments and Windows line ends", allowed("# hi\r\nUser-agent: * # all\r\nDisallow: / # no\r\n"), false);
check("delay", checkRobots("User-agent: *\nCrawl-delay: 60", url), { allowed: true, delay: 60 });
const started = Date.now();
checkRobots(`User-agent: *\nDisallow: /${"*a".repeat(100_000)}$`, `https://example.org/${"a".repeat(5000)}`);
check("a prepared rule does not block", Date.now() - started < 2000, true);

console.log("--- page text ---");
check(
  "overview keeps all links, complete",
  htmlToText('<p><a href="/a?x=1&amp;y=2">One</a> <a href="#top">Top</a> <a href="mailto:a@b.org">Mail</a></p>', "https://example.org/events/"),
  "One (https://example.org/a?x=1&y=2) Top Mail",
);

console.log("--- events ---");
const event: PageEvent = {
  title: "Falling Softly",
  start_date: "2027-03-06",
  end_date: "2027-03-07",
  city: "Utrecht",
  country: "NL",
  people: ["Alex Example"],
  link: "https://example.org/falling",
  excerpt: "",
};
const today = "2027-01-01";
const sorted = sortEvents(
  [
    event,
    { ...event, end_date: event.start_date },
    { ...event, start_date: "2026-12-30", end_date: "2027-01-02" },
    { ...event, country: "RU" },
    { ...event, start_date: "March 2027" },
    { ...event, end_date: "2027-03-01" },
  ],
  today,
);
check("one of several days, one single day, rest dropped", [sorted.multi.length, sorted.single.length], [1, 1]);
check("same link: same name although the title differs", pageEventRef(url, event), pageEventRef(url, { ...event, title: "Falling" }));
check("other event, other name", pageEventRef(url, event) === pageEventRef(url, { ...event, link: "https://example.org/b" }), false);

const ours = { short_id: "Ab12", title: "Contact Workshop with Alex Example", status: "published", start_date: "2027-03-05", end_date: "2027-03-07", names: "Alex Example Utrecht", links: ["http://www.example.org/other/"] };
check("listed under another title, a day earlier", findListed(event, [ours], "")?.short_id, "Ab12");
check("same teacher, other month", findListed(event, [{ ...ours, start_date: "2027-04-05" }], ""), null);
check("same days and city, other people", findListed(event, [{ ...ours, title: "Jam", names: "Sam Sample Utrecht" }], ""), null);
check("common words do not count", findListed({ ...event, title: "Contact Improvisation Workshop", people: [] }, [{ ...ours, title: "Contact Improvisation Workshop", names: "" }], ""), null);
const training = { ...ours, start_date: "2026-10-16", end_date: "2027-04-21" };
check("module of a listed training", findListed({ ...event, title: "Training, module 3" }, [training], "")?.short_id, "Ab12");
check("separate workshop during a listed training", findListed(event, [training], ""), null);
check("training of another teacher", findListed({ ...event, title: "Training, module 3" }, [{ ...training, names: "Sam Sample Utrecht" }], ""), null);
const bare = { ...event, title: "Falling", people: [], city: "" };
check("teacher known from the page name", findListed(bare, [ours], "Alex Example")?.short_id, "Ab12");
check("same link, written differently", findListed({ ...bare, link: "https://example.org/other" }, [ours], "")?.short_id, "Ab12");
check("festival with a shorter name", findListed({ ...bare, title: "Lakeside Contact Festival" }, [{ ...ours, title: "Lakeside Festival 2027", names: "" }], "")?.short_id, "Ab12");

const read = (start_date: string) => ({ event: { start_date } }) as unknown as Parameters<typeof pickEvent>[0][number];
check("takes the event with the right day", pickEvent([read("2027-03-05"), read("2027-03-06")], event)?.event.start_date, "2027-03-06");
check("another edition is not taken", pickEvent([read("2026-03-07")], event), null);

if (failed > 0) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nAll passed");
