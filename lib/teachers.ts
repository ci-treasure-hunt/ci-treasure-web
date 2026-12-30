import { SELF_SELECTABLE_PRACTICES, isNeighborPracticeTeacher, listedPractices } from "@/lib/practices";
import { unstable_cache } from "next/cache";
import { CACHE_TAGS, SNAPSHOT_REVALIDATE_SECONDS } from "@/lib/cache-tags";
import { createClient } from "@/lib/supabase/server";
import { createClient as createStaticClient } from "@/lib/supabase/static";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { type SupabaseEventRow, mapEventRow } from "./events";
import { type EventListItem, isUpcomingListing } from "./event-display";
import { getContinent, getContinentCountries } from "./entity-continents";
import { getCountryLabel } from "./event-display";
import { buildRing, RING_MIN_POOL, type RingEntity, type RingTier } from "./entity-ring";
import { safeExternalUrl } from "./url-safety";
import { createAdminClient, hasAdminCredentials } from "@/lib/supabase/admin";
import type { InvitePlatform } from "./communities";

function hasSupabaseEnv() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

// Single source of truth for "what role does this person actually hold", shared by the /teachers
// list (getListedPeople) and the detail page (app/teachers/[slug]/page.tsx), which previously
// each derived roles independently and drifted: the detail page has derived from event credits
// since I-115, the list read only the stored is_teacher/is_organizer/is_musician flags. A profile
// credited via event_teachers but never manually flagged (e.g. Abhishek Rajput, found 2026-08-14)
// showed "musician" on the list and "teacher, musician" on its own detail page. Both call sites
// now compute the same three credit booleans from their own event data and pass them here, so a
// flag left unset can never again disagree with what the event data actually says.
//
// Teacher is additionally gated on discipline (2026-08-26): the directory defaults to CI only,
// and organizers/musicians are defined by role, not practice, so the gate applies to teacher
// alone — a musician playing a CI festival stays "musician" even though they don't practice CI
// themselves. No NULL-passthrough: a still-unbackfilled discipline does not count as CI. That
// costs 10 teacher-only, discipline-NULL profiles their listing until backfilled (accepted
// tradeoff, self-corrects as discipline gets filled in) rather than showing unconfirmed non-CI
// teachers by default — deliberately stricter than assuming "no data yet" means "probably CI".
export function deriveRoles(
  flags: { is_teacher: boolean; is_musician: boolean; is_organizer: boolean; discipline: string[] | null },
  credits: { hasTeacherCredit: boolean; hasMusicianCredit: boolean; hasOrganizerCredit: boolean },
): { isTeacher: boolean; isCiTeacher: boolean; isMusician: boolean; isOrganizer: boolean } {
  const practicesCI = flags.discipline?.includes("contact_improvisation") ?? false;
  const isCiTeacher = (flags.is_teacher || credits.hasTeacherCredit) && practicesCI;
  return {
    // I-197: also a teacher when they teach a neighboring practice we list. The CI directory reads
    // isCiTeacher, so the gate above still holds there.
    isTeacher: isCiTeacher || isNeighborPracticeTeacher(flags),
    isCiTeacher,
    isMusician: flags.is_musician || credits.hasMusicianCredit,
    isOrganizer: flags.is_organizer || credits.hasOrganizerCredit,
  };
}

