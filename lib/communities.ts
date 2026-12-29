import { createAdminClient, hasAdminCredentials } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { unstable_cache } from "next/cache";
import { CACHE_TAGS, SNAPSHOT_REVALIDATE_SECONDS } from "@/lib/cache-tags";
import { createClient as createStaticClient } from "@/lib/supabase/static";
import { countryName } from "./countries";
import { mapEventRow, type SupabaseEventRow } from "./events";
import { getContinent, getContinentCountries } from "./entity-continents";
import {
  collapseRecurringSeries,
  getCountryLabel,
  isOnlineEvent,
  isUpcomingListing,
  upcomingClassSeriesFilter,
  type EventListItem,
} from "./event-display";
import { buildRing, RING_MIN_POOL, type RingEntity, type RingTier } from "./entity-ring";
import { ownCountryFirst } from "./practice-family";
import { safeExternalUrl } from "./url-safety";

export type InvitePlatform = "telegram" | "whatsapp" | "signal" | "line";

// Which invite platforms are ALLOW-LISTED (published) for a community. community_invites
// is service-role-only, so this uses the admin client. Only published rows are returned,
// so the pre-captcha UI never advertises a link that won't be revealed. Expired links
// (broken_since set) are left out too: the page asks for the new link instead.
export async function getPublishedInvitePlatforms(
  communityId: string,
): Promise<Partial<Record<InvitePlatform, boolean>>> {
  if (!hasAdminCredentials()) return {};
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("community_invites")
    .select("platform")
    .eq("community_id", communityId)
    .eq("published", true)
    .is("broken_since", null);
  // Throw rather than cache the community page without its Join buttons for a day (I-175).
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

// I-029: chat platforms whose stored invite link has expired, published or not. Only the platform
// name leaves the server, never the dead URL.
export async function getExpiredInvitePlatforms(communityId: string): Promise<InvitePlatform[]> {
  if (!hasAdminCredentials()) return [];
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("community_invites")
    .select("platform")
    .eq("community_id", communityId)
    .not("broken_since", "is", null);
  // Throw rather than cache the page without its "link expired" notes for a day (I-175).
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((row) => row.platform as string)
    .filter((p): p is InvitePlatform => p === "telegram" || p === "whatsapp" || p === "signal" || p === "line");
}

// I-111: the public Add form, replacing the Airtable form. Corrections go through "Suggest an
// edit" on each community's page (components/suggest-edit-button.tsx).
export const COMMUNITY_SUBMIT_URL = "/communities/new";

type CommunityRow = {
  id: string;
  name: string;
  slug: string;
  type: string | null;
  city: string | null;
  country: string | null; // ISO 3166-1 alpha-2
  continent: string | null;
  address_for_map: string | null;
  lat: number | null;
  lng: number | null;
  description: string | null;
  website: string | null;
  instagram: string | null;
  facebook_group: string | null;
  facebook_page: string | null;
  telegram_group: string | null;
  telegram_channel: string | null;
  whatsapp_channel: string | null;
  youtube: string | null;
  calendar: string | null;
  newsletter: string | null;
  other_resource: string | null;
  has_invites: boolean;
  has_telegram_invite: boolean;
  has_whatsapp_invite: boolean;
  has_signal_invite: boolean;
  has_line_invite: boolean;
  discipline: string[] | null;
};

export type Community = {
  id: string;
  name: string;
  slug: string;
  type: string | null;
  city: string;
  country: string; // display label, e.g. "Germany"
  countryIso: string | null; // ISO 3166-1 alpha-2, e.g. "DE" — null for "Worldwide / several"
  description: string | null;
  websiteUrl: string | null;
  facebookGroupUrl: string | null;
  facebookPageUrl: string | null;
  instagramUrl: string | null;
  telegramGroupUrl: string | null;
  telegramChannelUrl: string | null;
  whatsappChannelUrl: string | null;
  youtubeUrl: string | null;
  calendarUrl: string | null;
  newsletterUrl: string | null;
  otherResourceUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  hasInvites: boolean;
  hasTelegramInvite: boolean;
  hasWhatsappInvite: boolean;
  hasSignalInvite: boolean;
  hasLineInvite: boolean;
  /** I-197: practice tags, same vocabulary as events/profiles. Always non-empty (DB default CI). */
  discipline: string[];
};

export type CommunitiesResponse = {
  communities: Community[];
  countries: Array<{ value: string; label: string }>;
  communityCount: number;
  countryCount: number;
  error: string | null;
};

export type CommunityDetail = {
  id: string;
  name: string;
  slug: string;
  type: string | null;
  city: string | null;
  country: string | null;
  region: string | null;
  continent: string | null;
  lat: number | null;
  lng: number | null;
  description: string | null;
  focus: string[] | null;
  /** I-197 */
  discipline: string[] | null;
  activity_level: string | null;
  languages: string[] | null;
  website: string | null;
  instagram: string | null;
  facebook_group: string | null;
  facebook_page: string | null;
  telegram_group: string | null;
  telegram_channel: string | null;
  whatsapp_channel: string | null;
  youtube: string | null;
  calendar: string | null;
  newsletter: string | null;
  other_resource: string | null;
  other_resource_label: string | null;
  // I-165 F3: existence flag only; the address lives in entity_emails behind the Turnstile gate.
  has_email: boolean;
  // Existence flag only; the numbers live in entity_phone_contacts behind the same gate.
  has_phone_contacts: boolean;
  has_invites: boolean;
  has_telegram_invite: boolean;
  has_whatsapp_invite: boolean;
  has_signal_invite: boolean;
  has_line_invite: boolean;
  // I-111 3a: the approved photo (large JPEG; medium/small derived via lib/image-url.ts).
  image_url: string | null;
  image_credit: string | null;
  associatedVenues: { slug: string; name: string; city: string | null; description: string | null; imageUrl: string | null }[];
  associatedPeople: { id: string; name: string; slug: string; city: string | null; bio: string | null; imageUrl: string | null; linkUrl: string | null }[];
};

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

// Country-wide communities ("Contact Improvisation Ecuador") store the country name in `city`,
// since the column is required and there is no single city to name. Shown as-is that reads
// "Ecuador, Ecuador", so the public pages drop a city that just repeats the country. Compared
// against both name sources, since they can differ (Intl says "Türkiye", the stored city and
// lib/countries.ts say "Turkey"). Their map pin sits at the capital (decided 2026-10-13).
// A few rows say "Whole country" or "UK" instead, so those count too. City-states (Singapore,
// Luxembourg) also match and just show once, which is what we want there anyway.
const foldName = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const COUNTRY_WIDE_CITY = new Set(["whole country", "nationwide", "uk", "usa"]);

export function displayCommunityCity(city: string | null, countryIso: string | null): string | null {
  if (!city) return null;
  if (!countryIso) return city;
  const folded = foldName(city);
  if (COUNTRY_WIDE_CITY.has(folded)) return null;
  return [getCountryLabel(countryIso), countryName(countryIso)].some((n) => foldName(n) === folded) ? null : city;
}

function countryLabel(row: CommunityRow): string {
  if (row.country) {
    try {
      return countryNames.of(row.country) ?? row.country;
    } catch {
      return row.country;
    }
  }
  // No ISO code (e.g. "Worldwide / several") — fall back to the address tail
  const tail = row.address_for_map?.split(",").map((p) => p.trim()).filter(Boolean).at(-1);
  return tail ?? "Worldwide / International";
}

function toCommunity(row: CommunityRow): Community {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    type: row.type,
    city: displayCommunityCity(row.city, row.country) ?? "",
    country: countryLabel(row),
    countryIso: row.country,
    description: row.description,
    websiteUrl: safeExternalUrl(row.website),
    facebookGroupUrl: safeExternalUrl(row.facebook_group),
    facebookPageUrl: safeExternalUrl(row.facebook_page),
    instagramUrl: safeExternalUrl(row.instagram),
    telegramGroupUrl: safeExternalUrl(row.telegram_group),
    telegramChannelUrl: safeExternalUrl(row.telegram_channel),
    whatsappChannelUrl: safeExternalUrl(row.whatsapp_channel),
    youtubeUrl: safeExternalUrl(row.youtube),
    calendarUrl: safeExternalUrl(row.calendar),
    newsletterUrl: safeExternalUrl(row.newsletter),
    otherResourceUrl: safeExternalUrl(row.other_resource),
    latitude: row.lat,
    longitude: row.lng,
    hasInvites: row.has_invites,
    hasTelegramInvite: row.has_telegram_invite,
    hasWhatsappInvite: row.has_whatsapp_invite,
    hasSignalInvite: row.has_signal_invite,
    hasLineInvite: row.has_line_invite,
    discipline: row.discipline?.length ? row.discipline : ["contact_improvisation"],
  };
}

