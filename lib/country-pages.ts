import { unstable_cache } from "next/cache";
import { CACHE_TAGS, DETAIL_REVALIDATE_SECONDS } from "@/lib/cache-tags";
import { createClient as createStaticClient } from "@/lib/supabase/static";
import { collapseRecurringSeries, getCountryLabel, upcomingClassSeriesFilter, type EventListItem } from "@/lib/event-display";
import { mapEventRow, slugify, type SupabaseEventRow } from "@/lib/events";
import { getCommunitiesInCountry, type Community } from "@/lib/communities";
import { COUNTRY_POINTS } from "@/lib/country-points";
import { distanceKm, NEARBY_COLUMNS } from "@/lib/event-nearby";
import { safeExternalUrl } from "@/lib/url-safety";

function hasSupabaseEnv() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

// I-132: which community (if any) is a country's genuine *national* umbrella group — a judgment
// call requiring local knowledge, not something safely inferred from a data field. "Has a
// website" was the original heuristic; it broke for Greece both ways at once (missed "Contact
// Improvisation Greece", the real national FB group, since it has no website on file; would have
// wrongly promoted "Contact Improvisation Crete" purely because that regional group happens to
// have one). Deliberately not a `communities` table column either — that table is fully
// Airtable-synced (sync-communities.yml, daily), so a manual-only flag there would get silently
// ignored or overwritten by the next sync. Curated here by hand, once per country, at the same
// moment its summary gets written/reviewed.
const NATIONAL_COMMUNITY_SLUGS: Record<string, string[]> = {
  GR: ["contact-improvisation-greece"],
  PT: ["contact-improvisation-portugal"],
  // The contactimprov.es directory, run by Manu Paredes. Renamed from the placeholder "Overview
  // Spain" 2026-08-15; its slug was rewritten to match by hand, with the old one kept in
  // previous_slugs. sync_communities.py reads a row's existing slug back from Supabase and reuses
  // it, so the rename survives the next sync rather than reverting.
  ES: ["contact-improvisacion-espana"],
  // The national Facebook group (~1,300 members), the largest of the three Czech groups and the
  // only country-wide one; Prague and Brno have their own separate city groups. No website on
  // file, same shape as Greece above.
  CZ: ["contact-improvisation-czech-republic"],
  // The national Facebook group (~8,100 members), the only country-wide one; the 13 city and
  // regional groups (Milan, Rome, Naples, Tuscany, ...) are listed separately.
  IT: ["contact-improvisation-italy"],
  // The UK-wide Facebook group. No website on file: the old national site,
  // contactimprovisation.co.uk, stopped resolving in 2026.
  GB: ["contact-improvisation-in-the-uk-ciuk"],
  // The national Facebook group (~12,300 members, 2026-10); the city and regional groups (Paris,
  // Lyon, Grand Ouest, Rhône-Alpes, ...) are listed separately.
  FR: ["dance-contact-improvisation-france"],
  // The national Facebook group "Contact Improvisation Poland" (~2,900 members); its URL slug
  // is /groups/frufestival, but the group itself is country-wide (checked 2026-12-08). Warsaw,
  // Kraków, Wrocław, Poznań and Tricity have their own city groups.
  PL: ["contact-improvisation-poland"],
  // amsterdamjam.nl and its Facebook group: started by the people running the Saturday jam in
  // Amsterdam, it now serves the whole Dutch scene (checked 2026-12-08). Rotterdam, Utrecht,
  // Delft, Groningen and other cities have their own groups.
  NL: ["contact-improvisation-in-netherlands-amsterdam"],
  // The national Facebook group (~3,100 members, admins from across India, checked 2026-12-28).
  // Delhi, Pune, Auroville, Goa and Dharamkot have their own groups.
  IN: ["contact-improvisation-india"],
  // The countrywide Facebook group (admins include Casa Gravedad and EPIICO, checked 2026-12-28).
  // The Mexico City listing shares its link but is a separate city group.
  MX: ["improvisacion-de-contacto-mexico"],
  // contactimprov.ca, the volunteer-run national website (checked 2026-12-28).
  CA: ["contact-improvisation-dance-canada"],
  // contactimprovisation.ch and the national Facebook group (checked 2026-12-28).
  CH: ["contact-improvisation-switzerland"],
  // The national website and Facebook group (checked 2026-12-28).
  BR: ["contato-improvisacao-brasil"],
  // The association's website, contactil.org. The national Telegram group is left out on purpose:
  // it is very small and barely active (2026-12-28).
  IL: ["israeli-contact-improvisation-association"],
  // The national Facebook group; Kontakt Budapest is the city's own (2026-12-28).
  HU: ["contact-improvisation-hungary"],
  // The countrywide community, running the San José jams and the yearly marathon; Nosara and
  // Chirripó have their own groups (checked 2026-12-29).
  CR: ["comunidad-de-improvisacion-de-contacto-de-costa-rica"],
  // ci-turkey.org, the national network, with its Facebook group (checked 2026-12-29). Ankara and
  // Çıralı have their own groups.
  TR: ["contact-improvisation-turkey"],
  // The island-wide Facebook group (checked 2026-12-29); Taipei has its own group.
  TW: ["contact-improvisation-taiwan"],
  // contactimprov-japan.com, the countrywide overview in English (checked 2026-12-28).
  JP: ["contact-improv-japan"],
  // The countrywide Telegram and WhatsApp groups (2026-12-28).
  KR: ["contact-improvisation-korea"],
  // The collective behind the national Encuentro (2026-12-28).
  CO: ["contact-improvisacion-colombia"],
  // The national Facebook group for Lithuania and the national page for Latvia (2026-12-29).
  LT: ["contact-improvisation-lithuania"],
  LV: ["contact-improvisation-latvia"],
  // The national Facebook groups (2026-12-29); Zagreb has its own group.
  HR: ["contact-improvisation-croatia"],
  SI: ["contact-improvisation-slovenija"],
  // The national groups; Helsinki, Jyväskylä and other Finnish cities, and Oslo, Bergen and
  // Trondheim, have their own (checked 2026-12-29).
  FI: ["contact-improvisation-finland"],
  NO: ["contact-improvisation-norway"],
  // The national Facebook groups and Instagram accounts of Ecuador, Peru and Uruguay (checked
  // 2026-12-29). Chile has no countrywide group, only Santiago, Valdivia and Valparaíso.
  EC: ["danza-de-contacto-improvisacion-ecuador"],
  PE: ["contacto-improvisacion-peru"],
  UY: ["contact-improvisacion-uruguay"],
  UA: ["contact-impro-ukraine"],
  // The national Facebook group; Bucharest and Cluj have their own (2026-12-29).
  RO: ["contact-improvisation-romania"],
};

