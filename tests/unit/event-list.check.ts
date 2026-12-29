/**
 * Checks for supabase/functions/_shared/event-list.ts: Steve's Telegram list of 4+ day events (I-206).
 *
 * Run:  npx tsx tests/unit/event-list.check.ts        (exits non-zero on failure)
 */
import assert from "node:assert/strict";
import {
  eventLabel, eventLine, isListed, listDates, renderEventLists, shortTitle, SLOTS, type ListEvent, type ListLinks,
} from "../../supabase/functions/_shared/event-list";
import { countEntities, sameList, visibleLength } from "../../supabase/functions/_shared/tg-lists";

const TODAY = "2026-12-29";
const ev = (over: Partial<ListEvent> = {}): ListEvent => ({
  short_id: "AbCd", title: "Some Festival", type: "festival", start_date: "2027-01-05", end_date: "2027-01-08",
  country: "DE", city: "Berlin", discipline: ["contact_improvisation"], format: "in_person", hide: false,
  cancelled: false, availability: null, venue: null, label: null, ...over,
});

// Which events
assert.ok(isListed(ev(), TODAY));
assert.ok(isListed(ev({ discipline: null }), TODAY));
assert.ok(isListed(ev({ format: "hybrid" }), TODAY));
assert.ok(isListed(ev({ cancelled: true }), TODAY));
assert.ok(!isListed(ev({ end_date: "2027-01-07" }), TODAY), "3 days");
assert.ok(!isListed(ev({ end_date: null }), TODAY));
assert.ok(!isListed(ev({ hide: true }), TODAY));
assert.ok(!isListed(ev({ format: "online" }), TODAY));
assert.ok(!isListed(ev({ type: "class", end_date: "2027-03-08" }), TODAY));
assert.ok(!isListed(ev({ discipline: ["axis_syllabus"] }), TODAY));
// Last day still listed, the day after not
assert.ok(isListed(ev({ start_date: "2026-12-20", end_date: TODAY }), TODAY));
assert.ok(!isListed(ev({ start_date: "2026-12-20", end_date: "2026-12-28" }), TODAY));
// Longer than 31 days: gone once started
assert.ok(isListed(ev({ start_date: TODAY, end_date: "2027-06-01" }), TODAY));
assert.ok(!isListed(ev({ start_date: "2026-12-28", end_date: "2027-01-28" }), TODAY), "32 days, running");
assert.ok(isListed(ev({ start_date: "2026-12-28", end_date: "2027-01-27" }), TODAY), "31 days, running");

// Dates
assert.equal(listDates("2027-01-05", "2027-01-08"), "5-8");
assert.equal(listDates("2027-01-07", "2027-02-03"), "7-Feb 3");
assert.equal(listDates("2026-12-29", "2027-01-10"), "29-Jan 10");
assert.equal(listDates("2027-01-10", "2028-01-09"), "10-Jan 9, 2028");

// Names
for (const [from, to] of [
  ["Salt Spring Contact Improvisation Festival 2027", "Salt Spring CI Festival"],
  ["VI Encuentro Contact Improvisación Colombia 2027", "VI Encuentro CI Colombia"],
  ["Jam Festival Bremen 2026/27", "Jam Festival Bremen"],
  ["CI Residency Winter 2027", "CI Residency Winter 2027"],
  ["Kontaktland 2027: Sensorial focus", "Kontaktland: Sensorial focus"],
  ["Movement Artisans - Module 1: At the Crossroads", "Movement Artisans Module 1"],
  ["Rooted in Motion — Module 6: Integration & Expansion", "Rooted in Motion Module 6"],
  ["The Body of Truth with Zhang Xiao & Lulu Lai", "The Body of Truth w/ Zhang Xiao & Lulu Lai"],
  ["Like Clouds with Dino Spiri", "Like Clouds with Dino Spiri"],
  ["Contact Improviser Gathering", "Contact Improviser Gathering"],
]) assert.equal(shortTitle(from), to);
const venue = { name: "Earthdance", announce_name: null, show_in_announce: true };
assert.deepEqual(eventLabel(ev({ venue })), { title: "Some Festival", place: "Earthdance" });
assert.deepEqual(eventLabel(ev({ venue: { ...venue, show_in_announce: false } })).place, "Berlin");
assert.equal(eventLabel(ev({ title: "Winter Jam at Earthdance", venue })).place, "");
assert.equal(eventLabel(ev({ city: null })).place, "");
assert.deepEqual(eventLabel(ev({ label: { title: "Mine", place: "" } })), { title: "Mine", place: "" });
assert.deepEqual(eventLabel(ev({ label: { title: null, place: "Here" } })), { title: "Some Festival", place: "Here" });

