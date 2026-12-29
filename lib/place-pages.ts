import { getCommunitiesInCountry, getPublishedInvitePlatforms, type Community } from "@/lib/communities";
import type { CountryTeacher, CountryVenue } from "@/lib/country-pages";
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
  season?: string;
  // Community slugs, the one to join first on top. The page is mostly a signpost to these.
  groups: string[];
  // The jams everyone should know: recurring series we list (next date comes from the listing) ...
  mainSeries: string[];
  // ... or, where we do not list the dates yet, a pointer to the page that has them.
  mainElsewhere?: { title: string; when: string; where: string; url: string }[];
};

const PLACES: Place[] = [
  {
    ...{ slug: "berlin", name: "Berlin", countryIso: "DE", timeZone: "Europe/Berlin" },
    ...{ lat: 52.5174, lng: 13.3951, radiusKm: 30, teacherCities: ["Berlin"] },
    intro: "There are jams and classes in Berlin all week. Join a group first: that is where changes are posted.",
    groups: ["ci-in-berlin-around", "contact-improvisation-in-berlin-germany"],
    // Marameo Thursday, Friday Jam at PHYNIXtanzt
    mainSeries: ["8c826108-4cdf-4fb7-ac9d-c358cf4098c6", "f2eba343-7036-47e4-9f51-22e397e15c28"],
  },
  {
    ...{ slug: "koh-phangan", name: "Koh Phangan", countryIso: "TH", timeZone: "Asia/Bangkok" },
    ...{ lat: 9.7349, lng: 100.0306, radiusKm: 18, teacherCities: ["Koh Phangan", "Ko Pha Ngan", "Ko Phangan"] },
    intro: "Every winter dancers from many countries meet on this island in the Gulf of Thailand.",
    season: "January to May",
    groups: ["contact-improv-koh-phangan"],
    mainSeries: [],
    mainElsewhere: [
      {
        title: "Community class and jam",
        when: "Monday, Thursday and Saturday, class 18:30, jam 19:45",
        where: "Sati Yoga, Sri Thanu",
        url: "https://www.contactimprovkohphangan.com/class-jam/",
      },
      {
        title: "Water Contact Dance",
        when: "Monday and Wednesday, 10:00 to 12:00",
        where: "Malibu Beach, Chaloklum",
        url: "https://www.contactimprovkohphangan.com/water/",
      },
    ],
  },
  {
    ...{ slug: "bali", name: "Bali", countryIso: "ID", timeZone: "Asia/Makassar" },
    ...{ lat: -8.4, lng: 115.2, radiusKm: 90, teacherCities: ["Bali", "Ubud", "Canggu", "Sanur", "Amed"] },
    intro: "Most Contact Improvisation in Bali happens in and around Ubud.",
    groups: ["ci-community-bali", "unfold-contact-improvisation-research-collective", "seamless"],
    // Unfold: Tuesday open jam, Thursday focus jam
    mainSeries: ["7cff995c-896f-471c-aa9c-8ba07a8c31f4", "aeeb299b-0ff0-4cd3-b333-047aad6f9b3e"],
  },
  {
    ...{ slug: "goa", name: "Goa", countryIso: "IN", timeZone: "Asia/Kolkata" },
    ...{ lat: 15.45, lng: 73.9, radiusKm: 55, teacherCities: ["Goa", "Arambol", "Mandrem", "Morjim", "Anjuna"] },
    intro: "In winter dancers gather on Goa's northern coast, most of them in the village of Arambol.",
    season: "November to March",
    groups: ["contact-improvisation-goa", "contact-improvisation-india", "incontact"],
    mainSeries: [],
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

// invites: chat platforms whose link we may share, behind the check on the community page.
export type PlaceGroup = Community & { invites: string[] };

export type PlacePageData = {
  place: Place;
  today: string;
  week: WeekEntry[];
  regular: RegularSession[];
  events: EventListItem[];
  groups: PlaceGroup[];
  main: RegularSession[];
  communities: Community[];
  venues: CountryVenue[];
  teachers: CountryTeacher[];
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
  // A series on changing weekdays (a monthly lab, say) has no "every Friday" to show, so it is listed as an event.
  const weekdaysOf = new Map<string, Set<number>>();
  for (const e of eventRows) {
    if (e.series_id) weekdaysOf.set(e.series_id, (weekdaysOf.get(e.series_id) ?? new Set()).add(new Date(e.start_date).getUTCDay()));
  }
  const isRegular = (e: PlaceEventRow) =>
    REGULAR_TYPES.has(e.type) &&
    e.event_series?.series_type === "recurring" &&
    weekdaysOf.get(e.series_id as string)?.size === 1;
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

  const groups = await Promise.all(
    place.groups
      .flatMap((g) => communityRows.find((c) => c.slug === g) ?? [])
      .map(async (c) => ({ ...c, invites: Object.keys(await getPublishedInvitePlatforms(c.id)) })),
  );
  const main = place.mainSeries.flatMap((id) => regular.find((r) => r.id === id) ?? []);

  return {
    ...{ place, today, week, regular, main, events, groups, venues, teachers },
    communities: communities.filter((c) => !place.groups.includes(c.slug)),
  };
}