// "Other Resource" is a catch-all field; detect Messenger/LINE links so they get
// the right icon/label instead of a generic "Other Resource" everywhere they're used.
export function isMessengerUrl(url: string | null): boolean {
  if (!url) return false;
  return /^https?:\/\/(www\.)?(messenger\.com|m\.me)\//i.test(url);
}

export function isLineUrl(url: string | null): boolean {
  if (!url) return false;
  return /^https?:\/\/(www\.)?line\.me\//i.test(url);
}

export function isPrivateGroupInvite(url: string | null): boolean {
  if (!url) return false;
  return (
    /^https?:\/\/chat\.whatsapp\.com\//i.test(url) ||
    /^https?:\/\/t\.me\/(\+|joinchat\/)/i.test(url) ||
    /^https?:\/\/signal\.group\//i.test(url)
  );
}

export function hasPrivateGroupLink(community: Community): boolean {
  return community.hasInvites;
}

export function getPrimaryJoinUrl(community: Community): string | null {
  // Defense in depth: never surface an invite link even if one slips into a public column
  const telegramGroupUrl = !isPrivateGroupInvite(community.telegramGroupUrl)
    ? community.telegramGroupUrl
    : null;
  const telegramUrl = !isPrivateGroupInvite(community.telegramChannelUrl)
    ? community.telegramChannelUrl
    : null;
  const whatsappUrl = !isPrivateGroupInvite(community.whatsappChannelUrl)
    ? community.whatsappChannelUrl
    : null;
  const otherUrl = !isPrivateGroupInvite(community.otherResourceUrl)
    ? community.otherResourceUrl
    : null;
  return (
    community.websiteUrl ??
    community.calendarUrl ??
    community.facebookGroupUrl ??
    community.facebookPageUrl ??
    community.instagramUrl ??
    telegramGroupUrl ??
    telegramUrl ??
    whatsappUrl ??
    community.newsletterUrl ??
    otherUrl ??
    null
  );
}

