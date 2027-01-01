// I-209 A6: city and country of a calendar entry. Calendars write the place as free text, or not at all.
// Same source as lib/geocode.ts (OpenStreetMap Nominatim: one request per second, own User-Agent).
import { COUNTRIES } from "@/lib/countries";

const USER_AGENT = "CITreasureHunt/1.0 (https://citreasurehunt.com)";

export type Place = { city: string; country: string; source: "location" | "title" | "region" };

type Hit = { address?: Record<string, string> };

/** City and country of a search result, or null if it is only a region or a country. */
export function placeFromHit(hit: Hit | undefined): { city: string; country: string } | null {
  const a = hit?.address;
  // Some places come back as their council, e.g. "City of Edinburgh" or "Drom HaSharon Regional Council".
  const city = [a?.city, a?.town, a?.village, a?.hamlet, a?.municipality]
    .map((name) => name?.replace(/^(City of|Greater) /, ""))
    .find((name) => name && !/council|district|county|region/i.test(name));
  const country = a?.country_code?.toUpperCase();
  return city && country && COUNTRIES.some((c) => c.code === country) ? { city, country } : null;
}

/** "Paris, FR" and "Belgium" give the country our source list names, "Worldwide" gives none. */
export function regionCountry(region: string): string | null {
  const last = region.split(",").pop()?.trim() ?? "";
  return COUNTRIES.find((c) => c.code === last || c.name.toLowerCase() === last.toLowerCase())?.code ?? null;
}

/** The whole text first. A studio name in front often makes the search miss, so then without the first parts. */
export function locationQueries(location: string): string[] {
  const text = location.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  if (!text || /^https?:/i.test(text)) return [];
  const parts = text.split(",").map((part) => part.trim()).filter(Boolean);
  return [...new Set([text, parts.slice(1).join(", "), parts.slice(2).join(", ")])].filter((query) => query.length > 2);
}

let lastRequest = 0;

async function search(query: string, country: string | null): Promise<{ city: string; country: string } | null> {
  const wait = lastRequest + 1100 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequest = Date.now();
  const params = new URLSearchParams({ q: query, format: "jsonv2", limit: "1", addressdetails: "1", "accept-language": "en" });
  if (country) params.set("countrycodes", country.toLowerCase());
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(8000),
  });
  // An error is not "no such place": the entry is tried again in the next run.
  if (!response.ok) throw new Error(`Nominatim answered ${response.status}`);
  return placeFromHit(((await response.json()) as Hit[])[0]);
}

export async function findPlace(entry: { location: string; title: string; region: string }): Promise<Place | null> {
  const country = regionCountry(entry.region);
  const queries = locationQueries(entry.location);
  for (const query of queries) {
    // A bare street or studio name exists in many countries, so first look in the calendar's own.
    const hit = (country && (await search(query, country))) || ((!country || query.includes(",")) && (await search(query, null))) || null;
    if (hit) return { ...hit, source: "location" };
  }
  if (entry.title && country) {
    const hit = await search(entry.title, country);
    if (hit) return { ...hit, source: "title" };
  }
  // Only if the entry names no place, or just a house and the country ("Quiet Healing Center, India").
  // Otherwise the calendar's city would be a wrong guess.
  const parts = entry.location.split(",");
  const noCity = queries.length === 0 || (parts.length === 2 && regionCountry(parts[1]) === country);
  if (noCity && !entry.title && country && entry.region.includes(",")) {
    const hit = await search(entry.region, country);
    // "Southern California" is not a city, and the search would offer some town there.
    if (hit?.city.toLowerCase() === entry.region.split(",")[0].trim().toLowerCase()) return { ...hit, source: "region" };
  }
  return null;
}