export type CountrySummary = {
  iso: string;
  slug: string;
  label: string;
  summaryText: string;
  updatedAt: string;
};

export type CountryTeacher = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  bio: string | null;
  imageUrl: string | null;
  linkUrl: string | null;
};

export type CountryVenue = {
  id: string;
  name: string;
  slug: string;
  city: string;
  description: string | null;
  imageUrl: string | null;
  lat: number | null;
  lng: number | null;
};

// Unified shape for the combined map — events/venues/communities are all place-like (you can
// go there, join it, attend it), unlike teachers, which is why the map stays a three-type
// layer and doesn't try to plot individual people. See docs/issues/i-132-country-pages.md for
// the reasoning on why teacher coordinates were deliberately not added.
export type CountryMapMarker = {
  id: string;
  type: "event" | "venue" | "community";
  title: string;
  /** Second popup line, e.g. the city. */
  subtitle?: string;
  href: string;
  lat: number;
  lng: number;
};

export type CountryPageData = {
  iso: string;
  slug: string;
  label: string;
  summaryText: string;
  summaryUpdatedAt: string;
  nationalCommunities: Community[];
  communities: Community[];
  teachers: CountryTeacher[];
  events: EventListItem[];
  venues: CountryVenue[];
  mapMarkers: CountryMapMarker[];
  /** Nothing of ours in this country yet (Albania): the page then shows nearbyEvents instead of zeros. */
  isEmpty: boolean;
  /** Upcoming CI events across the border. Filled when isEmpty or quiet (QUIET_MAX_EVENTS). */
  nearbyEvents: EventListItem[];
};

