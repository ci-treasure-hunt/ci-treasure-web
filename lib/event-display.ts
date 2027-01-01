// Pure, client-safe event display helpers — split out of lib/events.ts (I-136) so client
// components (event cards, map, filters) don't drag the Supabase server client into their
// browser bundle just to format a date or a country name. Nothing in this file may import
// @/lib/supabase/* or touch the network — that's the whole point of the split.

import type { EventAvailability } from "@/lib/event-availability";

export type SegmentItem = {
  title: string;
  startDate?: string;
  endDate?: string;
  // I-171 DEC-6a: HH:MM or HH:MM:SS, local to the event's timezone. For a day with more than one
  // session (RhMW: a 10:30-13:00 class and a 15:30-18:00 jam), which the event's single
  // start_time/end_time pair can't express. Stored as start_time/end_time in the JSON.
  startTime?: string;
  endTime?: string;
  teachers?: string[];
  description?: string;
  // I-171 DEC-8: one session of a class series called off, shown struck through. Stored as
  // `cancelled: true` in the JSON; absent means it takes place.
  cancelled?: boolean;
};

export type SegmentsData = {
  items: SegmentItem[];
};

export type EventListItem = {
  id: string;
  shortId: string;
  slug: string;
  title: string;
  description: string | null;
  type: string;
  startDate: string;
  endDate: string;
  // HH:MM:SS or null. I-170. Card-level display only shows these for a single-day event —
  // see formatCardTimeRange() below. Multi-day "first day / last day" phrasing stays on the
  // detail page (formatTimeRange() in lib/events.ts), which also has the timezone to caption it.
  startTime: string | null;
  endTime: string | null;
  // Both null only for an online event (I-191): it has no place.
  city: string | null;
  country: string | null;
  // I-191: in_person | online | hybrid.
  format: EventFormat;
  // I-191: an online course with no dates (start anytime). Its start/end are the listing period,
  // so cards and pages show SELF_PACED_LABEL instead of dates.
  selfPaced?: boolean;
  imageUrl: string | null;
  lat: number | null;
  lng: number | null;
  discipline: string[];
  // I-184: known feature slugs only (sanitizeFeatures), for the homepage features filter.
  features: string[];
  // ISO 639-1 codes, for the homepage language filter (I-073).
  language: string[];
  // For the homepage level filter (I-073); null when the event doesn't state one.
  level?: string | null;
  cancelled: boolean;
  // I-199: null = open or unknown. Show it through lib/event-availability.ts, not directly.
  availability: EventAvailability | null;
  // Filled by collapseRecurringSeries(): this (first) date is full, but a later one isn't.
  laterDateOpen?: boolean;
  // I-171: set only when the event belongs to a `recurring` series (interchangeable instances,
  // D-02), so lists can collapse it with collapseRecurringSeries(). Sequential series stay
  // unset: their parts are distinct events and list individually, in order (DEC-6b).
  recurringSeriesId?: string | null;
  // Filled by collapseRecurringSeries(): start dates of the series' later instances that survived
  // the same filters, in order.
  moreDates?: string[];
  // I-171 DEC-8: set when this row is a class series booked as a whole (no drop-in), i.e. a
  // `class` spanning more than one day, its sessions held as dated segments. See isClassSeries().
  classSeries?: ClassSeriesSummary | null;
};

// I-191: where an event happens. Online events have no place and stay off the map, country pages
// and city lists; hybrid events have a place and are also joinable online.
export type EventFormat = "in_person" | "online" | "hybrid";

export function normalizeEventFormat(value: unknown): EventFormat {
  return value === "online" || value === "hybrid" ? value : "in_person";
}

export function isOnlineEvent(event: { format?: string | null }) {
  return event.format === "online";
}