// Lines
assert.equal(eventLine(ev({ title: "Touch <&> Go" })),
  '🇩🇪 5-8 — <a href="https://citreasurehunt.com/events/AbCd-touch-go">Touch &lt;&amp;&gt; Go</a>, Berlin');
assert.ok(eventLine(ev({ availability: "waitlist" })).endsWith("Berlin · waiting list"));
assert.ok(eventLine(ev({ availability: "sold_out" })).endsWith("Berlin · sold out"));
assert.ok(eventLine(ev({ availability: "sold_out", cancelled: true })).endsWith("Berlin · ❌ cancelled"));

// Packing
const links = (posted: boolean): ListLinks => ({
  overview: "https://t.me/x/13/1", slot: i => (posted ? `https://t.me/x/174/${i + 1}` : null),
  topics: { international: "https://t.me/x/1", emea: "https://t.me/x/2", americas: "https://t.me/x/3", apac: "https://t.me/x/4" },
});
const many = (n: number, month: (i: number) => string) => Array.from({ length: n }, (_, i) => {
  const m = month(i);
  return ev({ short_id: `e${String(i).padStart(3, "0")}`, title: `Festival number ${i} somewhere nice`, start_date: `${m}-05`, end_date: `${m}-09` });
});
const check = (events: ListEvent[], posted: boolean) => {
  const out = renderEventLists(events, TODAY, links(posted));
  assert.equal(out.texts.length, SLOTS);
  for (const t of out.texts) {
    assert.ok(countEntities(t) <= 95, `${countEntities(t)} formatted items`);
    assert.ok(visibleLength(t) <= 3900, `${visibleLength(t)} chars`);
  }
  const all = out.texts.join("\n");
  const shown = events.filter(e => all.includes(`/events/${e.short_id}-`)).length;
  assert.equal(shown, out.listed);
  assert.equal(shown + out.left, events.length);
  for (const e of events) assert.ok(all.split(`/events/${e.short_id}-`).length <= 2, "listed twice");
  return out;
};
const year = (i: number) => `2027-${String((i % 12) + 1).padStart(2, "0")}`;
for (const posted of [true, false]) {
  assert.equal(check([], posted).listed, 0);
  assert.equal(check(many(160, year), posted).left, 0);
  // One month over the limit runs on, marked as continued
  const big = check(many(120, () => "2027-01"), posted);
  assert.equal(big.left, 0);
  assert.ok(big.texts[1].includes("January 2027 (continued)"));
  // Too many events: the last message says how many are missing
  const full = check(many(700, year), posted);
  assert.ok(full.left > 0);
  assert.ok(full.texts[SLOTS - 1].includes(`+ ${full.left} later events: `));
}
// Months are spread evenly: the real counts of 2026-12-29 give five filled messages
const counts: [string, number][] = [["2026-12", 19], ["2027-01", 40], ["2027-02", 19], ["2027-03", 19], ["2027-04", 12], ["2027-05", 16],
  ["2027-06", 11], ["2027-07", 12], ["2027-08", 6], ["2027-09", 2], ["2027-10", 2]];
const flat = counts.flatMap(([m, n]) => Array<string>(n).fill(m));
const real = check(many(flat.length, i => flat[i]).map(e => (e.start_date < TODAY ? { ...e, start_date: "2026-12-28", end_date: "2027-01-01" } : e)), true);
assert.deepEqual(real.texts.map(t => (t.match(/^<b><u>[A-Z][a-z]+ 202\d<\/u><\/b>$/gm) ?? []).map(m => m.slice(6, 9)).join(" ")),
  ["Dec", "Jan", "Feb Mar", "Apr May", "Jun Jul Aug Sep Oct"]);
assert.ok(!real.texts.join().includes("Later months will appear here"));

const run = check([ev({ short_id: "late", start_date: "2027-02-01", end_date: "2027-02-05" }), ev({ short_id: "runs", start_date: "2026-12-26", end_date: "2027-01-02" })], true);
assert.ok(run.texts[0].includes("December 2026") && run.texts[1].includes("February 2027"));
assert.ok(run.texts[2].includes("Later months will appear here"), "fewer months than messages");

assert.ok(sameList("a\nLast updated: 28.12.2026\nb", "a\nLast updated: {DATE}\nb"));
assert.ok(!sameList("a\nLast updated: 28.12.2026\nb", "a\nLast updated: {DATE}\nc"));

console.log("event-list: all checks passed");
