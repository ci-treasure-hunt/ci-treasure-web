import { createAdminClient, hasAdminCredentials } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { unstable_cache } from "next/cache";
import { CACHE_TAGS, SNAPSHOT_REVALIDATE_SECONDS } from "@/lib/cache-tags";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient as createStaticClient } from "@/lib/supabase/static";
import { mapEventRow, SupabaseEventRow, LinkItem, getLinkLabel, linkSortKey } from "./events";
import { upcomingClassSeriesFilter } from "./event-display";
import { getContinent, getContinentCountries } from "./entity-continents";
import { buildRing, RING_MIN_POOL, type RingEntity, type RingTier } from "./entity-ring";
import { safeExternalUrl } from "./url-safety";
import type { InvitePlatform } from "./communities";

// Which chat-group invite platforms are published for a venue, same contract as the community
// helper getPublishedInvitePlatforms: venue_invites is service-role-only, and only published rows
// count, so the page never offers a reveal that would come back empty.
export async function getPublishedVenueInvitePlatforms(
  venueId: string,
): Promise<Partial<Record<InvitePlatform, boolean>>> {
  if (!hasAdminCredentials()) return {};
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("venue_invites")
    .select("platform")
    .eq("venue_id", venueId)
    .eq("published", true);
  // Throw rather than cache the venue page without its Join buttons for a day (I-175).
  if (error) throw new Error(error.message);
  const result: Partial<Record<InvitePlatform, boolean>> = {};
  for (const row of data ?? []) {
    const platform = row.platform as string;
    if (platform === "telegram" || platform === "whatsapp" || platform === "signal" || platform === "line") {
      result[platform] = true;
    }
  }
  return result;
}

// I-153: associated communities (community_venues) and people (venue_profiles, e.g. an owner or
// resident teacher). Separate call, same reasoning as lib/teachers.ts's getProfileAssociations.
export async function getVenueAssociations(venueId: string): Promise<{
  communities: { slug: string; name: string; type: string | null; city: string | null; description: string | null }[];
  people: { slug: string; name: string; role: string | null; city: string | null; bio: string | null; imageUrl: string | null; linkUrl: string | null }[];
}> {
  if (!hasSupabaseEnv()) return { communities: [], people: [] };

  const supabase = createStaticClient();
  const [{ data: communityRows, error: communityError }, { data: peopleRows, error: peopleError }] = await Promise.all([
    supabase
      .from("community_venues")
      .select("community:community_id ( slug, name, type, city, description, deleted_at )")
      .eq("venue_id", venueId),
    supabase
      .from("venue_profiles")
      .select("role, profile:profile_id ( slug, name, city, bio, image_url, website, instagram, facebook )")
      .eq("venue_id", venueId),
  ]);
  // Throw rather than render the cached page without its communities/people (I-175).
  if (communityError) throw new Error(communityError.message);
  if (peopleError) throw new Error(peopleError.message);

  type CommunityRowShape = { slug: string; name: string; type: string | null; city: string | null; description: string | null; deleted_at: string | null };
  type PeopleRowShape = { slug: string; name: string; city: string | null; bio: string | null; image_url: string | null; website: string | null; instagram: string | null; facebook: string | null };
  type CommunityRow = { community: CommunityRowShape | CommunityRowShape[] | null };
  type PeopleRow = { role: string | null; profile: PeopleRowShape | PeopleRowShape[] | null };

  const communities = ((communityRows ?? []) as CommunityRow[])
    .map((row) => (Array.isArray(row.community) ? row.community[0] : row.community))
    .filter((c): c is CommunityRowShape => Boolean(c) && !c!.deleted_at)
    .map(({ slug, name, type, city, description }) => ({ slug, name, type, city, description }));

  const people = ((peopleRows ?? []) as PeopleRow[])
    .map((row) => ({ role: row.role, profile: Array.isArray(row.profile) ? row.profile[0] : row.profile }))
    .filter((row): row is { role: string | null; profile: PeopleRowShape } => Boolean(row.profile))
    .map(({ role, profile }) => ({
      slug: profile.slug,
      name: profile.name,
      role,
      city: profile.city,
      bio: profile.bio,
      imageUrl: profile.image_url,
      linkUrl: safeExternalUrl(profile.website ?? profile.instagram ?? profile.facebook),
    }));

  return { communities, people };
}