// Trims a bio to a one-line row snippet without cutting mid-word. Kept short deliberately: this
// is sent for every listed person (700+), so a generous length would meaningfully grow the page.
function bioSnippet(bio: string | null, maxLength = 140): string | null {
  if (!bio) return null;
  const trimmed = bio.trim();
  if (trimmed.length <= maxLength) return trimmed;
  const cut = trimmed.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export type TeacherProfile = {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  city: string | null;
  country: string | null;
  is_nomadic: boolean;
  website: string | null;
  // I-165 F3: existence flag only; the address lives in entity_emails.
  has_email: boolean;
  // Existence flag only; the numbers live in entity_phone_contacts behind the same gate.
  has_phone_contacts: boolean;
  instagram: string | null;
  facebook: string | null;
  youtube: string | null;
  telegram: string | null;
  newsletter: string | null;
  // Extra links, `{ items: [...] }`; read through lib/profile-links.ts, never rendered raw.
  links: unknown;
  is_teacher: boolean;
  is_organizer: boolean;
  is_musician: boolean;
  significant_teachers: string | null;
  year_starting_practice: number | null;
  year_starting_teaching: number | null;
  // I-135: teacher's own practice(s), same vocabulary as events.discipline. UI label "Practice".
  // Fetched via getTeacherBySlug's select("*"); NULL until backfilled (I-098 pattern).
  discipline: string[] | null;
  visibility: string;
  image_url: string | null;
  image_credit: string | null;
  image_status: string;
  event_count?: number;
  user_id: string | null;
  claim_pending_user_id: string | null;
};

// getAllPublicTeachers() removed 2026-09-19: dead code, and the second of two queries filtered
// on profiles.show_in_list. Nothing had imported it (the name only matched greps as a prefix of
// getAllPublicTeachersForIndex). Deleted rather than left in place so the stale flag has no
// remaining reader to be revived by accident. getListedPeople() below is the listing.

// I-150: lightweight list for the /teachers page's plain server-rendered index (EntityIndex),
// which pulls the Suspense-equivalent /teachers "coming soon" stub out of a JS-only dead end.
// Uses the static (cookie-free) client — same reasoning as getCommunities()/getVenues(): no
// auth-dependent RLS branch here, and the cookie-aware client would force this list page dynamic
// on every request instead of the ISR it had before (confirmed via a real prod build: switching
// this to createClient() flipped /teachers from ○ static to ƒ dynamic).
// I-074: the browsable listing.
//
// Inclusion is DERIVED (public + credited on at least one published event), not read from
// profiles.show_in_list. That column was populated by a one-off bulk UPDATE on 2026-07-10 and
// nothing has maintained it since: by 2026-08-14 it had drifted to hide 121 qualifying people,
// four of whom had claimed their profile and created an account. Unlike venues, profiles have no
// admin toggle for the flag, so a `false` there carries no editorial decision worth respecting —
// it just means "created after the bulk run". Deriving it means the list can never drift again.
//
// Also deliberately NOT filtered on is_teacher: 34 of these are organizer-only or musician-only,
// and excluding them leaves them reachable only by landing on an event page that credits them.
export type ListedPerson = {
  slug: string;
  name: string;
  city: string | null;
  country: string | null;
  /** getCountryLabel(country) resolved here, server-side only, and never recomputed on the
   * client: Intl.DisplayNames disagrees between Node's ICU data and the browser's for some
   * codes (Node says "Hong Kong SAR China", Chrome says "Hong Kong"), which caused a hydration
   * mismatch when TeachersClient called it live during render. */
  countryLabel: string | null;
  isNomadic: boolean;
  /** Every role held, e.g. ["teacher","organizer"]. Drives both the row label and the role filter.
   * Derived via deriveRoles(), same as the detail page — see the comment on that function. */
  roles: string[];
  /** I-197: the roles held in the CI directory. Read both through rolesFor() (lib/practices.ts). */
  ciRoles: string[];
  /** I-197: in the default CI directory. False: listed only under their other practices. */
  inCiList: boolean;
  /** Their own practice tags, limited to LISTED_PRACTICES. */
  practices: string[];
  imageUrl: string | null;
  linkUrl: string | null;
  /** Short, word-boundary-truncated bio for the row's middle column. Null if no bio on file. */
  bioSnippet: string | null;
  /** True once someone has claimed this profile (profiles.user_id set). Claimed people sort first
   * and get a badge, as an incentive to claim (2026-08-28) — most of the directory is unclaimed
   * profiles we built from event credits, so surfacing the ones a real person owns and maintains
   * is worth more to a visitor than pure alphabetical order. */
  isClaimed: boolean;
};

const LISTED_EVENT_STATUSES = ["published", "archived"];

// I-191: CI and the CI-adjacent practices (lib/practices.ts's self-select tier, plus eco_somatics,
// which is CI-adjacent but curated-only; see docs/web/practice-tags.md).
const CI_ADJACENT_PRACTICES = new Set<string>([...SELF_SELECTABLE_PRACTICES, "eco_somatics"]);

export async function getListedPeople(): Promise<ListedPerson[]> {
  if (!hasSupabaseEnv()) return [];
  try {
    return await loadListedPeople();
  } catch {
    return [];
  }
}

// I-175: cached snapshot tagged `profiles` (lib/cache-tags.ts), shared by /teachers, the site
// stats and the MCP search_teachers tool. Throws on any query error so a failure, or a list
// silently missing everyone whose credit query failed, is never cached.
const loadListedPeople = unstable_cache(
  async (): Promise<ListedPerson[]> => {
    const supabase = createStaticClient();

    const [profileRes, teacherLinkRes, organizerLinkRes] = await Promise.all([
      // Paged: the API cuts every response at 1000 rows and ignored the .limit(5000) /
      // .limit(20000) these used to carry, so until 2026-12-11 the directory was built from 1000
      // of 1101 profiles and 1000 of 1787 / 1575 credits (I-150).
      fetchAllRows((from, to) =>
        supabase
          .from("profiles")
          .select("id, slug, name, city, country, bio, discipline, is_nomadic, is_teacher, is_organizer, is_musician, image_url, image_status, website, instagram, facebook, user_id")
          .eq("visibility", "public")
          .order("id")
          .range(from, to),
      ),
      // published AND archived: an event is archived when it ends, not deleted (past events stay
      // online as an evergreen record). Filtering to published alone dropped 178 people whose
      // events have simply finished, which is exactly the audience a teacher directory is for.
      // role is fetched (not just teacher_id) so deriveRoles can tell a teaching credit from a
      // musician one, same distinction the detail page has made since I-115.
      fetchAllRows((from, to) =>
        supabase
          .from("event_teachers")
          .select("teacher_id, role, events!inner(status, format)")
          .in("events.status", LISTED_EVENT_STATUSES)
          .order("id")
          .range(from, to),
      ),
      fetchAllRows((from, to) =>
        supabase
          .from("event_organizers")
          .select("organizer_id, events!inner(status, format)")
          .in("events.status", LISTED_EVENT_STATUSES)
          .order("id")
          .range(from, to),
      ),
    ]);

    if (profileRes.error) throw new Error(profileRes.error.message);
    if (teacherLinkRes.error) throw new Error(teacherLinkRes.error.message);
    if (organizerLinkRes.error) throw new Error(organizerLinkRes.error.message);

    // I-191: a credit on an online event admits a person only if their own practices include CI or a
    // CI-adjacent tag, so a non-CI online course doesn't put its maker in the CI teacher directory.
    // Credits on in-person and hybrid events admit as before.
    const placeCredited = new Set<string>();
    const onlineCredited = new Set<string>();
    const noteCredit = (id: string, events: { format?: string | null } | null) =>
      (events?.format === "online" ? onlineCredited : placeCredited).add(id);

    const teacherCredit = new Map<string, { teacher: boolean; musician: boolean }>();
    for (const row of (teacherLinkRes.data ?? []) as unknown as {
      teacher_id: string;
      role: string | null;
      events: { format?: string | null } | null;
    }[]) {
      noteCredit(row.teacher_id, row.events);
      const entry = teacherCredit.get(row.teacher_id) ?? { teacher: false, musician: false };
      if (row.role === "musician") entry.musician = true;
      else entry.teacher = true;
      teacherCredit.set(row.teacher_id, entry);
    }
    const organizerCredited = new Set<string>();
    for (const row of (organizerLinkRes.data ?? []) as unknown as {
      organizer_id: string;
      events: { format?: string | null } | null;
    }[]) {
      organizerCredited.add(row.organizer_id);
      noteCredit(row.organizer_id, row.events);
    }

    const isCreditAdmitted = (p: { id: string; discipline: string[] | null }) =>
      placeCredited.has(p.id) ||
      (onlineCredited.has(p.id) && (p.discipline ?? []).some((d) => CI_ADJACENT_PRACTICES.has(d)));

    // Admission is credit-based for organizer/musician (those roles only mean something relative to
    // a specific event), but NOT for teacher: "I teach CI" is a standing identity, not something that
    // requires a submitted event to be true. Requiring a credit here excluded real teachers who only
    // run local classes/jams that never became a listed event (Moti Zemelman, Tadeo San Martin) and
    // undermined manually-added teachers meant to round out a country page (2026-08-26 decision) —
    // is_teacher + a confirmed contact_improvisation discipline tag is itself a deliberate, researched
    // fact, not something that happens by accident, so it's a sufficient bar on its own.
    const isConfirmedTeacher = (p: { is_teacher: boolean; discipline: string[] | null }) =>
      p.is_teacher && (p.discipline?.includes("contact_improvisation") ?? false);

    return profileRes.data
      .flatMap((p) => {
        const isCiAdmitted = isCreditAdmitted(p) || isConfirmedTeacher(p);
        // I-197: teachers of the practices next to CI are listed by their own tag, like CI teachers.
        if (!isCiAdmitted && !isNeighborPracticeTeacher(p)) return [];
        const credit = teacherCredit.get(p.id) ?? { teacher: false, musician: false };
        const { isTeacher, isCiTeacher, isOrganizer, isMusician } = deriveRoles(
          { is_teacher: p.is_teacher, is_musician: p.is_musician, is_organizer: p.is_organizer, discipline: p.discipline },
          {
            hasTeacherCredit: credit.teacher,
            hasMusicianCredit: credit.musician,
            hasOrganizerCredit: organizerCredited.has(p.id),
          },
        );
        const otherRoles = [
          isOrganizer ? "organizer" : null,
          isMusician ? "musician" : null,
        ].filter(Boolean) as string[];
        const roles = isTeacher ? ["teacher", ...otherRoles] : otherRoles;
        const ciRoles = isCiTeacher ? ["teacher", ...otherRoles] : otherRoles;
        // A credited-as-teacher-only profile whose practice isn't (yet) tagged as CI loses the
        // teacher role entirely (see deriveRoles) and so has no role left to be listed under.
        if (roles.length === 0) return [];
        return [{
          slug: p.slug,
          name: p.name,
          city: p.city,
          country: p.country,
          countryLabel: p.country ? getCountryLabel(p.country) : null,
          isNomadic: Boolean(p.is_nomadic),
          roles,
          ciRoles,
          inCiList: isCiAdmitted && ciRoles.length > 0,
          practices: listedPractices(p.discipline),
          // Pending photos must not appear publicly — the privacy policy states this outright, so
          // presence of image_url is not a sufficient check.
          imageUrl: p.image_status === "approved" ? p.image_url : null,
          linkUrl: safeExternalUrl(p.website ?? p.instagram ?? p.facebook),
          bioSnippet: bioSnippet(p.bio),
          isClaimed: Boolean(p.user_id),
        }];
      })
      .sort((a, b) => {
        if (a.isClaimed !== b.isClaimed) return a.isClaimed ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  },
  ["listed-people-v2"],
  { tags: [CACHE_TAGS.profiles], revalidate: SNAPSHOT_REVALIDATE_SECONDS },
);

// I-197: the teacher list on a practice page. Goes by the profile's own practice tag, not by event
// credits, because /teachers is CI-gated and leaves out people who teach only the other practice.
// People teaching this practice's upcoming events come first (most events first), then by name:
// claimed-first, as on /teachers, put people with a loose link to the practice above its main teachers.
export async function getPracticeTeachers(practices: readonly string[], today: string) {
  if (!hasSupabaseEnv()) return [];
  const supabase = createStaticClient();
  const [{ data, error }, credits] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, slug, name, city, country, bio, is_nomadic, image_url, image_status, website, instagram, facebook, user_id")
      .eq("visibility", "public")
      .eq("is_teacher", true)
      .overlaps("discipline", [...practices])
      .order("name"),
    supabase
      .from("event_teachers")
      .select("teacher_id, events!inner(status, hide, end_date, discipline)")
      .eq("events.status", "published")
      .eq("events.hide", false)
      .gte("events.end_date", today)
      .overlaps("events.discipline", [...practices]),
  ]);
  if (error) {
    console.error(`[practice page] could not load ${practices.join("/")} teachers: ${error.message}`);
    return [];
  }
  // Only the order depends on the credits, so a failed credit query still shows the list.
  if (credits.error) console.error(`[practice page] could not load ${practices.join("/")} credits: ${credits.error.message}`);
  const upcoming = new Map<string, number>();
  for (const { teacher_id } of credits.data ?? []) upcoming.set(teacher_id, (upcoming.get(teacher_id) ?? 0) + 1);
  return data
    .sort((a, b) => (upcoming.get(b.id) ?? 0) - (upcoming.get(a.id) ?? 0) || a.name.localeCompare(b.name))
    .map((p) => {
      const country = p.country ? getCountryLabel(p.country) : null;
      return {
        slug: p.slug as string,
        name: p.name as string,
        city: p.is_nomadic ? "Nomadic" : [p.city, country].filter(Boolean).join(", ") || null,
        bio: bioSnippet(p.bio),
        // Pending photos must not appear publicly, see getListedPeople.
        imageUrl: p.image_status === "approved" ? (p.image_url as string | null) : null,
        linkUrl: safeExternalUrl(p.website ?? p.instagram ?? p.facebook),
        isClaimed: Boolean(p.user_id),
      };
    });
}

// getAllPublicTeachersForIndex() removed 2026-09-19: the /teachers crawlable EntityIndex now
// maps getListedPeople() instead, so the browsable list and the index cannot disagree. It was
// the reason they did: it filtered on show_in_list while the list beside it derived inclusion.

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
export async function getTeacherBySlug(slug: string): Promise<TeacherProfile | null> {
  if (!hasSupabaseEnv()) {
    return null;
  }
  const supabase = createStaticClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("slug", slug)
    .eq("visibility", "public")
    .single();

  // I-175: the teacher page is cached, so only "no such public profile" (PGRST116 from .single())
  // may become a 404. Any other error throws: a failed background rebuild keeps the old page,
  // where returning null here would cache a 404 for a real teacher for a day.
  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(error.message);
  }

  return (data as TeacherProfile) ?? null;
}