function sortCommunities(communities: Community[]): Community[] {
  return [...communities].sort((a, b) => {
    const countryCompare = a.country.localeCompare(b.country);
    if (countryCompare !== 0) return countryCompare;
    return a.name.localeCompare(b.name);
  });
}

// Lightweight query for contexts that just need the count + distinct countries (e.g. the
// homepage About section, which unions this with events'/venues' countries for an accurate
// sitewide "across N countries" figure) - avoids pulling all columns of every row just for
// that like getCommunities() below.
export async function getCommunityCountries(): Promise<{ count: number; countries: string[] }> {
  try {
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("communities")
      .select("country")
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    return {
      count: data.length,
      countries: Array.from(new Set(data.map((row) => row.country).filter((c): c is string => !!c))),
    };
  } catch {
    return { count: 0, countries: [] };
  }
}

const COMMUNITY_LIST_COLUMNS =
  "id,name,slug,type,city,country,continent,address_for_map,lat,lng,description,website,instagram,facebook_group,facebook_page,telegram_group,telegram_channel,whatsapp_channel,youtube,calendar,newsletter,other_resource,has_invites,has_telegram_invite,has_whatsapp_invite,has_signal_invite,has_line_invite,discipline";

// I-175: cached snapshot tagged `communities` (lib/cache-tags.ts), shared by /communities, the
// country pages and the MCP search_communities tool. Throws on a query error so a failure is not
// cached.
const loadCommunityList = unstable_cache(
  async (): Promise<Community[]> => {
    // Static (cookie-free) client — see getUpcomingEvents() in lib/events.ts
    // for why: this public listing has no auth-dependent RLS branch, and the
    // cookie-aware client would force dynamic rendering on every request.
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("communities")
      .select(COMMUNITY_LIST_COLUMNS)
      .is("deleted_at", null)
      .order("name");
    if (error) throw new Error(error.message);
    return sortCommunities((data as unknown as CommunityRow[]).map(toCommunity));
  },
  ["community-list-v2"],
  { tags: [CACHE_TAGS.communities], revalidate: SNAPSHOT_REVALIDATE_SECONDS },
);