function normalizeAddress(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    if (raw.trimStart().startsWith("{")) {
      try { return normalizeAddress(JSON.parse(raw)); } catch { /* fall through */ }
    }
    return raw;
  }
  if (typeof raw === "object" && raw !== null) {
    const obj = raw as Record<string, unknown>;
    const text = obj.full ?? obj.text ?? obj.venue_name ?? null;
    return typeof text === "string" ? text : null;
  }
  return null;
}

export type Venue = {
  id: string;
  name: string;
  slug: string;
  city: string;
  country: string;
  region: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  description: string | null;
  website: string | null;
  imageUrl: string | null;
  imageCredit: string | null;
  // I-165 F3: existence flag only; the address lives in entity_emails.
  has_email: boolean;
  // Existence flag only; the numbers live in entity_phone_contacts behind the same gate.
  has_phone_contacts: boolean;
  newsletter: string | null;
  instagram: string | null;
  facebook: string | null;
  youtube: string | null;
  links: { items: LinkItem[] } | null;
};

function hasSupabaseEnv() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

// I-172: the public detail-page fetchers below use createStaticClient() (cookie-free), not
// createClient(). This is load-bearing for caching, not a style choice: createClient() calls
// cookies(), a Next.js Dynamic API that excludes a route from the ISR cache and adds per-request
// overhead these public pages never need. NOTE: removing it is necessary but NOT sufficient —
// these routes still render dynamically because supabase-js's internal fetch is uncached; see
// I-172 'Caching, unresolved'. Safe because each of
// these either filters visibility/status explicitly in the query or reads a table whose RLS grants
// anon the same rows an authenticated session gets (verified 2026-09-10 against pg_policies).
// Functions serving the dashboard/admin, or anything that must see the caller's own private rows,
// must keep createClient().
export async function getVenueBySlug(slug: string): Promise<Venue | null> {
  if (!hasSupabaseEnv()) return null;

  const supabase = createStaticClient();
  // Explicit column list, not "*": venues.admin_notes is internal-only and no longer granted to
  // anon/authenticated (migration 20260905120000), so a wildcard would rely on PostgREST's
  // privilege-aware expansion. Naming the columns keeps this query valid under any PostgREST
  // behaviour.
  const { data, error } = await supabase
    .from("venues")
    .select("id, name, slug, city, country, region, address, lat, lng, description, website, image_url, image_credit, has_email, has_phone_contacts, newsletter, instagram, facebook, youtube, links")
    .eq("slug", slug)
    .eq("visibility", "public")
    .single();

  // I-175: the venue page is cached, so only "no such public venue" (PGRST116 from .single())
  // may become a 404; any other error throws and a failed rebuild keeps the old page.
  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(error.message);
  }
  if (!data) return null;

  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    city: data.city,
    country: data.country,
    region: data.region,
    address: normalizeAddress(data.address),
    lat: data.lat,
    lng: data.lng,
    description: data.description,
    website: data.website,
    imageUrl: data.image_url,
    imageCredit: data.image_credit ?? null,
    has_email: Boolean(data.has_email),
    has_phone_contacts: Boolean(data.has_phone_contacts),
    newsletter: data.newsletter,
    instagram: data.instagram,
    facebook: data.facebook,
    youtube: data.youtube,
    links: data.links,
  };
}