// Measured from the middle of the country (COUNTRY_POINTS), so it suits small countries; a large
// empty country would need its own radius.
const EMPTY_COUNTRY_RADIUS_KM = 300;
// Laos: reaches northern Thailand (Chiang Mai, Pai).
const EMPTY_COUNTRY_RADIUS_KM_BY_ISO: Record<string, number> = { LA: 600, KH: 640 };
const MAX_NEARBY_EVENTS = 6;

// Quiet countries: few events of their own, so the nearest ones abroad help more than a short list.
const QUIET_MAX_EVENTS = 3;
const QUIET_COUNTRY_RADIUS_KM = 500;
const MAX_NEARBY_EVENTS_QUIET = 3;

async function getEventsNearCountry(iso: string, today: string, quiet: boolean): Promise<EventListItem[]> {
  const point = COUNTRY_POINTS[iso];
  if (!point) return [];
  const [lat, lng] = point;
  const radiusKm = quiet ? QUIET_COUNTRY_RADIUS_KM : (EMPTY_COUNTRY_RADIUS_KM_BY_ISO[iso] ?? EMPTY_COUNTRY_RADIUS_KM);
  const dLat = radiusKm / 111;
  const dLng = dLat / Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const { data, error } = await createStaticClient()
    .from("events")
    .select(NEARBY_COLUMNS)
    .eq("status", "published")
    .neq("format", "online")
    .not("cancelled", "is", true)
    .contains("discipline", ["contact_improvisation"])
    .neq("country", iso)
    .gte("start_date", today)
    .or(upcomingClassSeriesFilter(today))
    .gte("lat", lat - dLat)
    .lte("lat", lat + dLat)
    .gte("lng", lng - dLng)
    .lte("lng", lng + dLng)
    .order("start_date");
  // Throw like the detail pages: the previous version of the page stays up.
  if (error) throw new Error(error.message);
  const inReach = collapseRecurringSeries(((data ?? []) as unknown as SupabaseEventRow[]).map(mapEventRow)).flatMap((event) => {
    if (typeof event.lat !== "number" || typeof event.lng !== "number") return [];
    const km = distanceKm(lat, lng, event.lat, event.lng);
    return km <= radiusKm ? [{ event, km }] : [];
  });
  if (!quiet) return inReach.slice(0, MAX_NEARBY_EVENTS).map((e) => e.event);
  // The nearest ones, then back in date order (both sorts are stable).
  const nearest = new Set([...inReach].sort((a, b) => a.km - b.km).slice(0, MAX_NEARBY_EVENTS_QUIET));
  return inReach.filter((e) => nearest.has(e)).map((e) => e.event);
}

// Every country page requires a row here — this is the "minimum entity threshold before
// publishing" gate from the I-132 spec, enforced in practice: no reviewed summary, no static
// page. Reused for both generateStaticParams (which countries get pages) and slug resolution
// (which iso a given /[slug] request maps to).
// Exported for app/page.tsx's homepage "About" line — needs {label, slug} pairs for every live
// country page, not just the slugs generateStaticParams needs.
export async function getAllCountrySummaries(): Promise<CountrySummary[]> {
  if (!hasSupabaseEnv()) return [];
  const supabase = createStaticClient();
  const { data, error } = await supabase.from("country_summaries").select("iso, summary_text, updated_at");
  if (error || !data) return [];
  return data.map((row) => ({
    iso: row.iso,
    slug: slugify(getCountryLabel(row.iso)),
    label: getCountryLabel(row.iso),
    summaryText: row.summary_text,
    updatedAt: row.updated_at,
  }));
}

export async function getAllCountrySlugs(): Promise<string[]> {
  const summaries = await getAllCountrySummaries();
  return summaries.map((s) => s.slug);
}