// I-175: the country pages' communities, queried for that one country rather than read from the
// snapshot above. A page refresh (revalidatePath) makes every cached read in its next render
// reload, and the webhook refreshes a country page on every event/profile/venue/community write
// there, so reading the snapshot would reload all communities (~310 KB) each time. Uncached: the
// country page is ISR itself, so this runs once per page refresh. Empty on error, as the country
// page got from getCommunities() before.
export async function getCommunitiesInCountry(countryIso: string): Promise<Community[]> {
  const supabase = createStaticClient();
  const { data, error } = await supabase
    .from("communities")
    .select(COMMUNITY_LIST_COLUMNS)
    .eq("country", countryIso)
    // I-197: country pages answer "where can I dance CI in X", so they list CI communities only;
    // groups of other practices show on /communities under their own practice filter.
    .contains("discipline", ["contact_improvisation"])
    .is("deleted_at", null)
    .order("name");
  if (error) {
    console.error("Error fetching communities for country page:", error);
    return [];
  }
  return sortCommunities((data as unknown as CommunityRow[]).map(toCommunity));
}

export async function getCommunities(): Promise<CommunitiesResponse> {
  try {
    const communities = await loadCommunityList();

    // ISO code as value (matches the events page convention), display label from Intl.DisplayNames.
    // Communities with no country ("Worldwide / several") are excluded here — they get their own
    // "Worldwide" optgroup client-side rather than a fake country entry.
    const isoToLabel = new Map<string, string>();
    for (const c of communities) {
      if (c.countryIso) isoToLabel.set(c.countryIso, c.country);
    }
    const ciCommunities = communities.filter((c) => c.discipline.includes("contact_improvisation"));
    const uniqueCountries = Array.from(isoToLabel.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));

    return {
      communities,
      countries: uniqueCountries,
      // I-197: the counts sit under the page's "Contact Improvisation Communities" heading.
      communityCount: ciCommunities.length,
      countryCount: new Set(ciCommunities.map((c) => c.countryIso).filter(Boolean)).size,
      error: null,
    };
  } catch (error) {
    return {
      communities: [],
      countries: [],
      communityCount: 0,
      countryCount: 0,
      error:
        error instanceof Error ? error.message : "Failed to load communities. Please try again later.",
    };
  }
}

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
export async function getCommunityBySlug(slug: string): Promise<CommunityDetail | null> {
  if (!hasSupabaseEnv()) return null;

  const supabase = createStaticClient();
  const { data, error } = await supabase
    .from("communities")
    // I-111: verified, audience_size, friendliness and contact_person are internal and lose their
    // anon SELECT grant in the Supabase-authoritative migration, so they must not be selected here.
    .select(`
      id, name, slug, type, city, country, region, continent,
      lat, lng, description, focus, discipline, activity_level, languages,
      website, instagram, facebook_group,
      facebook_page, telegram_group, telegram_channel, whatsapp_channel,
      youtube, calendar, newsletter, other_resource, other_resource_label,
      has_invites, has_telegram_invite, has_whatsapp_invite, has_signal_invite, has_line_invite,
      has_email, has_phone_contacts, image_url, image_credit,
      community_venues ( venue:venue_id ( slug, name, city, description, image_url, visibility ) ),
      community_profiles ( profile:profile_id ( slug, name, city, bio, image_url, website, instagram, facebook ) )
    `)
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  // I-175: the community page is cached, so only "no such community" (PGRST116 from .single())
  // may become a 404; any other error throws and a failed rebuild keeps the old page.
  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(error.message);
  }
  if (!data) return null;

  type AssociatedProfileRow = {
    slug: string;
    name: string;
    city: string | null;
    bio: string | null;
    image_url: string | null;
    website: string | null;
    instagram: string | null;
    facebook: string | null;
  };

  type AssociatedVenueRow = { slug: string; name: string; city: string | null; description: string | null; image_url: string | null; visibility: string };

  const { community_venues, community_profiles, ...rest } = data as typeof data & {
    community_venues: { venue: AssociatedVenueRow | AssociatedVenueRow[] | null }[];
    community_profiles: { profile: AssociatedProfileRow | AssociatedProfileRow[] | null }[];
  };

  return {
    ...rest,
    city: displayCommunityCity(rest.city, rest.country),
    website: safeExternalUrl(rest.website),
    instagram: safeExternalUrl(rest.instagram),
    facebook_group: safeExternalUrl(rest.facebook_group),
    facebook_page: safeExternalUrl(rest.facebook_page),
    telegram_group: safeExternalUrl(rest.telegram_group),
    telegram_channel: safeExternalUrl(rest.telegram_channel),
    whatsapp_channel: safeExternalUrl(rest.whatsapp_channel),
    youtube: safeExternalUrl(rest.youtube),
    calendar: safeExternalUrl(rest.calendar),
    newsletter: safeExternalUrl(rest.newsletter),
    other_resource: safeExternalUrl(rest.other_resource),
    associatedVenues: (community_venues ?? [])
      .map((row) => (Array.isArray(row.venue) ? row.venue[0] : row.venue))
      // Public only: anon can read hidden venues (event pages show their name), but they have no
      // page, so a card here linked to a 404 (I-150, la-tombuctu).
      .filter((v): v is AssociatedVenueRow => v?.visibility === "public")
      .map((v) => ({ slug: v.slug, name: v.name, city: v.city, description: v.description, imageUrl: v.image_url })),
    associatedPeople: (community_profiles ?? [])
      .map((row) => (Array.isArray(row.profile) ? row.profile[0] : row.profile))
      .filter((p): p is AssociatedProfileRow => Boolean(p))
      .map((p) => ({
        id: p.slug,
        name: p.name,
        slug: p.slug,
        city: p.city,
        bio: p.bio,
        imageUrl: p.image_url,
        // Same fallback order as I-132's country pages (lib/country-pages.ts) — website first,
        // then Instagram, then Facebook.
        linkUrl: safeExternalUrl(p.website ?? p.instagram ?? p.facebook),
      })),
  } as unknown as CommunityDetail;
}