// I-191: the free launch period for online listings. Every online event submitted before the paid
// phase starts is listed for free until this date (Jan, 2026-12-08); events.listed_until carries it.
export const ONLINE_FREE_UNTIL = "2027-03-31";
export const ONLINE_FREE_UNTIL_LABEL = "31 March 2027";

// I-191: shown in place of dates for a self-paced online course.
export const SELF_PACED_LABEL = "Self-paced, start anytime";

// I-191: the country picker's "Online" entry. Never stored: picking it sets format = online and
// leaves country empty.
export const ONLINE_COUNTRY = "ONLINE";

// I-191: what organizers type as a city when they mean online (Claire wrote "Online", 2026-12).
export function looksOnline(city: string) {
  return /^\s*(online|zoom|virtual|on ?line|internet|remote|livestream|webinar)\s*$/i.test(city);
}

// I-171 DEC-8. A class series without drop-in is ONE row (one thing people book), its sessions
// dated segments. Computed from the segments so nothing about the schedule is stored twice.
export type ClassSeriesSummary = {
  // Sessions that take place (cancelled ones excluded); null when the row has no dated segments.
  sessions: number | null;
  weeks: number;
  // 0 = Sunday ... 6 = Saturday, sorted Monday-first for display.
  weekdays: number[];
};

// A `class` row is a single class or one date of a drop-in series (one day), unless it spans
// several days: that shape only exists for a class series booked as a whole (DEC-8). Verified
// 2026-10-17 that no other multi-day `class` rows exist, so the shape is the marker.
export function isClassSeries(event: { type: string; startDate: string; endDate: string }) {
  return event.type === "class" && Boolean(event.endDate) && event.startDate < event.endDate;
}

