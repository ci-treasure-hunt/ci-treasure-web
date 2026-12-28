// I-199: an event's sold-out status. Pure and client-safe, like lib/event-display.ts.
//
// No value means open OR unknown. Most events never get a status, so nothing may present a missing
// one as "places available".
import { isUpcomingListing } from "@/lib/event-display";

export type EventAvailability = "sold_out" | "waitlist";

export function normalizeAvailability(value: unknown): EventAvailability | null {
  return value === "sold_out" || value === "waitlist" ? value : null;
}

// The organizer and admin selects. "" is stored as NULL.
export const AVAILABILITY_OPTIONS: Array<{ value: EventAvailability | ""; label: string }> = [
  { value: "", label: "Open" },
  { value: "sold_out", label: "Sold out" },
  { value: "waitlist", label: "Sold out, waiting list open" },
];

export function availabilityOptionLabel(value: EventAvailability | null): string {
  return AVAILABILITY_OPTIONS.find((o) => o.value === (value ?? ""))!.label;
}

type StatusEvent = {
  type: string;
  startDate: string;
  endDate: string;
  cancelled?: boolean | null;
  availability?: EventAvailability | null;
  laterDateOpen?: boolean;
};

const todayIso = () => new Date().toISOString().slice(0, 10);

// The status to show, if any. Cancelled wins, and once nobody can join any more (the event ended,
// or a class series booked as a whole has started) it no longer matters.
export function shownAvailability(event: StatusEvent, today = todayIso()): EventAvailability | null {
  if (event.cancelled || !event.availability) return null;
  return isUpcomingListing(event, today) ? event.availability : null;
}

export type StatusBadge = { label: string; tone: "cancelled" | "sold_out" };

// One badge for every card, the map popup and the series list.
export function eventStatusBadge(event: StatusEvent, today = todayIso()): StatusBadge | null {
  if (event.cancelled) return { label: "Cancelled", tone: "cancelled" };
  const availability = shownAvailability(event, today);
  if (!availability) return null;
  // A collapsed recurring series stands for all its dates; "Sold out" alone would write them all off.
  if (event.laterDateOpen) return { label: "Next date sold out", tone: "sold_out" };
  return { label: availability === "waitlist" ? "Sold out · Waiting list" : "Sold out", tone: "sold_out" };
}

export const STATUS_BADGE_CLASS: Record<StatusBadge["tone"], string> = {
  cancelled: "bg-rose-100 text-rose-700",
  sold_out: "bg-amber-100 text-amber-800",
};