// I-153: associated communities (community_profiles) and venues (venue_profiles, e.g. a resident
// teacher). Kept as a separate call rather than folded into getTeacherBySlug's select("*") — other
// callers of TeacherProfile don't need this, and junction embeds don't mix with "*".
// Which chat-group invite platforms are published for a profile, same contract as
// getPublishedVenueInvitePlatforms: profile_invites is service-role-only, and only published rows
// count, so the page never offers a reveal that would come back empty.
export async function getPublishedProfileInvitePlatforms(
  profileId: string,
): Promise<Partial<Record<InvitePlatform, boolean>>> {
  if (!hasAdminCredentials()) return {};
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("profile_invites")
    .select("platform")
    .eq("profile_id", profileId)
    .eq("published", true);
  // Throw rather than cache the teacher page without its Join buttons for a day (I-175).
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

export async function getProfileAssociations(profileId: string): Promise<{
  communities: { slug: string; name: string; type: string | null; city: string | null; description: string | null }[];
  venues: { slug: string; name: string; role: string | null; city: string | null; description: string | null; imageUrl: string | null }[];
}> {
  if (!hasSupabaseEnv()) return { communities: [], venues: [] };

  const supabase = createStaticClient();
  const [{ data: communityRows, error: communityError }, { data: venueRows, error: venueError }] = await Promise.all([
    supabase
      .from("community_profiles")
      .select("community:community_id ( slug, name, type, city, description, deleted_at )")
      .eq("profile_id", profileId),
    supabase
      .from("venue_profiles")
      .select("role, venue:venue_id ( slug, name, city, description, image_url, visibility )")
      .eq("profile_id", profileId),
  ]);
  // Throw rather than render the cached page without its communities/venues (I-175).
  if (communityError) throw new Error(communityError.message);
  if (venueError) throw new Error(venueError.message);

  type CommunityRowShape = { slug: string; name: string; type: string | null; city: string | null; description: string | null; deleted_at: string | null };
  type VenueRowShape = { slug: string; name: string; city: string | null; description: string | null; image_url: string | null; visibility: string };
  type CommunityRow = { community: CommunityRowShape | CommunityRowShape[] | null };
  type VenueRow = { role: string | null; venue: VenueRowShape | VenueRowShape[] | null };

  const communities = ((communityRows ?? []) as CommunityRow[])
    .map((row) => (Array.isArray(row.community) ? row.community[0] : row.community))
    .filter((c): c is CommunityRowShape => Boolean(c) && !c!.deleted_at)
    .map(({ slug, name, type, city, description }) => ({ slug, name, type, city, description }));

  const venues = ((venueRows ?? []) as VenueRow[])
    .map((row) => ({ role: row.role, venue: Array.isArray(row.venue) ? row.venue[0] : row.venue }))
    // Public only: anon can read hidden venues (event pages show their name), but they have no
    // page, so a card here linked to a 404 (I-150, la-tombuctu).
    .filter((row): row is { role: string | null; venue: VenueRowShape } => row.venue?.visibility === "public")
    .map(({ role, venue }) => ({ slug: venue.slug, name: venue.name, role, city: venue.city, description: venue.description, imageUrl: venue.image_url }));

  return { communities, venues };
}

// I-117: called only when getTeacherBySlug misses on the exact slug — looks up whether it's a
// superseded one (tracked via the profiles_track_slug_history trigger) and returns the current
// slug to redirect to. Mirrors the events short_id redirect in app/events/[eventSlug]/page.tsx.
export async function resolveTeacherSlugRedirect(slug: string): Promise<string | null> {
  if (!hasSupabaseEnv()) {
    return null;
  }
  const supabase = createStaticClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("slug")
    .contains("previous_slugs", [slug])
    .eq("visibility", "public")
    .maybeSingle();
  // An error must not turn into a cached 404 for an old, possibly externally linked URL (I-175).
  if (error) throw new Error(error.message);

  return data?.slug ?? null;
}

type TeacherEventItem = EventListItem & { teacher_id?: string; organizer_id?: string; role?: string };

export async function getTeacherEvents(profileId: string): Promise<{
  upcoming: TeacherEventItem[];
  past: TeacherEventItem[];
}> {
  if (!hasSupabaseEnv()) {
    return { upcoming: [], past: [] };
  }
  const supabase = createStaticClient();
  const fields = `role, teacher_id, events (id, short_id, title, description, type, start_date, end_date, start_time, end_time, city, country, format, self_paced, image_url, lat, lng, discipline, cancelled, availability, segments, status, hide, series_id, event_series(series_type))`;
  const orgFields = `organizer_id, events (id, short_id, title, description, type, start_date, end_date, start_time, end_time, city, country, format, self_paced, image_url, lat, lng, discipline, cancelled, availability, segments, status, hide, series_id, event_series(series_type))`;

  const [{ data: asTeacher, error: teacherError }, { data: asOrganizer, error: organizerError }] = await Promise.all([
    supabase.from("event_teachers").select(fields).eq("teacher_id", profileId),
    supabase.from("event_organizers").select(orgFields).eq("organizer_id", profileId),
  ]);
  // Throw rather than cache a teacher page with no events (I-175). Also reaches MCP get_teacher,
  // which then reports an error instead of claiming the person has no events.
  if (teacherError) throw new Error(teacherError.message);
  if (organizerError) throw new Error(organizerError.message);

  const allRows = [
    ...(asTeacher ?? []).map(r => ({ ...r.events, role: r.role, teacher_id: r.teacher_id })),
    ...(asOrganizer ?? []).map(r => ({ ...r.events, organizer_id: r.organizer_id }))
  ];

  // Deduplicate by event id, keep published + visible archived (same public-visibility rule
  // as getVenueEvents), sort ascending.
  const results: TeacherEventItem[] = [];

  for (const row of allRows) {
    const e = row as unknown as SupabaseEventRow & { status: string, hide?: boolean, teacher_id?: string, organizer_id?: string, role?: string };
    if (!e) continue;
    const isVisible = e.status === "published" || (e.status === "archived" && e.hide === false);
    if (!isVisible) continue;

    // We might have the same event twice (as teacher AND organizer).
    // We want to keep both pieces of info for role derivation, OR just make sure we don't drop them.
    // If we want a deduplicated list for display, but keep all roles...
    // Let's actually keep the first one we see but combine the flags if needed.

    const existing = results.find(r => r.id === e.id);
    if (existing) {
        if (e.teacher_id) {
            existing.teacher_id = e.teacher_id;
            existing.role = e.role;
        }
        if (e.organizer_id) existing.organizer_id = e.organizer_id;
    } else {
        results.push({
            ...mapEventRow(e),
            teacher_id: e.teacher_id,
            organizer_id: e.organizer_id,
            role: e.role
        });
    }
  }

  const today = new Date().toISOString().split("T")[0];
  return {
    upcoming: results
      .filter(e => isUpcomingListing(e, today))
      .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    past: results
      .filter(e => e.endDate < today)
      .sort((a, b) => b.startDate.localeCompare(a.startDate)),
  };
}

// I-150 ring: like CompactTeacherRow's prop shape, minus the fields the ring doesn't have/use
// (bio, external linkUrl, role) — city + image so the row visually matches every other place
// CompactTeacherRow already appears (Community/Venue "People" sections).
export type TeacherRingItem = RingEntity & { city: string | null; imageUrl: string | null };

// Same scope as getAllPublicTeacherSlugs (is_teacher + public), optionally narrowed to one or
// more country ISO codes. Reused across the country/continent/global tiers. Only surfaces the
// image when approved (image_status), same gate as the teacher's own detail page.
async function fetchTeacherRingPool(countryIsos: string[] | null): Promise<TeacherRingItem[]> {
  if (!hasSupabaseEnv()) return [];
  const supabase = createStaticClient();
  // Paged: the global tier is close to the API's 1000-row cap (896 teachers, 2026-12-11).
  const { data, error } = await fetchAllRows((from, to) => {
    let query = supabase
      .from("profiles")
      .select("slug, name, city, image_url, image_status")
      .eq("is_teacher", true)
      .eq("visibility", "public");
    if (countryIsos) query = query.in("country", countryIsos);
    return query.order("id").range(from, to);
  });
  if (error) return [];
  return data.map((row) => ({
    slug: row.slug,
    name: row.name,
    city: row.city,
    imageUrl: row.image_status === "approved" ? row.image_url : null,
  }));
}

// I-150: "also browse" ring neighbors for a teacher's own detail page. Widens from the teacher's
// country to its continent to global whenever the narrower pool is too small to yield RING_WIDTH
// distinct neighbors on each side (see entity-ring.ts for the full reasoning).
export async function getTeacherRingNeighbors(
  slug: string,
  country: string | null,
): Promise<{ tier: RingTier; items: TeacherRingItem[] }> {
  let pool: TeacherRingItem[] = country ? await fetchTeacherRingPool([country]) : [];
  let tier: RingTier = "country";

  if (pool.length < RING_MIN_POOL) {
    const continent = getContinent(country);
    if (continent) {
      const continentPool = await fetchTeacherRingPool(getContinentCountries(continent));
      if (continentPool.length > pool.length) {
        pool = continentPool;
        tier = "continent";
      }
    }
  }

  if (pool.length < RING_MIN_POOL) {
    pool = await fetchTeacherRingPool(null);
    tier = "global";
  }

  return { tier, items: buildRing(pool, slug) };
}

export async function getAllPublicTeacherSlugs(): Promise<string[]> {
  if (!hasSupabaseEnv()) {
    return [];
  }
  const supabase = await createClient();
  const { data, error } = await fetchAllRows((from, to) =>
    supabase.from("profiles").select("slug").eq("is_teacher", true).eq("visibility", "public").order("id").range(from, to),
  );

  if (error) {
    return [];
  }

  return data.map(row => row.slug);
}
