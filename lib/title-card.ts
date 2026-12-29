// I-203: the picture for an event that came without one. Violet background, title, date and place,
// and two circles meeting at one point of contact. The design started as make_title_card.py in the
// hub repo; keep the two in step. This file decides what a card says; lib/title-card-draw.ts draws it
// and lib/title-card-store.ts decides which events get one and saves it.
import { createHash } from "crypto";

import { disciplineLabel, getTypeLabel } from "@/lib/event-display";
import { parseRhythm } from "@/lib/series-rhythm";

export type TitleCardEvent = {
  short_id: string;
  title: string;
  type: string;
  discipline: string[] | null;
  start_date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  city: string | null;
  format?: string | null;
  self_paced?: boolean | null;
  venue_name?: string | null;
  series_id?: string | null;
  recurrence_rule?: string | null;
  // The weekday most dates of the series fall on (0 = Sunday). A date moved to another day is an
  // exception and shows its own date.
  series_weekday?: number | null;
};

export type TitleCardText = {
  kicker: string;
  title: string;
  people: string;
  date: string;
  place: string;
  // Turns the circles a little, so cards differ while staying one family. Shared by a series.
  seed: string;
};

// Raise this when the design changes: every card is then redrawn the next time its event is saved.
const DESIGN_VERSION = 1;
const PREFIX = "title-card-";

// Uploaded files are named <random>-<time>.jpg and scripts use <short_id>-..., so the prefix alone
// tells our own cards from a picture somebody chose.
export function isTitleCard(url: string | null | undefined): boolean {
  return Boolean(url?.includes(`/event-images/${PREFIX}`));
}

// The name is made from what the card shows. Same text, same file: an unchanged event is recognised
// without drawing anything, and all dates of a weekly jam share one picture.
export function titleCardFileName(text: TitleCardText): string {
  const hash = createHash("sha256").update(JSON.stringify([DESIGN_VERSION, text])).digest("hex").slice(0, 24);
  return `${PREFIX}${hash}.jpg`;
}

export function cardDateLabel(start: string, end: string | null): string {
  const part = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
  const last = end && end > start ? end : start;
  const day = (iso: string) => part(iso, { month: "long", day: "numeric" });
  const year = start.slice(0, 4);
  if (last === start) return `${day(start)}, ${year}`;
  if (last.slice(0, 7) === start.slice(0, 7)) return `${day(start)}–${Number(last.slice(8))}, ${year}`;
  if (last.slice(0, 4) === year) return `${day(start)} – ${day(last)}, ${year}`;
  const short = (iso: string) => part(iso, { month: "short", day: "numeric", year: "numeric" });
  return `${short(start)} – ${short(last)}`;
}

// "Every Monday" for a date that follows its series' rhythm, else null.
function rhythmLabel(event: TitleCardEvent): string | null {
  const rhythm = event.series_id ? parseRhythm(event.recurrence_rule) : null;
  const day = new Date(`${event.start_date}T00:00:00Z`);
  if (!rhythm || day.getUTCDay() !== (rhythm.unit === "month" ? rhythm.weekday : event.series_weekday)) return null;
  const name = day.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  if (rhythm.unit === "month") {
    const nth = { 1: "First", 2: "Second", 3: "Third", 4: "Fourth", [-1]: "Last" }[rhythm.nth];
    return `${nth} ${name} of the month`;
  }
  return rhythm.every === 1 ? `Every ${name}` : `Every ${rhythm.every} weeks on ${name}s`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function titleCardText(event: TitleCardEvent): TitleCardText {
  const practice = disciplineLabel(event.discipline?.[0] ?? "contact_improvisation");
  const full = event.title.replace(/\s+/g, " ").trim();
  const split = full.search(/ with /i);
  // The line above names the practice and the line below the year, so the title need not repeat them.
  const title = (split > 0 ? full.slice(0, split) : full)
    .replace(new RegExp(`^${escapeRegExp(practice)}\\s+(?=[\\p{L}\\p{N}])`, "iu"), "")
    .replace(new RegExp(`\\s+${event.start_date.slice(0, 4)}$`), "");

  const oneDay = !event.end_date || event.end_date <= event.start_date;
  const clock = (time: string | null) => time?.slice(0, 5) ?? "";
  const times = oneDay && !event.self_paced ? [clock(event.start_time), clock(event.end_time)].filter(Boolean).join("–") : "";

  const online = event.format === "online";
  const venue = online ? "" : event.venue_name?.trim() ?? "";
  const city = online ? "Online" : event.city?.trim() ?? "";
  const both = venue && city && !venue.includes(city) ? `${venue}, ${city}` : venue || city;
  // Too long for one line: the city says more than half a venue name.
  const place = both.length > 60 && city ? city : both;

  return {
    kicker: `${practice} · ${getTypeLabel(event.type)}`.toUpperCase(),
    title: title || full,
    people: split > 0 ? full.slice(split + 1) : "",
    date: event.self_paced
      ? "Self-paced, start any time"
      : (oneDay && rhythmLabel(event)) || cardDateLabel(event.start_date, event.end_date),
    place: [times, place].filter(Boolean).join(" · "),
    seed: event.series_id ?? event.short_id,
  };
}