// I-150 ring: like CompactCommunityRow's row shape minus the join-link icon (that's for actual
// invite links; ring neighbors are alphabetically-adjacent, not a known relationship) — just
// enough (city) for a scannable row. Communities have no photos yet, unlike venues/teachers.
export type CommunityRingItem = RingEntity & { city: string | null };

// Same scope as getCommunities (not deleted), optionally narrowed to one or more country ISO
// codes. Reused across the country/continent/global tiers.
async function fetchCommunityRingPool(countryIsos: string[] | null): Promise<CommunityRingItem[]> {
  if (!hasSupabaseEnv()) return [];
  const supabase = createStaticClient();
  let query = supabase
    .from("communities")
    .select("slug, name, city")
    // I-197: this ring runs on CI groups' pages only; other practices have their own list
    // (getPracticeCommunities), linked from the practice pages.
    .contains("discipline", ["contact_improvisation"])
    .is("deleted_at", null);
  if (countryIsos) query = query.in("country", countryIsos);

  const { data, error } = await query;
  if (error || !data) return [];
  return data;
}

// I-150: "also browse" ring neighbors for a community's own detail page. Same country ->
// continent -> global widening as getTeacherRingNeighbors (lib/teachers.ts) — deliberately not
// using the communities.continent column directly, to keep the tiering logic and its thresholds
// identical across all three entity types (see entity-ring.ts).
export async function getCommunityRingNeighbors(
  slug: string,
  country: string | null,
): Promise<{ tier: RingTier; items: CommunityRingItem[] }> {
  let pool: CommunityRingItem[] = country ? await fetchCommunityRingPool([country]) : [];
  let tier: RingTier = "country";

  if (pool.length < RING_MIN_POOL) {
    const continent = getContinent(country);
    if (continent) {
      const continentPool = await fetchCommunityRingPool(getContinentCountries(continent));
      if (continentPool.length > pool.length) {
        pool = continentPool;
        tier = "continent";
      }
    }
  }

  if (pool.length < RING_MIN_POOL) {
    pool = await fetchCommunityRingPool(null);
    tier = "global";
  }

  return { tier, items: buildRing(pool, slug) };
}