// I-132 Step 2 (breadcrumbs): entity detail pages (events/venues/teachers/communities) use this
// to decide whether their breadcrumb trail gets a "Sweden" segment at all. Deliberately returns
// null rather than a country-less fallback — no country page for that iso means no breadcrumb
// segment, not a broken/empty one (see Breadcrumbs component).
// I-175: which countries have a page, cached and tagged country_summaries (the revalidate webhook
// invalidates it on a country_summaries write). Every detail page renders a country link, and this
// used to load every summary with its full prose on each render: ~3,100 requests a day while the
// detail pages were uncached (2026-11-04 logs). Codes and sizes only, so it stays tiny.
// I-175 step 5: the root layout's country band reads it too, so every page carries the
// country_summaries tag; the webhook invalidates it only when a country page is added or removed.
// 7-day fallback like the detail pages: a page takes the lowest revalidate of anything it reads,
// and 24h here would hold every detail page at 24h. Errors throw (also from the two helpers
// below), so a failed lookup never stores a page without its country link or band for a week;
// the previous version of the page stays up instead.
const loadCountryPages = unstable_cache(
  async (): Promise<{ iso: string; size: string }[]> => {
    const supabase = createStaticClient();
    const { data, error } = await supabase.from("country_summaries").select("iso, size");
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({ iso: row.iso as string, size: row.size as string }));
  },
  ["country-pages-v2"],
  { tags: [CACHE_TAGS.countrySummaries], revalidate: DETAIL_REVALIDATE_SECONDS },
);

function countryPageLink(iso: string): { slug: string; label: string } {
  // Same slug and label derivation as getAllCountrySummaries().
  const label = getCountryLabel(iso);
  return { slug: slugify(label), label };
}

export async function getCountryPageLink(iso: string | null): Promise<{ slug: string; label: string } | null> {
  if (!iso || !hasSupabaseEnv()) return null;
  const pages = await loadCountryPages();
  return pages.some((p) => p.iso === iso) ? countryPageLink(iso) : null;
}

// ISO code -> slug for every country page, whatever its size: the country headings on /venues (I-205).
export async function getCountryPageSlugs(): Promise<Record<string, string>> {
  if (!hasSupabaseEnv()) return {};
  const pages = await loadCountryPages();
  return Object.fromEntries(pages.map((p) => [p.iso, countryPageLink(p.iso).slug]));
}

