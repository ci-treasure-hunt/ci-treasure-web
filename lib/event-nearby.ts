import { unstable_cache } from "next/cache";

import { DETAIL_REVALIDATE_SECONDS, eventTag } from "@/lib/cache-tags";
import { type EventListItem, collapseRecurringSeries, upcomingClassSeriesFilter } from "@/lib/event-display";
import { type EventDetail, type SupabaseEventRow, mapEventRow } from "@/lib/events";
import { createClient as createStaticClient } from "@/lib/supabase/static";

// The "where to go from here" block on an event page: what the same teacher does next (ended events
// only), upcoming events nearby, and the CI communities of the city.
export type EventNearby = {
  sameTeachers: EventListItem[];
  events: EventListItem[];
  /** What the heading may claim: all in the event's own city, all within reach, or only the same country. */
  scope: "city" | "nearby" | "country";
  communities: { slug: string; name: string; city: string | null }[];
};

const MAX_EVENTS = 4;
const MAX_TEACHER_EVENTS = 3;
const MAX_COMMUNITIES = 3;
// A Berlin weekly jam would otherwise fill the block on every Berlin page.
const MAX_RECURRING = 2;
const RADIUS_KM = 300;
// "Upcoming with ..." only makes sense for a few names, not for a festival's 40 teachers.
const MAX_TEACHERS_FOR_NEXT = 4;

// No description: up to 300 rows are read and only a handful shown.
export const NEARBY_COLUMNS =
  "id, short_id, title, type, start_date, end_date, start_time, end_time, city, country, format, image_url, lat, lng, discipline, cancelled, availability, segments, series_id, event_series(series_type)";

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function limitRecurring(events: EventListItem[], max: number) {
  let recurring = 0;
  const picked: EventListItem[] = [];
  for (const event of events) {
    if (picked.length === max) break;
    if (event.recurringSeriesId && ++recurring > MAX_RECURRING) continue;
    picked.push(event);
  }
  return picked;
}

const byStart = (a: EventListItem, b: EventListItem) => a.startDate.localeCompare(b.startDate);

async function loadNearby(event: EventDetail, today: string): Promise<EventNearby> {
  const supabase = createStaticClient();
  const siblingIds = new Set(event.seriesSiblings.map((s) => s.id).concat(event.id));
  const teacherSlugs = event.teachers.flatMap((t) => (t.slug ? [t.slug] : []));
  const wantsTeachers = event.isPast && teacherSlugs.length > 0 && event.teachers.length <= MAX_TEACHERS_FOR_NEXT;
  // Not taken from `event`: the detail query does not load the coordinates.
  const { data: point, error: pointError } = await supabase
    .from("events")
    .select("lat, lng, venues(lat, lng)")
    .eq("id", event.id)
    .single();
  if (pointError) throw new Error(pointError.message);
  const venue = point.venues as unknown as { lat: number | null; lng: number | null } | null;
  const lat: number | null = point.lat ?? venue?.lat ?? null;
  const lng: number | null = point.lng ?? venue?.lng ?? null;
  const hasPoint = lat !== null && lng !== null;

  const upcoming = () =>
    supabase
      .from("events")
      .select(NEARBY_COLUMNS)
      .eq("status", "published")
      .neq("format", "online")
      .not("cancelled", "is", true)
      .gte("start_date", today)
      .or(upcomingClassSeriesFilter(today))
      .order("start_date")
      .order("id")
      .limit(300);

  // The box is wider than the radius; the exact distance is checked below.
  const dLat = RADIUS_KM / 111;
  const dLng = hasPoint ? Math.min(180, dLat / Math.max(0.1, Math.cos((lat * Math.PI) / 180))) : 0;
  const nearbyQuery = hasPoint
    ? upcoming().gte("lat", lat - dLat).lte("lat", lat + dLat).gte("lng", lng - dLng).lte("lng", lng + dLng)
    : event.country
      ? upcoming().eq("country", event.country)
      : null;

  const [nearbyRes, countryRes, teacherRes, communityRes] = await Promise.all([
    nearbyQuery,
    // Fills up sparse regions: the nearest events in the same country, however far.
    hasPoint && event.country ? upcoming().eq("country", event.country) : null,
    wantsTeachers
      ? supabase
          .from("event_teachers")
          .select(`profiles!inner(slug), events!inner(${NEARBY_COLUMNS})`)
          .in("profiles.slug", teacherSlugs)
          .eq("events.status", "published")
          .gte("events.start_date", today)
          .not("events.cancelled", "is", true)
      : null,
    event.city && event.country
      ? supabase
          .from("communities")
          .select("slug, name, city")
          .eq("city", event.city)
          .eq("country", event.country)
          .eq("status", "published")
          .is("deleted_at", null)
          .contains("discipline", ["contact_improvisation"])
          .order("name")
      : null,
  ]);
  // Throw rather than cache a page without its links for a week (I-175).
  for (const res of [nearbyRes, countryRes, teacherRes, communityRes]) if (res?.error) throw new Error(res.error.message);

  const seen = new Set<string>();
  const usable = (rows: unknown[] | null | undefined) =>
    collapseRecurringSeries(
      ((rows ?? []) as SupabaseEventRow[])
        .filter((row) => !siblingIds.has(row.id) && !seen.has(row.id) && seen.add(row.id))
        .map((row) => ({ ...mapEventRow(row), description: null }))
        .sort(byStart),
    );

  const sameTeachers = limitRecurring(
    usable((teacherRes?.data as { events: unknown }[] | null | undefined)?.map((row) => row.events)),
    MAX_TEACHER_EVENTS,
  );

  const km = (e: EventListItem) =>
    hasPoint && e.lat !== null && e.lng !== null ? distanceKm(lat, lng, e.lat, e.lng) : Number.MAX_VALUE;
  const nearRows = (nearbyRes?.data ?? []) as unknown[];
  const countryRows = (countryRes?.data ?? []) as unknown[];
  const candidates = usable([...nearRows, ...countryRows])
    .filter((e) => e.discipline.some((d) => event.discipline.includes(d)))
    .filter((e) => e.country === event.country || km(e) <= RADIUS_KM)
    // Nearest first, in 25 km steps so that within one city the date decides.
    .sort((a, b) => Math.floor(km(a) / 25) - Math.floor(km(b) / 25) || byStart(a, b));
  const events = limitRecurring(candidates, MAX_EVENTS).sort(byStart);

  const credited = new Set(event.organizingCommunities.map((c) => c.slug));
  return {
    sameTeachers,
    events,
    scope: events.every((e) => e.city === event.city && e.country === event.country)
      ? "city"
      : events.every((e) => km(e) <= RADIUS_KM)
        ? "nearby"
        : "country",
    communities: (communityRes?.data ?? []).filter((c) => !credited.has(c.slug)).slice(0, MAX_COMMUNITIES),
  };
}

// Cached per event and day under the event's own tag only: with the `events` tag every write (~50 a
// day) would re-render every event page (I-175). So the block can be up to a week old, like the page
// itself; EventNearbySection hides events that have ended in the meantime.
// Null when there is nothing to show.
export async function getEventNearby(event: EventDetail): Promise<EventNearby | null> {
  if (event.format === "online") return null;
  const today = new Date().toISOString().slice(0, 10);
  const nearby = await unstable_cache(() => loadNearby(event, today), ["event-nearby-v3", event.shortId, today], {
    tags: [eventTag(event.shortId)],
    revalidate: DETAIL_REVALIDATE_SECONDS,
  })();
  return nearby.sameTeachers.length || nearby.events.length || nearby.communities.length ? nearby : null;
}
