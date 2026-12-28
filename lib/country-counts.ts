import type { CountryIndexEntry } from "@/lib/country-index";

// Client-safe helpers (type-only import above), shared by the /countries map and lists.
type Counts = Pick<CountryIndexEntry, "communities" | "teachers" | "events" | "venues">;

export function listingTotal(c: Counts) {
  return c.communities + c.teachers + c.events + c.venues;
}

// "4 communities · 2 teachers", same order as the country page's own stat strip.
export function countryCounts(c: Counts) {
  const part = (n: number, one: string, many = `${one}s`) => (n > 0 ? `${n}\u00a0${(n === 1 ? one : many).replace(" ", "\u00a0")}` : null);
  return [
    part(c.communities, "community", "communities"),
    part(c.teachers, "teacher"),
    part(c.events, "upcoming event"),
    part(c.venues, "venue"),
  ]
    .filter(Boolean)
    .join(" · ");
}
