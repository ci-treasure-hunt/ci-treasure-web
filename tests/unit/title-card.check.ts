// I-203: what a title card says and when it counts as out of date. Run: npx --yes tsx tests/unit/title-card.check.ts [folder for sample pictures]
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// With lib/sharp loaded: its SVG block must not stop a card from being made.
import sharp from "../../lib/sharp";
import { cardDateLabel, isTitleCard, titleCardFileName, titleCardText, type TitleCardEvent } from "../../lib/title-card";
import { drawTitleCard, wrapText } from "../../lib/title-card-draw";

const event = (over: Partial<TitleCardEvent> = {}): TitleCardEvent => ({
  short_id: "AbCd", title: "Contact Improvisation Jam", type: "jam", discipline: ["contact_improvisation"],
  start_date: "2027-01-11", end_date: "2027-01-11", start_time: "18:30:00", end_time: "21:00:00",
  city: "Berlin", venue_name: "Studio A", ...over,
});

assert.equal(cardDateLabel("2027-01-11", "2027-01-11"), "January 11, 2027");
assert.equal(cardDateLabel("2027-01-11", null), "January 11, 2027");
assert.equal(cardDateLabel("2027-01-11", "2027-01-14"), "January 11–14, 2027");
assert.equal(cardDateLabel("2027-01-30", "2027-02-02"), "January 30 – February 2, 2027");
assert.equal(cardDateLabel("2026-12-30", "2027-01-02"), "Dec 30, 2026 – Jan 2, 2027");

const plain = titleCardText(event());
assert.deepEqual([plain.kicker, plain.title, plain.people, plain.date, plain.place], [
  "CONTACT IMPROVISATION · JAM", "Jam", "", "January 11, 2027", "18:30–21:00 · Studio A, Berlin",
]);
const named = titleCardText(event({ title: "Winter Lab 2027 with Ana Ruiz & Bo Li" }));
assert.deepEqual([named.title, named.people], ["Winter Lab", "with Ana Ruiz & Bo Li"]);
// Never an empty title.
assert.equal(titleCardText(event({ title: "Contact Improvisation" })).title, "Contact Improvisation");
// Several days: no times. Online: no place name.
assert.equal(titleCardText(event({ end_date: "2027-01-14" })).place, "Studio A, Berlin");
assert.equal(titleCardText(event({ format: "online", venue_name: null, city: null })).place, "18:30–21:00 · Online");
assert.equal(titleCardText(event({ venue_name: "Tanzfabrik Berlin" })).place, "18:30–21:00 · Tanzfabrik Berlin");
assert.equal(titleCardText(event({ end_date: "2027-01-14", venue_name: "A venue with a name that goes on and on and does not end" })).place, "Berlin");
assert.equal(titleCardText(event({ self_paced: true, format: "online" })).date, "Self-paced, start any time");

// A weekly series shares one picture; a date moved to another weekday gets its own.
const weekly = { series_id: "s1", recurrence_rule: "FREQ=WEEKLY;INTERVAL=1", series_weekday: 1 };
const first = titleCardText(event(weekly));
const next = titleCardText(event({ ...weekly, short_id: "WxYz", start_date: "2027-01-18", end_date: "2027-01-18" }));
const moved = titleCardText(event({ ...weekly, start_date: "2027-01-19", end_date: "2027-01-19" }));
assert.equal(first.date, "Every Monday");
assert.equal(titleCardFileName(first), titleCardFileName(next));
assert.equal(moved.date, "January 19, 2027");
assert.equal(titleCardText(event({ ...weekly, recurrence_rule: "FREQ=WEEKLY;INTERVAL=2" })).date, "Every 2 weeks on Mondays");
assert.equal(titleCardText(event({ ...weekly, recurrence_rule: "FREQ=MONTHLY;BYDAY=2MO" })).date, "Second Monday of the month");
assert.equal(titleCardText(event({ series_id: "s1", recurrence_rule: null })).date, "January 11, 2027");

// Any change to what is shown changes the file name, which is what triggers a redraw.
for (const over of [{ title: "Lab" }, { start_date: "2027-01-12", end_date: "2027-01-12" }, { start_time: "19:00:00" }, { city: "Leipzig" }, { venue_name: "Studio B" }]) {
  assert.notEqual(titleCardFileName(titleCardText(event(over))), titleCardFileName(plain));
}
assert.equal(titleCardFileName(titleCardText(event())), titleCardFileName(plain));

const base = "https://x.supabase.co/storage/v1/object/public/event-images/";
assert.equal(isTitleCard(base + titleCardFileName(plain)), true);
assert.equal(isTitleCard(`${base}k3j2h1-1798569622.jpg`), false);
assert.equal(isTitleCard("https://example.com/title-card-1.jpg"), false);
assert.equal(isTitleCard(null), false);

assert.deepEqual(wrapText("one two three", (l) => l.length, 7), ["one two", "three"]);

async function samples() {
  const cases: Record<string, TitleCardEvent> = {
    weekly: event({ ...weekly, title: "Midday Monday Jam" }),
    long: event({
      title: "The Art of Falling Slowly and Listening through the Skin: An Embodied Research Laboratory with Alexandra Konstantinopoulou, Bartholomew Featherstonehaugh & Maximiliane Oberhuber",
      type: "intensive", start_date: "2026-12-28", end_date: "2027-01-03", venue_name: "Zentrum für zeitgenössischen Tanz und somatische Bewegungsforschung am Alten Güterbahnhof", city: "Freiburg im Breisgau",
    }),
    accents: event({ title: "Święto Kontaktu: Żywioły w Łodzi with Michał Ząbek & Şule Çağlar", type: "festival", end_date: "2027-01-14", city: "Łódź", venue_name: "Dom Tańca" }),
    greek: event({ title: "Επαφή και Αυτοσχεδιασμός with Μαρία", city: "Athens" }),
    japanese: event({ title: "コンタクト・インプロ Jam", city: "Tokyo", venue_name: "森下スタジオ" }),
    oneword: event({ title: "Donaudampfschifffahrtsgesellschaftsimprovisation", venue_name: null }),
  };
  for (const [name, e] of Object.entries(cases)) {
    const png = await drawTitleCard(titleCardText(e));
    const meta = await sharp(png).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ["png", 1600, 1200]);
    if (process.argv[2]) writeFileSync(join(process.argv[2], `web-card-${name}.png`), png);
  }
  console.log("title-card: ok");
}
samples();