// I-197: groups of a practice, worldwide ones first, then by country and name, for the practice pages and for the "more groups"
// list on a non-CI community page. CI groups that also carry the tag are included.
export async function getPracticeCommunities(practices: readonly string[]): Promise<CommunityRingItem[]> {
  if (!hasSupabaseEnv()) return [];
  const supabase = createStaticClient();
  const { data, error } = await supabase
    .from("communities")
    .select("slug, name, city, country")
    .overlaps("discipline", [...practices])
    .is("deleted_at", null);
  // Throw rather than cache the page without its groups (I-175).
  if (error) throw new Error(error.message);

  return data
    .map((c) => {
      const city = displayCommunityCity(c.city, c.country);
      const country = c.country ? getCountryLabel(c.country) : null;
      return { slug: c.slug, name: c.name, city: [city, country].filter(Boolean).join(", ") || "Worldwide", country };
    })
    .sort((a, b) => (a.country ?? "").localeCompare(b.country ?? "") || a.name.localeCompare(b.name))
    .map(({ slug, name, city }) => ({ slug, name, city }));
}

export async function getAllCommunitySlugs(): Promise<string[]> {
  if (!hasSupabaseEnv()) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("communities")
    .select("slug")
    .is("deleted_at", null);

  if (error || !data) return [];
  return data.map((v) => v.slug);
}

// I-117 follow-up: called only when getCommunityBySlug misses on the exact slug — looks up
// whether it's a superseded one (tracked via the communities_track_slug_history trigger) and
// returns the current slug to redirect to. Mirrors the teacher/venue/event slug-redirect pattern.
export async function resolveCommunitySlugRedirect(slug: string): Promise<string | null> {
  if (!hasSupabaseEnv()) return null;

  const supabase = createStaticClient();
  const { data, error } = await supabase
    .from("communities")
    .select("slug")
    .contains("previous_slugs", [slug])
    .is("deleted_at", null)
    .maybeSingle();
  // An error must not become a cached 404 for an old, possibly externally linked URL (I-175).
  if (error) throw new Error(error.message);

  return data?.slug ?? null;
}

export const COMMUNITY_RELATED_EVENTS_LIMIT = 5;

// The CI communities of a venue's city, for the venue page. Exact city match, like the event page's
// nearby block; country-wide communities carry the country name as city, so they never match.
export async function getCityCommunities(city: string | null, countryIso: string | null): Promise<CommunityRingItem[]> {
  if (!hasSupabaseEnv() || !city || !countryIso) return [];
  const { data, error } = await createStaticClient()
    .from("communities")
    .select("slug, name, city")
    .eq("city", city)
    .eq("country", countryIso)
    .eq("status", "published")
    .is("deleted_at", null)
    .contains("discipline", ["contact_improvisation"])
    .order("name");
  // Throw rather than cache the page without its communities (I-175).
  if (error) throw new Error(error.message);
  return data;
}

// I-153: events this community organizes directly (event_organizers.community_id), shown ahead
// of the country-wide list below — those are just "nearby", these are the community's own.
export async function getCommunityOwnEvents(communityId: string) {
  if (!hasSupabaseEnv()) return [];

  const supabase = createStaticClient();
  const today = new Date().toISOString().split("T")[0];

  const EVENT_COLS = "id, short_id, title, description, type, start_date, end_date, start_time, end_time, timezone, city, country, format, self_paced, cancelled, cancelled_text, availability, image_url, links, price, segments, venue_id, lat, lng, status, series_id, event_series(series_type)";

  const { data, error } = await supabase
    .from("event_organizers")
    .select(`events (${EVENT_COLS})`)
    .eq("community_id", communityId);

  // Throw rather than cache the community page without its events (I-175); MCP get_community
  // then reports an error instead of an empty list.
  if (error) throw new Error(error.message);
  if (!data) return [];

  type Row = { events: (SupabaseEventRow & { status: string }) | (SupabaseEventRow & { status: string })[] | null };
  const events = (data as unknown as Row[])
    .map((row) => (Array.isArray(row.events) ? row.events[0] : row.events))
    .filter(
      (e): e is SupabaseEventRow & { status: string } =>
        Boolean(e) &&
        e!.status === "published" &&
        isUpcomingListing({ type: e!.type, startDate: e!.start_date, endDate: e!.end_date }, today),
    )
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  return collapseRecurringSeries(events.map(mapEventRow));
}