export async function getVenueEvents(venueId: string) {
  if (!hasSupabaseEnv()) return { upcoming: [], past: [] };

  const supabase = createStaticClient();
  const today = new Date().toISOString().split("T")[0];

  const EVENT_COLS = "id, short_id, title, description, type, start_date, end_date, start_time, end_time, timezone, city, country, cancelled, cancelled_text, availability, image_url, links, price, segments, venue_id, lat, lng, discipline, series_id, event_series(series_type)";

  const { data: upcoming, error: upcomingError } = await supabase
    .from("events")
    .select(EVENT_COLS)
    .eq("venue_id", venueId)
    .eq("status", "published")
    .gte("end_date", today)
    .or(upcomingClassSeriesFilter(today))
    .order("start_date", { ascending: true });

  // Past events transition to status='archived' once their end_date passes (confirmed:
  // zero 'published' rows have a past end_date). events_select_public RLS covers both
  // 'published' and 'archived' (I-112), so the normal session client sees these directly.
  const { data: past, error: pastError } = await supabase
    .from("events")
    .select(EVENT_COLS)
    .eq("venue_id", venueId)
    .eq("status", "archived")
    .eq("hide", false)
    .lt("end_date", today)
    .order("start_date", { ascending: false });

  // Throw rather than cache the venue page without its events (I-175); MCP get_venue then reports
  // an error instead of an empty list.
  if (upcomingError) throw new Error(upcomingError.message);
  if (pastError) throw new Error(pastError.message);

  return {
    upcoming: ((upcoming ?? []) as unknown as SupabaseEventRow[]).map(mapEventRow),
    past: ((past ?? []) as unknown as SupabaseEventRow[]).map(mapEventRow),
  };
}

export type VenueLinkItem = { type: string; url: string; label: string };

export type VenueListItem = {
  id: string;
  name: string;
  slug: string;
  city: string;
  country: string; // display label, e.g. "Germany"
  countryIso: string;
  description: string | null;
  website: string | null;
  imageUrl: string | null;
  lat: number | null;
  lng: number | null;
  // Community-channel-style links (telegram, whatsapp, signal, facebook group, etc.) —
  // "website" is excluded here since it's already broken out above.
  channelLinks: VenueLinkItem[];
};

export type VenuesResponse = {
  venues: VenueListItem[];
  countries: Array<{ value: string; label: string }>;
  venueCount: number;
  countryCount: number;
  error: string | null;
};

const venueCountryNames = new Intl.DisplayNames(["en"], { type: "region" });

function venueCountryLabel(iso: string): string {
  try {
    return venueCountryNames.of(iso) ?? iso;
  } catch {
    return iso;
  }
}

// I-165: was a local `ensureHttps` that prefixed anything without a leading "http". That
// neutralised dangerous schemes only as a side effect of formatting; safeExternalUrl checks them
// deliberately, and returns null for anything it can't make safe.

type VenueListRow = {
  id: string;
  name: string;
  slug: string;
  city: string;
  country: string;
  description: string | null;
  website: string | null;
  image_url: string | null;
  lat: number | null;
  lng: number | null;
  instagram: string | null;
  facebook: string | null;
  youtube: string | null;
  links: { items: LinkItem[] } | null;
};

function toVenueListItem(row: VenueListRow): VenueListItem {
  const rawItems = (row.links?.items ?? []).filter((item) => item.type !== "website");
  // instagram/facebook/youtube live in their own columns, not the links jsonb — fold them
  // into the same channel-link list so the card only needs one loop.
  if (row.instagram) rawItems.push({ type: "instagram", url: row.instagram });
  if (row.facebook) rawItems.push({ type: "facebook", url: row.facebook });
  if (row.youtube) rawItems.push({ type: "youtube", url: row.youtube });

  const channelLinks = rawItems
    .map((item) => ({
      type: item.type,
      url: safeExternalUrl(item.url),
      label: getLinkLabel(item.type, item.label),
    }))
    .filter((item): item is { type: string; url: string; label: string } => item.url !== null)
    .sort((a, b) => linkSortKey(a.type) - linkSortKey(b.type));

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    city: row.city,
    country: venueCountryLabel(row.country),
    countryIso: row.country,
    description: row.description,
    website: safeExternalUrl(row.website),
    imageUrl: row.image_url,
    lat: row.lat,
    lng: row.lng,
    channelLinks,
  };
}

