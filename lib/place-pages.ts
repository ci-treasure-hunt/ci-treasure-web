import { getCommunitiesInCountry, type Community } from "@/lib/communities";
import type { CountryMapMarker, CountryTeacher, CountryVenue } from "@/lib/country-pages";
import { collapseRecurringSeries, upcomingClassSeriesFilter, type EventListItem } from "@/lib/event-display";
import { mapEventRow, normalizeSegments, type SupabaseEventRow } from "@/lib/events";
import { buildWeekEntries, type WeekEntry } from "@/lib/place-week";
import { createClient as createStaticClient } from "@/lib/supabase/static";
import { safeExternalUrl } from "@/lib/url-safety";

// I-133: city and region pages. A page is a *place*: a circle on the map for events, venues and
// communities, plus a list of city names for teachers, who have no coordinates on purpose (I-132).
//
// TEST STAGE: the one place lives here in code and is noindexed and unlinked. Once the page is
// approved, these fields move to a reviewed `place_pages` table, like country_summaries.
export type Place = {
  slug: string;
  name: string;
  countryIso: string;
  lat: number;
  lng: number;
  radiusKm: number;
  timeZone: string;
  teacherCities: string[];
  intro: string;
  // When someone last compared the regular jams and classes with the groups and organizers' pages.
  lastChecked: string;
  // The group(s) where changes are posted first, by community slug, most useful first.
  mainCommunities: string[];
  guide: { title: string; text: string }[];
};

const PLACES: Place[] = [
  {
    slug: "berlin",
    name: "Berlin",
    countryIso: "DE",
    lat: 52.5174,
    lng: 13.3951,
    radiusKm: 30,
    timeZone: "Europe/Berlin",
    teacherCities: ["Berlin"],
    intro: "Berlin has regular jams and classes from Monday to Sunday, in studios across the city.",
    lastChecked: "2026-12-29",
    mainCommunities: ["ci-in-berlin-around", "contact-improvisation-in-berlin-germany"],
    guide: [
      {
        title: "Your first time",
        text: "Start with an evening that opens with a class. The Friday class and jam at PHYNIXtanzt and the Sunday evening at marameo are open to all levels, and the Queer CI Class & Jam at Tanzfabrik welcomes beginners. The Tuesday morning jam at K77 is silent and focused, and CI on Mat is for people with some practice.",
      },
      {
        title: "What to expect",
        text: "Most sessions are drop-in and cost between 5 and 20 euros, often on a sliding scale. Be on time: some sessions close the door when they start. Jams pause around holidays, and a single date can be skipped at short notice.",
      },
      {
        title: "Where people dance",
        text: "Much of it happens in Kreuzberg, at Studio2 in the former Bethanien hospital and at Tanzfabrik. PHYNIXtanzt is close by, near Südstern. K77 is in Prenzlauer Berg, marameo in Mitte, and Lake Studios further out in Friedrichshagen.",
      },
      {
        title: "A little history",
        text: "Christine Vilardo and Jacalyn Carley offered workshops in West Berlin in the late 1970s. Tanzfabrik Berlin was founded in 1978, with Contact Improvisation as one of its founding disciplines, and from 1986 its summer intensives brought American teachers to the city.",
      },
    ],
  },
];

export function getPlace(slug: string): Place | null {
  return PLACES.find((p) => p.slug === slug) ?? null;
}

export type RegularSession = {
  id: string;
  title: string;
  href: string;
  type: string;
  weekday: number; // 0 = Monday
  weekly: boolean;
  time: string;
  venue: string | null;
  nextDates: string[];
};

export type PlacePageData = {
  place: Place;
  today: string;
  week: WeekEntry[];
  regular: RegularSession[];
  events: EventListItem[];
  mainCommunities: Community[];
  communities: Community[];
  venues: CountryVenue[];
  teachers: CountryTeacher[];
  mapMarkers: CountryMapMarker[];
};

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const DAY_MS = 86_400_000;
const REGULAR_TYPES = new Set(["jam", "class", "lab"]);

type PlaceEventRow = SupabaseEventRow & { venues: { name: string } | null; address: { venue_name?: string } | null };

// One line per recurring jam or class. Every date is its own row in the database, so listing them
// one by one would bury the workshops (Berlin: 110 rows, about 20 different things).
function buildRegularSessions(rows: PlaceEventRow[]): RegularSession[] {
  const bySeries = new Map<string, PlaceEventRow[]>();
  for (const row of rows) {
    const key = row.series_id as string;
    bySeries.set(key, [...(bySeries.get(key) ?? []), row]);
  }
  return [...bySeries.values()]
    .map((dates) => {
      const first = dates[0];
      const days = dates.map((d) => Date.parse(`${d.start_date}T00:00:00Z`));
      const gaps = days.slice(1).map((d, i) => Math.round((d - days[i]) / DAY_MS));
      const item = mapEventRow(first);
      return {
        id: first.series_id as string,
        title: first.title,
        href: `/events/${item.slug}`,
        type: first.type,
        weekday: (new Date(days[0]).getUTCDay() + 6) % 7,
        // Now and then a week is skipped (holidays); "every Thursday" still holds if most gaps are 7.
        weekly: gaps.length >= 2 && gaps.filter((g) => g === 7).length / gaps.length >= 0.8,
        time: [first.start_time, first.end_time].filter(Boolean).map((t) => t!.slice(0, 5)).join("–"),
        venue: first.venues?.name ?? first.address?.venue_name ?? null,
        nextDates: dates.slice(0, 3).map((d) => d.start_date),
      };
    })
    .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time));
}