// Every full country page as {iso, slug, label}, sorted by label: the root layout's country band.
// Short and starter pages are left out so the band does not grow with every new country (I-132).
export async function getFullCountryPageLinks(): Promise<{ iso: string; slug: string; label: string }[]> {
  if (!hasSupabaseEnv()) return [];
  const pages = await loadCountryPages();
  return pages
    .filter((p) => p.size === "full")
    .map(({ iso }) => ({ iso, ...countryPageLink(iso) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

async function resolveCountryBySlug(slug: string): Promise<CountrySummary | null> {
  const summaries = await getAllCountrySummaries();
  return summaries.find((s) => s.slug === slug) ?? null;
}

export async function getCountryPageData(slug: string): Promise<CountryPageData | null> {
  if (!hasSupabaseEnv()) return null;

  const summary = await resolveCountryBySlug(slug);
  if (!summary) return null;

  const supabase = createStaticClient();
  const today = new Date().toISOString().split("T")[0];

  // event_series and series_id let weekly jams collapse to one card each (I-171).
  const EVENT_COLS =
    "id, short_id, title, description, type, start_date, end_date, start_time, end_time, city, country, format, image_url, lat, lng, discipline, cancelled, availability, segments, series_id, event_series(series_type)";

  const [allCommunities, { data: teacherRows }, { data: eventRows }, { data: venueRows }] =
    await Promise.all([
      // Same fully-normalized Community shape (and CommunityCard UI) as /communities, queried for
      // this country only (I-175: see getCommunitiesInCountry for why not the cached snapshot).
      getCommunitiesInCountry(summary.iso),
      supabase
        .from("profiles")
        .select("id, name, slug, city, bio, image_url, image_status, website, instagram, facebook")
        .eq("country", summary.iso)
        .eq("visibility", "public")
        .eq("is_teacher", true)
        .order("name"),
      supabase
        .from("events")
        .select(EVENT_COLS)
        .eq("country", summary.iso)
        .eq("status", "published")
        .gte("end_date", today)
        .or(upcomingClassSeriesFilter(today))
        .order("start_date", { ascending: true }),
      supabase
        .from("venues")
        .select("id, name, slug, city, description, image_url, lat, lng")
        .eq("country", summary.iso)
        .eq("visibility", "public")
        // Matches lib/venues.ts's getVenues() curation gate — without it this query pulled in
        // venues that are public but deliberately excluded from the curated /venues list
        // (show_in_list=false), which is how un-enriched, image-less venues were leaking onto
        // the country page.
        .eq("show_in_list", true)
        .order("name"),
    ]);

  // National community spotlight, shown separately above the general list — see I-132 spec's
  // "Canada/Switzerland/Dutch communities have their own site" case. Curated via
  // NATIONAL_COMMUNITY_SLUGS above, not inferred. Not always populated (e.g. Sweden has no
  // override entry), in which case this section is simply omitted by the page.
  const nationalSlugs = NATIONAL_COMMUNITY_SLUGS[summary.iso] ?? [];
  const nationalCommunities = allCommunities.filter((c) => nationalSlugs.includes(c.slug));
  const communities = allCommunities.filter((c) => !nationalSlugs.includes(c.slug));

  const teachers = (teacherRows ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    city: t.city,
    bio: t.bio,
    // Gate on image_status, not just presence: a photo stays pending until reviewed, and the
    // privacy policy (section 7) states plainly that it is not publicly visible until then.
    // No live impact today (1 approved photo across the whole directory) but this breaks that
    // promise the moment claims start bringing photos in.
    imageUrl: t.image_status === "approved" ? t.image_url : null,
    // Table row's "links" column — website preferred, social as fallback. Sparse today (only a
    // few of Sweden's 13 teachers have one on file) but graceful when absent, same as
    // getPrimaryJoinUrl() for communities.
    linkUrl: safeExternalUrl(t.website ?? t.instagram ?? t.facebook),
  }));

  const events = collapseRecurringSeries(((eventRows ?? []) as unknown as SupabaseEventRow[]).map(mapEventRow));

  const venues = (venueRows ?? []).map((v) => ({
    id: v.id,
    name: v.name,
    slug: v.slug,
    city: v.city,
    description: v.description,
    imageUrl: v.image_url,
    lat: v.lat,
    lng: v.lng,
  }));

  const mapMarkers: CountryMapMarker[] = [
    ...events
      .filter((e): e is typeof e & { lat: number; lng: number } => typeof e.lat === "number" && typeof e.lng === "number")
      .map((e) => ({ id: e.id, type: "event" as const, title: e.title, href: `/events/${e.slug}`, lat: e.lat, lng: e.lng })),
    ...venues
      .filter((v): v is typeof v & { lat: number; lng: number } => typeof v.lat === "number" && typeof v.lng === "number")
      .map((v) => ({ id: v.id, type: "venue" as const, title: v.name, href: `/venues/${v.slug}`, lat: v.lat, lng: v.lng })),
    ...allCommunities
      .filter((c): c is typeof c & { latitude: number; longitude: number } => typeof c.latitude === "number" && typeof c.longitude === "number")
      .map((c) => ({ id: c.id, type: "community" as const, title: c.name, href: `/communities/${c.slug}`, lat: c.latitude, lng: c.longitude })),
  ];

  const isEmpty = allCommunities.length + teachers.length + events.length + venues.length === 0;

  return {
    isEmpty,
    nearbyEvents:
      isEmpty || events.length <= QUIET_MAX_EVENTS ? await getEventsNearCountry(summary.iso, today, !isEmpty) : [],
    iso: summary.iso,
    slug: summary.slug,
    label: summary.label,
    summaryText: summary.summaryText,
    summaryUpdatedAt: summary.updatedAt,
    nationalCommunities,
    communities,
    teachers,
    events,
    venues,
    mapMarkers,
  };
}