// Lightweight query for contexts that just need the count + distinct countries (e.g. the
// homepage About section, which unions this with events'/communities' countries for an
// accurate sitewide "across N countries" figure) - avoids pulling all columns of every row
// just for that like getVenues() above.
export async function getVenueCountries(): Promise<{ count: number; countries: string[] }> {
  try {
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("venues")
      .select("country")
      .eq("visibility", "public")
      .eq("show_in_list", true);
    if (error) throw new Error(error.message);
    return {
      count: data.length,
      countries: Array.from(new Set(data.map((row) => row.country))),
    };
  } catch {
    return { count: 0, countries: [] };
  }
}

// I-175: cached snapshot tagged `venues` (lib/cache-tags.ts), shared by /venues, the country
// pages and the MCP search_venues tool. Throws on a query error so a failure is not cached.
const loadVenueList = unstable_cache(
  async (): Promise<VenueListItem[]> => {
    // Static (cookie-free) client — see getUpcomingEvents() in lib/events.ts
    // for why: this public listing has no auth-dependent RLS branch, and the
    // cookie-aware client would force dynamic rendering on every request.
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("venues")
      .select("id,name,slug,city,country,description,website,image_url,lat,lng,instagram,facebook,youtube,links")
      .eq("visibility", "public")
      .eq("show_in_list", true)
      .order("country")
      .order("name");
    if (error) throw new Error(error.message);
    return (data as unknown as VenueListRow[]).map(toVenueListItem);
  },
  ["venue-list-v2"],
  { tags: [CACHE_TAGS.venues], revalidate: SNAPSHOT_REVALIDATE_SECONDS },
);

// Venue id -> "3 upcoming events", for the cards on /venues. A recurring series counts as one event;
// a venue whose only entry is such a series shows its dates instead ("24 upcoming dates").
// Deliberately not tagged `events`: /venues would inherit the tag and re-render after each of the
// ~50 event writes a day (I-175). A count can therefore lag behind a new event by about a day.
const loadUpcomingLabelsByVenue = unstable_cache(
  async (today: string): Promise<Record<string, string>> => {
    const supabase = createStaticClient();
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("events")
        .select("id, venue_id, series_id, event_series(series_type)")
        .eq("status", "published")
        .not("venue_id", "is", null)
        .not("cancelled", "is", true)
        .gte("end_date", today)
        .or(upcomingClassSeriesFilter(today))
        .order("id")
        .range(from, to),
    );
    if (error) throw new Error(error.message);

    type Row = { id: string; venue_id: string; series_id: string | null; event_series: { series_type: string } | null };
    const byVenue = new Map<string, { dates: number; entries: Set<string> }>();
    for (const row of data as unknown as Row[]) {
      const venue = byVenue.get(row.venue_id) ?? { dates: 0, entries: new Set<string>() };
      venue.dates += 1;
      venue.entries.add(row.event_series?.series_type === "recurring" && row.series_id ? row.series_id : row.id);
      byVenue.set(row.venue_id, venue);
    }
    return Object.fromEntries(
      Array.from(byVenue, ([id, { dates, entries }]) => [
        id,
        entries.size > 1 ? `${entries.size} upcoming events` : dates > 1 ? `${dates} upcoming dates` : "1 upcoming event",
      ]),
    );
  },
  ["venue-upcoming-labels-v1"],
  { revalidate: SNAPSHOT_REVALIDATE_SECONDS },
);

// The label is an extra: if it cannot load, the venue list still renders without it.
export async function getUpcomingLabelsByVenue(today: string): Promise<Record<string, string>> {
  try {
    return await loadUpcomingLabelsByVenue(today);
  } catch (error) {
    console.error("Upcoming events per venue failed to load", error);
    return {};
  }
}

