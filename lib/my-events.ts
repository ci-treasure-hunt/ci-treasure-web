// I-195: what "my events" means. Pure, used by the homepage list and /dashboard/my-events.
import type { EventListItem } from "./event-display";

export type DancerPreferences = {
  countries: string[];
  /** "DE:Berlin", see cityKey() */
  cities: string[];
  startWithMine: boolean;
};

export const NO_PREFERENCES: DancerPreferences = { countries: [], cities: [], startWithMine: true };

export function cityKey(country: string, city: string): string {
  return `${country}:${city.trim()}`;
}

export function cityKeyLabel(key: string): string {
  return key.slice(3);
}

// "Kraków" and "krakow" are one place.
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type MineRules = {
  countries: ReadonlySet<string>;
  cities: ReadonlySet<string>;
  /** Events of the people and communities someone follows */
  followedEventIds: ReadonlySet<string>;
};

export function mineRules(prefs: DancerPreferences, followedEventIds: Iterable<string> = []): MineRules {
  return {
    countries: new Set(prefs.countries),
    cities: new Set(prefs.cities.map(fold)),
    followedEventIds: new Set(followedEventIds),
  };
}

/** Any one is enough: a chosen country, a chosen city, or someone they follow. */
export function isMine(event: Pick<EventListItem, "id" | "country" | "city">, rules: MineRules): boolean {
  if (rules.followedEventIds.has(event.id)) return true;
  if (!event.country) return false;
  if (rules.countries.has(event.country)) return true;
  return Boolean(event.city) && rules.cities.has(fold(cityKey(event.country, event.city!)));
}

/** Keeps only values the database accepts; the form sends whatever it likes. */
export function cleanPreferences(raw: { countries: string[]; cities: string[]; startWithMine: boolean }): DancerPreferences {
  const countries = [...new Set(raw.countries.filter((c) => /^[A-Z]{2}$/.test(c)))].slice(0, 60);
  const seen = new Set<string>();
  const cities = raw.cities
    .map((c) => c.trim())
    .filter((c) => /^[A-Z]{2}:[^:,<>]{1,80}$/.test(c) && !seen.has(fold(c)) && seen.add(fold(c)))
    .slice(0, 60);
  return { countries, cities, startWithMine: raw.startWithMine };
}
