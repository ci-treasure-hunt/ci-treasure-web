// I-211: when a price applies. Two optional dates on an events.price item, named after the
// schema.org Offer properties they are published as (validFrom, validThrough):
//   valid_from     first day the price applies
//   valid_through  last day it applies
// Both are whole days, inclusive, in the event's own timezone. An item without them is always valid.
//
// headlinePrice() in supabase/functions/_shared/announce-format.ts and headline_price() in the hub's
// scripts/edit_announcement.py carry the same rule for the Telegram posts; keep them in step.

export type PriceDates = { validFrom?: string | null; validThrough?: string | null };
export type PriceStatus = "current" | "ended" | "upcoming";

// A real calendar day written YYYY-MM-DD, else null ("2027-02-30" is null, not March 2). Years outside
// 20xx are refused: typing "27" into a date field gives 0027, which would end the price for good.
export function normalizePriceDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const day = value.trim();
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
}

export function todayInTimezone(timezone: string | null | undefined, now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function priceStatus(item: PriceDates, today: string): PriceStatus {
  if (item.validThrough && item.validThrough < today) return "ended";
  if (item.validFrom && item.validFrom > today) return "upcoming";
  return "current";
}

// The prices a dancer can still get: today's, or the coming ones when none applies today. Empty when
// all have ended: showing no price is better than showing one nobody can pay any more.
export function applicablePrices<T extends PriceDates>(items: T[], today: string): T[] {
  const current = items.filter((item) => priceStatus(item, today) === "current");
  return current.length ? current : items.filter((item) => priceStatus(item, today) === "upcoming");
}

// What search engines get: the first price that applies today and, when it has a last day, the first
// one that applies the day after. Event pages are cached for up to a week, so the next price has to be
// in there already. It may have no dates itself (an early bird with a date, a regular price without).
export function offerPrices<T extends PriceDates>(items: T[], today: string): T[] {
  const first = applicablePrices(items, today)[0];
  if (!first) return [];
  if (!first.validThrough) return [first];
  const dayAfter = new Date(Date.parse(`${first.validThrough}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const next = applicablePrices(items, dayAfter)[0];
  return next ? [first, next] : [first];
}

function formatDay(day: string, withYear: boolean) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(withYear && { year: "numeric" }),
  }).format(new Date(`${day}T00:00:00Z`));
}

// "Until Jan 11, 2027" · "From Jan 12, 2027" · "Dec 1, 2026 to Jan 11, 2027" · "Jan 2 to Jan 11, 2027"
export function formatPriceDates({ validFrom, validThrough }: PriceDates): string | null {
  if (validFrom && validThrough) {
    if (validFrom === validThrough) return `Only on ${formatDay(validFrom, true)}`;
    const sameYear = validFrom.slice(0, 4) === validThrough.slice(0, 4);
    return `${formatDay(validFrom, !sameYear)} to ${formatDay(validThrough, true)}`;
  }
  if (validThrough) return `Until ${formatDay(validThrough, true)}`;
  if (validFrom) return `From ${formatDay(validFrom, true)}`;
  return null;
}

// Form check, shared by the organizer form and both admin routes. Returns the message to show.
export function priceDatesError(items: Array<PriceDates & { description?: string }>): string | null {
  for (const item of items) {
    for (const value of [item.validFrom, item.validThrough]) {
      if (value?.trim() && !normalizePriceDate(value)) return `"${value}" isn't a valid date for a price.`;
    }
    if (item.validFrom && item.validThrough && item.validThrough < item.validFrom) {
      return `The price${item.description?.trim() ? ` "${item.description.trim()}"` : ""} ends before it starts. Check its two dates.`;
    }
  }
  return null;
}
