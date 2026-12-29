import { isClassSeries, type SegmentItem } from "@/lib/event-display";
import type { EventAvailability } from "@/lib/event-availability";

// I-133: the week view on city pages. Turns events into dated entries, one per day something takes
// place, so a weekly jam appears in every week it really runs and in no week it skips.
export type WeekEntry = {
  key: string;
  href: string;
  title: string;
  type: string;
  venue: string | null;
  startDate: string;
  endDate: string;
  time: string;
  note: string | null;
  availability: EventAvailability | null;
};

export type WeekSource = {
  id: string;
  href: string;
  title: string;
  type: string;
  venue: string | null;
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  availability: EventAvailability | null;
  segments: SegmentItem[] | null;
};

const DAY_MS = 86_400_000;
export const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const hhmm = (t: string | null | undefined) => t?.slice(0, 5) ?? "";
const timeRange = (start?: string | null, end?: string | null) => [hhmm(start), hhmm(end)].filter(Boolean).join("–");

// Up to this long, an event is one block ("Jan 2 – 8"). Anything longer with dated parts (a training
// in modules, a course) only takes place on those parts, so each part is its own entry.
const BLOCK_MAX_DAYS = 14;

export function buildWeekEntries(events: WeekSource[]): WeekEntry[] {
  return events.flatMap((e): WeekEntry[] => {
    const base = { href: e.href, title: e.title, type: e.type, venue: e.venue, availability: e.availability };
    const whole = { ...base, key: e.id, startDate: e.startDate, endDate: e.endDate };

    if (e.startDate === e.endDate) {
      // "Class 20:00, Jam 21:30": tells people who only come for the jam when to arrive.
      const parts = (e.segments ?? []).filter((s) => s.startTime && !s.cancelled);
      const note = parts.length > 1 && parts.length <= 3 ? parts.map((s) => `${s.title} ${hhmm(s.startTime)}`).join(", ") : null;
      return [{ ...whole, time: timeRange(e.startTime, e.endTime), note }];
    }

    const course = isClassSeries(e);
    const days = (Date.parse(e.endDate) - Date.parse(e.startDate)) / DAY_MS + 1;
    const dated = (e.segments ?? []).filter((s) => s.startDate);
    if (dated.length === 0 || (!course && days <= BLOCK_MAX_DAYS)) {
      return [{ ...whole, time: "", note: course ? "Course, booked as a whole" : null }];
    }
    return dated
      .filter((s) => !s.cancelled)
      .map((s, i) => ({
        ...base,
        key: `${e.id}-${i}`,
        startDate: s.startDate!,
        endDate: s.endDate ?? s.startDate!,
        time: timeRange(s.startTime ?? (course ? e.startTime : null), s.endTime ?? (course ? e.endTime : null)),
        note: course ? `${s.title} of a course booked as a whole` : s.title,
      }));
  });
}

export type Week = {
  start: string;
  end: string;
  // Runs over several days: listed once above the days instead of repeated on each.
  spanning: WeekEntry[];
  days: { date: string; entries: WeekEntry[] }[];
};

// Seven days from `start`. Counting from today rather than from Monday keeps the first view full:
// on a Sunday, a calendar week would have one day left.
export function getWeek(entries: WeekEntry[], start: string): Week {
  const end = addDays(start, 6);
  const inWeek = entries.filter((e) => e.startDate <= end && e.endDate >= start);
  return {
    start,
    end,
    spanning: inWeek
      .filter((e) => e.startDate !== e.endDate)
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title)),
    days: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i);
      return {
        date,
        entries: inWeek
          .filter((e) => e.startDate === date && e.endDate === date)
          .sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title)),
      };
    }),
  };
}