export function summarizeClassSeries(
  event: { startDate: string; endDate: string },
  segments: SegmentItem[] | null | undefined,
): ClassSeriesSummary {
  const dated = (segments ?? []).filter((s) => s.startDate);
  const weekdaySet = new Set<number>();
  for (const s of dated.length ? dated : [{ startDate: event.startDate }]) {
    weekdaySet.add(new Date(`${s.startDate}T12:00:00Z`).getUTCDay());
  }
  const mondayFirst = (d: number) => (d + 6) % 7;
  return {
    sessions: dated.length ? dated.filter((s) => !s.cancelled).length : null,
    weeks: Math.ceil(eventDayCount(event) / 7),
    weekdays: [...weekdaySet].sort((a, b) => mondayFirst(a) - mondayFirst(b)),
  };
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_PLURAL = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

// "Thursdays", "Tue & Thu", "Mon-Thu" (three or more consecutive days), "Mon, Wed & Fri".
export function formatWeekdays(weekdays: number[]) {
  if (weekdays.length === 0) return "";
  if (weekdays.length === 1) return WEEKDAY_PLURAL[weekdays[0]];
  const order = weekdays.map((d) => (d + 6) % 7);
  const consecutive = order.every((d, i) => i === 0 || d === order[i - 1] + 1);
  if (consecutive && weekdays.length >= 3) {
    return `${WEEKDAY_SHORT[weekdays[0]]}-${WEEKDAY_SHORT[weekdays[weekdays.length - 1]]}`;
  }
  const names = weekdays.map((d) => WEEKDAY_SHORT[d]);
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

// "12-week class series · Thursdays"
export function formatClassSeriesLabel(summary: ClassSeriesSummary) {
  const length = summary.weeks <= 1 ? "Class series" : `${summary.weeks}-week class series`;
  const days = formatWeekdays(summary.weekdays);
  return days ? `${length} · ${days}` : length;
}

// I-171: an "editions" series links the same offering held again, at another time or place (a
// yearly festival, a touring workshop). Each edition is its own listing with its own booking, so
// nothing may treat the members as dates of one listing: no series-wide edits, claims or flyers.
export function isEditionsSeries(seriesType: string | null | undefined) {
  return seriesType === "editions";
}

type Edition = { id: string; startDate: string; endDate: string; cancelled: boolean };

// The other editions of the one being shown: those still to come (soonest first), those over
// (newest first), and the one to point to from a past page.
export function splitEditions<T extends Edition>(editions: T[], current: { id: string; startDate: string }, today: string) {
  const others = editions.filter((e) => e.id !== current.id);
  const upcoming = others.filter((e) => e.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = others.filter((e) => e.endDate < today).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const next = upcoming.find((e) => !e.cancelled && e.startDate > current.startDate) ?? null;
  return { upcoming, past, next };
}

// The rule every upcoming list applies (DEC-8): a class series booked as a whole lists until its
// first session, after which nobody can join it, so it leaves the upcoming lists while it runs.
// Its own page, the archive and past-event search keep it. Everything else lists until it ends.
export function isUpcomingListing(event: { type: string; startDate: string; endDate: string }, today: string) {
  if (event.endDate < today) return false;
  return !(isClassSeries(event) && event.startDate < today);
}

// Same rule as isUpcomingListing(), for a PostgREST query that already filters end_date >= today:
// `.or(upcomingClassSeriesFilter(today))`. A one-day class has start = end, so it passes whenever
// end_date does; only a multi-day class row (a class series) is cut off at its start.
export function upcomingClassSeriesFilter(today: string) {
  return `type.neq.class,start_date.gte.${today}`;
}

// Shared fallback gradient — used for event types without a dedicated accent (below),
// and as the generic hero background for entity types with no "type" taxonomy of their
// own (venues, profiles). Derived from the brand tokens (--color-ink -> --color-pine ->
// --color-sand) rather than an unrelated palette — see I-123/design.md D-02 for the trial
// and decision history.
export const GENERIC_ACCENT_GRADIENT = "bg-[linear-gradient(135deg,#1e0c30_0%,#472278_50%,#f3e8ff_100%)]";

// Client-safe since 2026-12-10: EventCard derives its gradient from event.type instead of every
// list item carrying the class string (7 distinct values, ~60 KB of homepage RSC payload).
// Revised 2026-09-02 (I-167): festival/retreat/workshop originally all pivoted through nearly the
// same dark teal mid-stop and read as near-duplicates side by side. Reassigned each to a distinct
// association instead — festival: fire/sunset, retreat: forest/dawn, workshop: studio/paper — and
// added intensive (heat/immersion) and long_jam (night/lamplight) so every type page gets its own
// hero identity, not just a fallback to GENERIC_ACCENT_GRADIENT.
export function mapAccent(type: string) {
  const palette: Record<string, string> = {
    festival:
      "bg-[radial-gradient(circle_at_15%_20%,rgba(255,140,90,0.45),transparent_22%),linear-gradient(135deg,#17313b_0%,#e0563a_52%,#ffcf5c_100%)]",
    retreat:
      "bg-[radial-gradient(circle_at_80%_20%,rgba(250,222,150,0.4),transparent_26%),linear-gradient(135deg,#1f4a3d_0%,#7a9c52_50%,#f6e2b8_100%)]",
    training:
      "bg-[radial-gradient(circle_at_50%_10%,rgba(255,255,255,0.3),transparent_22%),linear-gradient(135deg,#2d2748_0%,#875c52_52%,#f0c38e_100%)]",
    workshop:
      "bg-[radial-gradient(circle_at_22%_18%,rgba(255,255,255,0.3),transparent_18%),linear-gradient(135deg,#2f3550_0%,#5b6fa8_55%,#ede3cf_100%)]",
    intensive:
      "bg-[radial-gradient(circle_at_25%_15%,rgba(242,90,90,0.35),transparent_22%),linear-gradient(135deg,#2b0f1f_0%,#8c2f3a_50%,#f4a259_100%)]",
    long_jam:
      "bg-[radial-gradient(circle_at_75%_15%,rgba(255,255,255,0.3),transparent_24%),linear-gradient(135deg,#141b2e_0%,#2f4d6b_50%,#e2b26b_100%)]",
    jam:
      "bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.28),transparent_22%),linear-gradient(135deg,#123c3f_0%,#2f8580_52%,#f3dfae_100%)]",
  };

  return palette[type] ?? GENERIC_ACCENT_GRADIENT;
}

export function getEventHref(event: Pick<EventListItem, "slug">) {
  return `/events/${event.slug}`;
}

// ISO codes where CLDR's English region name is not the form English speakers actually use or
// search for. Intl.DisplayNames returns the official short name registered with the UN, which is
// correct but sometimes uncommon: for CZ it gives "Czechia", while "Czech Republic" is both the
// higher-volume English search phrase and the form readers recognise faster.
//
// This is the single source of the country page's slug, H1, <title> and meta description
// (lib/country-pages.ts derives `slug` as slugify(getCountryLabel(iso))), so changing an entry
// here MOVES THE LIVE URL. Country pages have no previous_slugs redirect the way communities do,
// so only change one before anything links to that country, or add a redirect alongside.
// Note this is not lib/countries.ts — that list only feeds the admin country-picker dropdown.
const COUNTRY_LABEL_OVERRIDES: Record<string, string> = {
  CZ: "Czech Republic",
  // Same reasoning (2026-12-29): Intl gives "Türkiye", but the country picker and our own texts say
  // "Turkey". Changed within the hour the page went live, before anything linked to it.
  TR: "Turkey",
  HK: "Hong Kong", // Intl: "Hong Kong SAR China"
};

export function getCountryLabel(country: string | null) {
  // I-191: an online event has no country.
  if (!country) return "Online";
  if (/^[A-Z]{2}$/.test(country)) {
    const override = COUNTRY_LABEL_OVERRIDES[country];
    if (override) return override;
    try {
      return new Intl.DisplayNames(["en"], { type: "region" }).of(country) ?? country;
    } catch {
      return country;
    }
  }
  return country;
}

// ISO codes whose English name takes a definite article ("the United Kingdom", "the
// Netherlands") — only relevant when the label is embedded in a sentence (e.g. "Upcoming
// events in {label}"). "City, Country" style display never needs this.
const COUNTRIES_WITH_ARTICLE = new Set([
  "GB", // the United Kingdom
  "US", // the United States
  "AE", // the United Arab Emirates
  "NL", // the Netherlands
  "PH", // the Philippines
  "BS", // the Bahamas
  "GM", // the Gambia
  "CZ", // the Czech Republic (needed once CZ was overridden away from "Czechia" above)
  "DO", // the Dominican Republic
  "MV", // the Maldives
  "KM", // the Comoros
]);

export function getCountryLabelWithArticle(country: string) {
  const label = getCountryLabel(country);
  return COUNTRIES_WITH_ARTICLE.has(country.toUpperCase()) ? `the ${label}` : label;
}

export function getTypeLabel(type: string) {
  const labels: Record<string, string> = {
    camp: "Camp",
    class: "Class",
    festival: "Festival",
    intensive: "Intensive",
    jam: "Jam",
    long_jam: "Long Jam",
    residency: "Residency",
    retreat: "Retreat",
    training: "Training",
    workshop: "Workshop",
  };
  return labels[type] ?? type;
}

// Meta-description fallback for events with no description of their own. The base fact alone is
// too short for Ahrefs' ~110-char floor across all realistic city/country lengths, so two filler
// sentences are appended one at a time, each only kept whole if it fits under the 160-char cap —
// never trimmed mid-sentence, which would leave a dangling clause like "the Contact Improvisation."
export function buildEventFallbackDescription(type: string, city: string | null, country: string | null) {
  // I-191: an online event has no place.
  const where = city && country ? `in ${city}, ${country}` : "online";
  const base = `A Contact Improvisation ${getTypeLabel(type).toLowerCase()} ${where}.`;
  const sentence1 = " Find dates, location, and event details on CI Treasure Hunt.";
  const sentence2 = " The Contact Improvisation events directory.";
  let text = base + sentence1;
  if ((text + sentence2).length <= 160) text += sentence2;
  return text;
}

// Meta-description padding for entities with real but short (< ~110 char) content of their own
// (a community's one-line note, a teacher's short bio). The original text is never altered or
// truncated — only appended to. Bug found via Ahrefs re-crawl 2026-08-11: dropping sentence2
// outright whenever it didn't fit could leave the result still under `min` (e.g. a 90-char base +
// sentence1 alone landing at ~99 chars) — now trimmed to fit at a word boundary instead of
// skipped, so the floor is always met when the combined text is long enough to reach it.
export function padShortDescription(text: string, subject: string, isCi = true, min = 110, max = 160) {
  const trimmed = text.trim();
  const base = /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
  if (base.length >= min) return base.slice(0, max);
  const sentence1 = " Listed on CI Treasure Hunt.";
  const withSentence1 = base + sentence1;
  const sentence2 = isCi
    ? ` The global directory of Contact Improvisation ${subject} worldwide.`
    : " The global directory of Contact Improvisation and related practices.";
  const full = withSentence1 + sentence2;
  if (full.length <= max) return full;
  if (withSentence1.length >= min) return withSentence1;
  let trimmedFull = full.slice(0, max);
  trimmedFull = trimmedFull.slice(0, trimmedFull.lastIndexOf(" ")).trimEnd();
  if (!/[.!?]$/.test(trimmedFull)) trimmedFull += ".";
  return trimmedFull;
}

// Acronyms that shouldn't be title-cased word-by-word. Add here as new short-form
// practices appear — everything else humanizes automatically (snake_case -> Title Case).
// Shared between the homepage practice filter and the organizer submission form.
const DISCIPLINE_LABEL_OVERRIDES: Record<string, string> = {
  bmc: "BMC",
  // The default split-and-capitalise would give "Eco Somatics"; the practice is written hyphenated.
  eco_somatics: "Eco-Somatics",
};

export function disciplineLabel(value: string): string {
  return (
    DISCIPLINE_LABEL_OVERRIDES[value] ??
    value
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ")
  );
}

export function getEventLocation(event: Pick<EventListItem, "city" | "country"> & { format?: string | null }) {
  // I-191: online events have no place.
  if (event.format === "online" || !event.city || !event.country) return "Online";
  return `${event.city}, ${getCountryLabel(event.country)}`;
}

export function formatEventDateRange(event: Pick<EventListItem, "startDate" | "endDate"> & { selfPaced?: boolean }) {
  if (event.selfPaced) return SELF_PACED_LABEL;
  const start = new Date(`${event.startDate}T12:00:00`);
  const end = new Date(`${event.endDate}T12:00:00`);
  const sameDay = event.startDate === event.endDate;
  const sameYear = start.getFullYear() === end.getFullYear();

  if (sameDay) {
    return new Intl.DateTimeFormat("en", {
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(start);
  }

  if (sameYear) {
    return `${new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
    }).format(start)} - ${new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(end)}`;
  }

  return `${new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(start)} - ${new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(end)}`;
}

// I-170: card-level time-of-day, single-day events only. No timezone caption here (unlike
// formatTimeRange() in lib/events.ts, used on the detail page) — a card already shows city and
// country, and repeating "(Europe/Berlin)" on every card in a list is clutter the detail page
// can afford but a grid can't. Multi-day events don't get a card-level time at all: the "first
// day start / last day end" phrasing only makes sense with room to explain it.
export function formatCardTimeRange(
  event: Pick<EventListItem, "startDate" | "endDate" | "startTime" | "endTime" | "classSeries">,
) {
  // A class series (DEC-8) spans weeks, but its times are the times of every session.
  if (event.startDate !== event.endDate && !event.classSeries) return "";
  if (!event.startTime && !event.endTime) return "";
  const start = event.startTime ? event.startTime.slice(0, 5) : "TBA";
  const end = event.endTime ? event.endTime.slice(0, 5) : "";
  return end ? `${start} - ${end}` : start;
}

// I-171 DEC-2: a recurring series (a monthly retreat, later a weekly jam) is one row per date in
// the DB (D-01), but listing every date buries the one-off events around it. Keep the earliest
// instance per series and fold the rest into its `moreDates`. Expects input sorted by start date.
// Run it *after* any client-side filtering, so a month filter still finds a later instance.
export function collapseRecurringSeries<T extends EventListItem>(events: T[]): T[] {
  const firstBySeries = new Map<string, T>();
  const result: T[] = [];
  for (const event of events) {
    const seriesId = event.recurringSeriesId;
    if (!seriesId) {
      result.push(event);
      continue;
    }
    const first = firstBySeries.get(seriesId);
    if (first) {
      first.moreDates = [...(first.moreDates ?? []), event.startDate];
      if (first.availability && !event.availability && !event.cancelled) first.laterDateOpen = true;
      continue;
    }
    const copy = { ...event, moreDates: [] };
    firstBySeries.set(seriesId, copy);
    result.push(copy);
  }
  return result;
}

// "Also Jan 7, Mar 18 and 4 more dates": the next two later dates, then a count.
export function formatMoreDates(dates: string[], shown = 2) {
  if (dates.length === 0) return "";
  const fmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
  const listed = dates.slice(0, shown).map((d) => fmt.format(new Date(`${d}T12:00:00`))).join(", ");
  const rest = dates.length - shown;
  return rest > 0 ? `Also ${listed} and ${rest} more ${rest === 1 ? "date" : "dates"}` : `Also ${listed}`;
}

// A segment's date and time, e.g. "Sep 26, 2026 · 10:30 - 13:00", or just the time when the
// segment has no date of its own (sessions within a single-day event).
export function formatSegmentWhen(segment: Pick<SegmentItem, "startDate" | "endDate" | "startTime" | "endTime">) {
  const date = segment.startDate
    ? formatEventDateRange({ startDate: segment.startDate, endDate: segment.endDate ?? segment.startDate })
    : "";
  const start = segment.startTime?.slice(0, 5);
  const end = segment.endTime?.slice(0, 5);
  const time = start && end && end !== start ? `${start} - ${end}` : start ?? "";
  return [date, time].filter(Boolean).join(" · ");
}

// I-073 duration filter: trip length, a separate question from event type (a `workshop` runs from
// one day to a weekend, a `long_jam` from half a day to a week). Bands from the live distribution
// (2026-10-14: 6 / 77 / 63 / 37 upcoming events), framed as how much time it costs you.
export const DURATION_BANDS = [
  { value: "day", label: "One day", min: 1, max: 1 },
  { value: "weekend", label: "A weekend (2-3 days)", min: 2, max: 3 },
  { value: "week", label: "Up to a week (4-7 days)", min: 4, max: 7 },
  { value: "longer", label: "Longer (8+ days)", min: 8, max: Infinity },
] as const;

export function eventDayCount(event: Pick<EventListItem, "startDate" | "endDate">) {
  const start = Date.parse(`${event.startDate}T00:00:00Z`);
  const end = Date.parse(`${(event.endDate || event.startDate)}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000) + 1;
}

export function matchesDurationBand(
  event: Pick<EventListItem, "startDate" | "endDate" | "classSeries">,
  band: string,
) {
  // A class series spans weeks but is a few hours a week near home, not an 8+ day trip: it
  // counts as its sessions, a day each (DEC-8).
  if (event.classSeries) return band === "day";
  const def = DURATION_BANDS.find((b) => b.value === band);
  if (!def) return true;
  const days = eventDayCount(event);
  return days >= def.min && days <= def.max;
}