export async function getPlacePageData(slug: string): Promise<PlacePageData | null> {
  const place = getPlace(slug);
  if (!place) return null;

  const supabase = createStaticClient();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: place.timeZone }).format(new Date());
  // Box around the circle for the query, exact distance afterwards.
  const dLat = place.radiusKm / 111;
  const dLng = dLat / Math.cos((place.lat * Math.PI) / 180);
  const inside = (r: { lat: number | null; lng: number | null }) =>
    r.lat !== null && r.lng !== null && distanceKm(place.lat, place.lng, r.lat, r.lng) <= place.radiusKm;

  const [communityRows, teacherResult, eventResult, venueResult] = await Promise.all([
    getCommunitiesInCountry(place.countryIso),
    supabase
      .from("profiles")
      .select("id, name, slug, city, bio, image_url, image_status, website, instagram, facebook")
      .eq("country", place.countryIso)
      .in("city", place.teacherCities)
      .eq("visibility", "public")
      .eq("is_teacher", true)
      .order("name"),
    supabase
      .from("events")
      .select(
        "id, short_id, title, description, type, start_date, end_date, start_time, end_time, city, country, format, image_url, lat, lng, discipline, features, language, cancelled, availability, segments, address, series_id, event_series(series_type), venues(name)",
      )
      .eq("status", "published")
      .eq("cancelled", false)
      .gte("end_date", today)
      .gte("lat", place.lat - dLat)
      .lte("lat", place.lat + dLat)
      .gte("lng", place.lng - dLng)
      .lte("lng", place.lng + dLng)
      .or(upcomingClassSeriesFilter(today))
      .order("start_date", { ascending: true }),
    supabase
      .from("venues")
      .select("id, name, slug, city, description, image_url, lat, lng")
      .eq("country", place.countryIso)
      .eq("visibility", "public")
      .eq("show_in_list", true)
      .order("name"),
  ]);
  for (const { error } of [teacherResult, eventResult, venueResult]) if (error) throw new Error(error.message);

  const eventRows = ((eventResult.data ?? []) as unknown as PlaceEventRow[]).filter(
    (e) => inside({ lat: e.lat, lng: e.lng }) && e.format !== "online",
  );
  const isRegular = (e: PlaceEventRow) =>
    REGULAR_TYPES.has(e.type) && Boolean(e.series_id) && e.event_series?.series_type === "recurring";
  const week = buildWeekEntries(
    eventRows.map((row) => {
      const e = mapEventRow(row);
      return {
        ...{ id: e.id, title: e.title, type: e.type, startDate: e.startDate, endDate: e.endDate },
        ...{ startTime: e.startTime, endTime: e.endTime, availability: e.availability },
        href: `/events/${e.slug}`,
        venue: row.venues?.name ?? row.address?.venue_name ?? null,
        segments: normalizeSegments(row.segments)?.items ?? null,
      };
    }),
  ).filter((e) => e.endDate >= today);
  const regular = buildRegularSessions(eventRows.filter(isRegular));
  const events = collapseRecurringSeries(eventRows.filter((e) => !isRegular(e)).map(mapEventRow));

  // Country-wide associations are pinned to some city, but they are not a group you can join there.
  const communities = communityRows.filter((c) => c.city !== "Whole Country" && inside({ lat: c.latitude ?? null, lng: c.longitude ?? null }));
  const venues: CountryVenue[] = (venueResult.data ?? []).filter(inside).map((v) => ({
    id: v.id, name: v.name, slug: v.slug, city: v.city, description: v.description, imageUrl: v.image_url, lat: v.lat, lng: v.lng,
  }));
  const teachers: CountryTeacher[] = (teacherResult.data ?? []).map((t) => ({
    id: t.id, name: t.name, slug: t.slug, city: t.city, bio: t.bio,
    imageUrl: t.image_status === "approved" ? t.image_url : null,
    linkUrl: safeExternalUrl(t.website ?? t.instagram ?? t.facebook),
  }));

  // City-wide groups sit on the city's center point, so they would only stack up there: venues and
  // events carry the map.
  const mapMarkers: CountryMapMarker[] = [
    ...events.flatMap((e) =>
      typeof e.lat === "number" && typeof e.lng === "number"
        ? [{ id: e.id, type: "event" as const, title: e.title, href: `/events/${e.slug}`, lat: e.lat, lng: e.lng }]
        : [],
    ),
    ...venues.flatMap((v) =>
      v.lat !== null && v.lng !== null
        ? [{ id: v.id, type: "venue" as const, title: v.name, href: `/venues/${v.slug}`, lat: v.lat, lng: v.lng }]
        : [],
    ),
  ];

  const mainCommunities = place.mainCommunities.flatMap((slug) => communities.find((c) => c.slug === slug) ?? []);
  const otherCommunities = communities.filter((c) => !mainCommunities.includes(c));

  return { place, today, week, regular, events, mainCommunities, communities: otherCommunities, venues, teachers, mapMarkers };
}