// Two lists for a CI community page: what is coming up in its own city, then the rest of its
// country. A city with nothing listed (or a country-wide community) only gets the country list.
export async function getCommunityEventsByPlace(
  city: string | null,
  countryIso: string | null,
  excludeIds: ReadonlySet<string>,
): Promise<{ city: EventListItem[]; cityTotal: number; country: EventListItem[] }> {
  if (!hasSupabaseEnv() || !countryIso) return { city: [], cityTotal: 0, country: [] };

  const supabase = createStaticClient();
  const today = new Date().toISOString().split("T")[0];

  const EVENT_COLS = "id, short_id, title, description, type, start_date, end_date, start_time, end_time, timezone, city, country, format, self_paced, cancelled, cancelled_text, availability, image_url, links, price, segments, venue_id, lat, lng, series_id, event_series(series_type)";

  const { data, error } = await supabase
    .from("events")
    .select(EVENT_COLS)
    .eq("country", countryIso)
    .eq("status", "published")
    .gte("end_date", today)
    .or(upcomingClassSeriesFilter(today))
    .order("start_date", { ascending: true })
    // Over-fetch, then collapse recurring series (I-171) and cut to the limit: a weekly jam's dates
    // would otherwise fill all five slots on their own, and a short fetch would undercount the
    // "and N more dates" line. 300 rows covers a country with a few half-year weekly series.
    .limit(300);

  // Throw rather than cache the page with an empty box (I-175).
  if (error) throw new Error(error.message);

  const events = collapseRecurringSeries((data as unknown as SupabaseEventRow[]).map(mapEventRow)).filter((e) => !excludeIds.has(e.id));
  const ownCity = displayCommunityCity(city, countryIso);
  const inCity = events.filter((e) => ownCity && e.city === ownCity && !isOnlineEvent(e));
  const cityIds = new Set(inCity.map((e) => e.id));
  return {
    city: inCity.slice(0, COMMUNITY_RELATED_EVENTS_LIMIT),
    cityTotal: inCity.length,
    country: events.filter((e) => !cityIds.has(e.id)).slice(0, COMMUNITY_RELATED_EVENTS_LIMIT),
  };
}

// I-197: what a non-CI community page shows instead of the list above: upcoming events of its own
// practice, its own country first. Online programs are left out, as on the practice pages.
export async function getCommunityEventsByPractice(practices: readonly string[], countryIso: string | null, excludeIds: ReadonlySet<string>) {
  if (!hasSupabaseEnv()) return [];

  const supabase = createStaticClient();
  const today = new Date().toISOString().split("T")[0];

  const EVENT_COLS = "id, short_id, title, description, type, start_date, end_date, start_time, end_time, timezone, city, country, format, self_paced, cancelled, cancelled_text, availability, image_url, links, price, segments, venue_id, lat, lng, series_id, event_series(series_type)";

  const { data, error } = await supabase
    .from("events")
    .select(EVENT_COLS)
    .overlaps("discipline", [...practices])
    .eq("status", "published")
    .neq("format", "online")
    .gte("end_date", today)
    .or(upcomingClassSeriesFilter(today))
    .order("start_date", { ascending: true })
    .limit(300);

  // Throw rather than cache the page with an empty box (I-175).
  if (error) throw new Error(error.message);

  const events = collapseRecurringSeries((data as unknown as SupabaseEventRow[]).map(mapEventRow)).filter((e) => !excludeIds.has(e.id));
  return ownCountryFirst(events, countryIso).slice(0, COMMUNITY_RELATED_EVENTS_LIMIT);
}

/** I-197: whether the "CI events in this country" link on a non-CI community page has a target. */
export async function hasUpcomingCiEvents(countryIso: string | null): Promise<boolean> {
  if (!hasSupabaseEnv() || !countryIso) return false;
  const supabase = createStaticClient();
  const { count, error } = await supabase
    .from("events")
    .select("id", { count: "exact", head: true })
    .eq("country", countryIso)
    .eq("status", "published")
    .contains("discipline", ["contact_improvisation"])
    .gte("end_date", new Date().toISOString().split("T")[0]);
  if (error) throw new Error(error.message);
  return (count ?? 0) > 0;
}