export async function getVenues(): Promise<VenuesResponse> {
  try {
    const venues = await loadVenueList();

    const isoToLabel = new Map<string, string>();
    for (const v of venues) isoToLabel.set(v.countryIso, v.country);
    const countries = Array.from(isoToLabel.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));

    return {
      venues,
      countries,
      venueCount: venues.length,
      countryCount: countries.length,
      error: null,
    };
  } catch (error) {
    return {
      venues: [],
      countries: [],
      venueCount: 0,
      countryCount: 0,
      error:
        error instanceof Error ? error.message : "Failed to load venues. Please try again later.",
    };
  }
}

// I-150 ring: like VenueCard's prop shape minus description (ring neighbors aren't a curated
// relationship, no blurb to show) — city + image so the tiles visually match every other place
// VenueCard already appears (Community "Venues" section, country pages).
export type VenueRingItem = RingEntity & { city: string | null; imageUrl: string | null };

// Same scope as getVenues (public + show_in_list), optionally narrowed to one or more country
// ISO codes. Reused across the country/continent/global tiers.
async function fetchVenueRingPool(countryIsos: string[] | null): Promise<VenueRingItem[]> {
  if (!hasSupabaseEnv()) return [];
  const supabase = await createClient();
  let query = supabase
    .from("venues")
    .select("slug, name, city, image_url")
    .eq("visibility", "public")
    .eq("show_in_list", true);
  if (countryIsos) query = query.in("country", countryIsos);

  const { data, error } = await query;
  if (error || !data) return [];
  return data.map((row) => ({ slug: row.slug, name: row.name, city: row.city, imageUrl: row.image_url }));
}

// I-150: "also browse" ring neighbors for a venue's own detail page. Same country -> continent
// -> global widening as getTeacherRingNeighbors (lib/teachers.ts).
// The public venues of a community's city, for the community page.
export async function getCityVenues(city: string | null, countryIso: string | null): Promise<VenueRingItem[]> {
  if (!hasSupabaseEnv() || !city || !countryIso) return [];
  const { data, error } = await createStaticClient()
    .from("venues")
    .select("slug, name, city, image_url")
    .eq("city", city)
    .eq("country", countryIso)
    .eq("visibility", "public")
    .order("name");
  // Throw rather than cache the page without its venues (I-175).
  if (error) throw new Error(error.message);
  return data.map(({ image_url, ...venue }) => ({ ...venue, imageUrl: image_url }));
}

export async function getVenueRingNeighbors(
  slug: string,
  country: string | null,
): Promise<{ tier: RingTier; items: VenueRingItem[] }> {
  let pool: VenueRingItem[] = country ? await fetchVenueRingPool([country]) : [];
  let tier: RingTier = "country";

  if (pool.length < RING_MIN_POOL) {
    const continent = getContinent(country);
    if (continent) {
      const continentPool = await fetchVenueRingPool(getContinentCountries(continent));
      if (continentPool.length > pool.length) {
        pool = continentPool;
        tier = "continent";
      }
    }
  }

  if (pool.length < RING_MIN_POOL) {
    pool = await fetchVenueRingPool(null);
    tier = "global";
  }

  return { tier, items: buildRing(pool, slug) };
}

export async function getAllVenueSlugs(): Promise<string[]> {
  if (!hasSupabaseEnv()) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("venues")
    .select("slug")
    .eq("visibility", "public");
  if (error || !data) return [];
  return data.map((v) => v.slug);
}

// I-117 follow-up: called only when getVenueBySlug misses on the exact slug — looks up whether
// it's a superseded one (tracked via the venues_track_slug_history trigger) and returns the
// current slug to redirect to. Mirrors the teacher/event slug-redirect pattern.
export async function resolveVenueSlugRedirect(slug: string): Promise<string | null> {
  if (!hasSupabaseEnv()) return null;

  const supabase = createStaticClient();
  const { data, error } = await supabase
    .from("venues")
    .select("slug")
    .contains("previous_slugs", [slug])
    .eq("visibility", "public")
    .maybeSingle();
  // An error must not become a cached 404 for an old, possibly externally linked URL (I-175).
  if (error) throw new Error(error.message);

  return data?.slug ?? null;
}
