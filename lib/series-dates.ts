// I-200: pure logic behind "Change dates" on the organizer's series page. Shared by the editor
// (client) and the save action (server). Nothing here may touch Supabase or the network.

import { ISO_DATE, addDays, daysBetween } from "@/lib/date-list";

export type SeriesDateRow = {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  startTime: string | null;
  cancelled: boolean;
  // Changed elsewhere since the page was opened? The save compares this.
  updatedAt: string;
  // Past, already running, or not this organizer's to edit. Still counts for same-day conflicts.
  locked: boolean;
};

// removed: dropped by a new rhythm. Unlike a cancelled date it disappears from the site.
export type DateDraft = Record<string, { date: string; cancelled: boolean; removed?: boolean }>;

export function draftFrom(rows: SeriesDateRow[]): DateDraft {
  return Object.fromEntries(rows.map((r) => [r.id, { date: r.startDate, cancelled: r.cancelled }]));
}

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function changedRows(rows: SeriesDateRow[], draft: DateDraft): SeriesDateRow[] {
  return rows.filter((r) => {
    const d = draft[r.id];
    return !r.locked && d && (Boolean(d.removed) || d.date !== r.startDate || d.cancelled !== r.cancelled);
  });
}

// The dates that would move along: later in the original order, still happening, and editable.
// Cancelled dates stay where they are.
export function laterRows(rows: SeriesDateRow[], draft: DateDraft, id: string): SeriesDateRow[] {
  const row = rows.find((r) => r.id === id);
  if (!row) return [];
  return rows.filter((r) => r.startDate > row.startDate && !r.locked && !r.cancelled && !draft[r.id]?.cancelled && !draft[r.id]?.removed);
}

export function moveLater(rows: SeriesDateRow[], draft: DateDraft, id: string, days: number): DateDraft {
  const next = { ...draft };
  for (const r of laterRows(rows, draft, id)) {
    if (isIsoDate(next[r.id].date)) next[r.id] = { ...next[r.id], date: addDays(next[r.id].date, days) };
  }
  return next;
}

// Problems that block saving, by row id. Only changed rows are checked, so an oddity that was
// already there (two groups on one evening) never stops an unrelated change.
export function dateProblems(rows: SeriesDateRow[], draft: DateDraft, today: string): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const r of changedRows(rows, draft)) {
    const { date, cancelled, removed } = draft[r.id];
    if (removed) continue;
    if (!isIsoDate(date)) {
      problems[r.id] = "Choose a date.";
      continue;
    }
    if (date < today) {
      problems[r.id] = "This date is in the past.";
      continue;
    }
    if (cancelled) continue;
    const other = rows.find((o) => o.id !== r.id && !draft[o.id]?.removed && draft[o.id]?.date === date && o.startTime === r.startTime);
    if (!other) continue;
    problems[r.id] = draft[other.id].cancelled
      ? `${formatSeriesDay(date, today)} is marked as not happening. Choose another date or mark this one too.`
      : `The series already has ${formatSeriesDay(date, today)}.`;
  }
  return problems;
}

// The same for new dates, by index. `until` is the six-month limit for adding.
export function addedProblems(
  rows: SeriesDateRow[],
  draft: DateDraft,
  added: string[],
  today: string,
  until: string,
): Record<number, string> {
  const problems: Record<number, string> = {};
  added.forEach((date, i) => {
    if (!isIsoDate(date)) problems[i] = "Choose a date.";
    else if (date < today) problems[i] = "This date is in the past.";
    else if (date > until) problems[i] = "This is more than six months ahead. Add it closer to the time.";
    else if (added.indexOf(date) !== i || rows.some((r) => !draft[r.id]?.removed && draft[r.id]?.date === date)) {
      problems[i] = `The series already has ${formatSeriesDay(date, today)}.`;
    }
  });
  return problems;
}

// "Mon, Jan 18", with the year once it isn't the current one.
export function formatSeriesDay(iso: string, today: string): string {
  if (!isIsoDate(iso)) return iso;
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(iso.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" as const } : {}),
  });
}

// 7 -> "one week later", -1 -> "one day earlier", 10 -> "10 days later".
export function describeShift(days: number): string {
  const n = Math.abs(days);
  const amount = n % 7 === 0 ? (n === 7 ? "one week" : `${n / 7} weeks`) : n === 1 ? "one day" : `${n} days`;
  return `${amount} ${days > 0 ? "later" : "earlier"}`;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function weekdayOf(iso: string): string {
  return WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
}

// A title naming the old weekday ("Prague Tuesday CI Jam") after a move to another one. We only
// point it out; the text is the organizer's.
export function staleWeekday(rows: SeriesDateRow[], draft: DateDraft): string | null {
  for (const r of changedRows(rows, draft)) {
    const { date, cancelled, removed } = draft[r.id];
    if (cancelled || removed || !isIsoDate(date)) continue;
    const before = weekdayOf(r.startDate);
    if (weekdayOf(date) !== before && new RegExp(`\\b${before}s?\\b`, "i").test(r.title)) {
      return before[0].toUpperCase() + before.slice(1);
    }
  }
  return null;
}

export function endDateFor(row: Pick<SeriesDateRow, "startDate" | "endDate">, newStart: string): string {
  return addDays(newStart, daysBetween(row.startDate, row.endDate));
}

// How far this save moves the rhythm itself, for renewals. Accepting "move them all" says so
// directly. Moving the last two dates by the same amount one by one means the same thing (Yoad did
// exactly that); a single moved date is an exception and leaves the rhythm alone.
export function rhythmShiftFor(rows: SeriesDateRow[], draft: DateDraft, acceptedDays: number): number {
  if (acceptedDays) return acceptedDays;
  const happening = rows.filter((r) => !r.cancelled && !draft[r.id].cancelled && !draft[r.id].removed && isIsoDate(draft[r.id].date));
  if (happening.length < 2) return 0;
  const [a, b] = happening.slice(-2).map((r) => daysBetween(r.startDate, draft[r.id].date));
  return a === b ? a : 0;
}
