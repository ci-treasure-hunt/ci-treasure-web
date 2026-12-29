import type { EventListItem } from "@/lib/event-display";

// I-073 date range filter: "I'm in Thailand from March 10 to 24, what is on?"
export type DateRange = { from: string; to: string };

// A real calendar date as YYYY-MM-DD, else "". A date field reports half-typed years ("0002-03-10")
// while someone is typing 2027, and URLs can carry anything, so both go through here.
export function parseDateParam(value: string | null | undefined): string {
  if (!value || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : "";
}

// Dates entered the wrong way round are read as the range they span.
export function normalizeDateRange(from: string, to: string): DateRange {
  return from && to && from > to ? { from: to, to: from } : { from, to };
}

// Default: the event is on at some point in the range, the same window rule as the MCP server's
// search_events. `fits` keeps only events that lie completely inside it. Either end may be open.
export function matchesDateRange(
  event: Pick<EventListItem, "startDate" | "endDate" | "classSeries" | "selfPaced">,
  { from, to }: DateRange,
  fits = false,
): boolean {
  if (!from && !to) return true;
  // Its dates are the listing period, not a time to be there (I-191).
  if (event.selfPaced) return false;
  const end = event.endDate || event.startDate;
  // A class series is booked as a whole (DEC-8), so it can only be joined at its start.
  const mustStartInside = fits || Boolean(event.classSeries);
  if (from && (mustStartInside ? event.startDate : end) < from) return false;
  if (to && (fits ? end : event.startDate) > to) return false;
  return true;
}
