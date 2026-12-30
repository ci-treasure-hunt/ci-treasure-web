import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";

import { CACHE_TAGS, eventTag } from "@/lib/cache-tags";

import { buildEventSlug, slugify } from "@/lib/events";
import { getCountryLabel } from "@/lib/event-display";
import { EVENT_TYPE_PAGES } from "@/lib/event-type-pages";
import { relatedNeighborPractices, WATER_PRACTICES } from "@/lib/practice-family";
import { PRACTICE_PAGES } from "@/lib/practice-pages";
import { createAdminClient } from "@/lib/supabase/admin";

// Called by a Supabase Database Webhook (pg_net trigger, see
// supabase/migrations/*_revalidate_on_write.sql and *_i175_link_table_revalidate.sql) whenever a
// row changes in events, profiles, venues, communities, country_summaries, the link tables between
// them, or the profile/venue invite tables. Closes the ISR staleness gap for writes that happen
// outside the app (direct SQL/MCP, enrichment scripts), which never go through the server actions
// that call revalidatePath for in-app edits.
//
// I-175: each write refreshes exactly the pages that show the changed row (looked up here, "gap 2"
// in the spec), never a whole dynamic route: once the detail pages are cached, a path-pattern
// call would re-render every page of that type on any single edit. Lookups use the admin client
// so a page is found whatever its visibility; refreshing a path that has no public page is a no-op.

const REVALIDATE_SECRET = process.env.REVALIDATE_SECRET;

type Row = Record<string, unknown>;

type WebhookPayload = {
  type: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  record: Row | null;
  old_record: Row | null;
};

// I-175: the whole-list data snapshots (lib/cache-tags.ts) are invalidated per type: an event write
// reloads the events list, not all four. `expire: 0` makes the next read block on a fresh load
// instead of serving the old list once more ("max" would hand the first reader after an edit stale
// data, and on a quiet list that first reader can be days later). Lazy either way: many writes
// between two reads cost one reload. Pages that read a snapshot (lists, country pages) inherit its
// tag, so this also refreshes them; the revalidatePath calls below stay for the pages that don't.
function invalidateSnapshot(tag: string) {
  revalidateTag(tag, { expire: 0 });
}

// I-172: a write to any of these tables changes what a country page lists, but nothing here used
// to invalidate /[country] on those writes — the page depended entirely on its own timer. That is
// why the timer had to stay at an hour, and why every crawler sweep of the country pages
// regenerated them. With this, the timer becomes a backstop and can go to 24h like the rest.
// Slug derivation matches the country_summaries case below and getAllCountrySummaries().
function revalidateCountryFor(...records: (Row | null)[]) {
  const seen = new Set<string>();
  for (const rec of records) {
    const iso = rec?.country;
    if (typeof iso !== "string" || !iso) continue;
    const slug = slugify(getCountryLabel(iso));
    if (slug && !seen.has(slug)) {
      seen.add(slug);
      revalidatePath(`/${slug}`);
    }
  }
  // The index counts events per country, so it moves with the same writes.
  if (seen.size > 0) revalidatePath("/countries");
}

// Venue and community pages list each other when they share a city (getCityVenues, getCityCommunities).
// These are the fields that decide whether a row is listed there and how it looks.
const CITY_LINK_FIELDS = ["slug", "name", "city", "country", "visibility", "image_url", "status", "deleted_at", "discipline"];
const cityLinkChanged = (rec: Row | null, old: Row | null) =>
  !rec || !old || CITY_LINK_FIELDS.some((f) => String(rec[f]) !== String(old[f]));

// Event columns the community page's "upcoming events in this country" box selects on or renders
// (app/communities/[slug]/page.tsx EventListItem, lib/communities.ts getCommunityEventsByPlace).
const COUNTRY_BOX_FIELDS = ["status", "hide", "title", "type", "start_date", "end_date", "city", "country", "series_id"];

// Distinct non-empty string values of `key` across the given rows (new and old side of a write).
function valuesOf(key: string, ...rows: (Row | null)[]): string[] {
  const out = new Set<string>();
  for (const row of rows) {
    const value = row?.[key];
    if (typeof value === "string" && value) out.add(value);
  }
  return [...out];
}

// I-197: the tags on either side of a write whose groups' pages list the row (lib/practice-family.ts).
function neighborPracticesOf(...rows: (Row | null)[]): string[] {
  const tags = rows.flatMap((r) => (Array.isArray(r?.discipline) ? (r.discipline as string[]) : []));
  return relatedNeighborPractices(tags);
}

// Collects the detail pages a write affects. The lookups run in parallel; a failed lookup only
// loses that set of pages (logged), the rest of the write's invalidation still happens.
class AffectedPages {
  private paths = new Set<string>();
  // Per-entity data tags (I-175 step 4) for the same entities: the cached detail fetchers are also
  // read by the MCP get_* tools, which a page-path revalidation does not reach.
  private tags = new Set<string>();
  private pending: Promise<void>[] = [];
  private client: ReturnType<typeof createAdminClient> | null = null;

  private get supabase() {
    return (this.client ??= createAdminClient());
  }

  add(path: string) {
    this.paths.add(path);
    // I-183: the embed on other people's websites shows the same events, so it refreshes with the page.
    if (path.startsWith("/teachers/")) this.paths.add(`/embed${path}`);
  }

  // Own page of an entity, from the record itself: both slugs on a rename (the old one now
  // redirects, and its cached copy must not keep serving the old page).
  ownSlugs(prefix: string, ...rows: (Row | null)[]) {
    for (const slug of valuesOf("slug", ...rows)) this.add(`${prefix}/${slug}`);
  }

  eventsFromRows(...rows: (Row | null)[]) {
    for (const row of rows) {
      if (typeof row?.short_id === "string" && typeof row?.title === "string") {
        this.add(`/events/${buildEventSlug(row.short_id, row.title)}`);
        this.tags.add(eventTag(row.short_id));
      }
    }
  }

  events(ids: string[]) {
    this.lookup(ids, async () => {
      const { data, error } = await this.supabase.from("events").select("short_id, title").in("id", ids);
      if (error) throw error;
      this.eventsFromRows(...(data as Row[]));
    });
  }

  profiles(ids: string[]) {
    this.slugsOf("profiles", "/teachers", ids);
  }

  venues(ids: string[]) {
    this.slugsOf("venues", "/venues", ids);
  }

  communities(ids: string[]) {
    this.slugsOf("communities", "/communities", ids);
  }

  // The venues or communities in the city of a changed row, old and new city.
  inSameCity(table: "venues" | "communities", ...rows: (Row | null)[]) {
    for (const row of rows) {
      const [city, country] = [row?.city, row?.country];
      if (typeof city !== "string" || typeof country !== "string") continue;
      this.lookup([city], async () => {
        const { data, error } = await this.supabase.from(table).select("slug").eq("city", city).eq("country", country);
        if (error) throw error;
        this.ownSlugs(`/${table}`, ...(data as Row[]));
      });
    }
  }

  // Pages of the non-CI groups with one of these tags: they list events and groups of their practice.
  practiceCommunities(practices: string[]) {
    this.lookup(practices, async () => {
      const { data, error } = await this.supabase
        .from("communities")
        .select("slug")
        .overlaps("discipline", practices)
        .not("discipline", "cs", "{contact_improvisation}");
      if (error) throw error;
      this.ownSlugs("/communities", ...(data as Row[]));
    });
  }

  // The other side of a link table, e.g. every event a profile is credited on.
  linked(table: string, matchColumn: string, matchIds: string[], selectColumn: string, then: (ids: string[]) => void) {
    this.lookup(matchIds, async () => {
      const { data, error } = await this.supabase.from(table).select(selectColumn).in(matchColumn, matchIds);
      if (error) throw error;
      const ids = valuesOf(selectColumn, ...(data as unknown as Row[]));
      if (ids.length) then(ids);
    });
  }

  // Waits for lookups, including ones started by other lookups, then revalidates every path once.
  async flush() {
    while (this.pending.length) {
      const batch = this.pending.splice(0);
      await Promise.all(batch);
    }
    for (const tag of this.tags) invalidateSnapshot(tag);
    for (const path of this.paths) revalidatePath(path);
    return this.paths.size;
  }

  private slugsOf(table: string, prefix: string, ids: string[]) {
    this.lookup(ids, async () => {
      const { data, error } = await this.supabase.from(table).select("slug").in("id", ids);
      if (error) throw error;
      this.ownSlugs(prefix, ...(data as Row[]));
    });
  }

  private lookup(ids: string[], run: () => Promise<void>) {
    if (!ids.length) return;
    this.pending.push(
      run().catch((e) => console.error(`[revalidate] lookup failed: ${e instanceof Error ? e.message : String(e)}`)),
    );
  }
}

export async function POST(request: NextRequest) {
  if (!REVALIDATE_SECRET) {
    console.error("REVALIDATE_SECRET not configured");
    return NextResponse.json({ error: "not configured" }, { status: 500 });
  }

  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${REVALIDATE_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const payload = (await request.json()) as WebhookPayload;
  const { record: rec, old_record: old } = payload;
  const record = rec ?? old;
  const pages = new AffectedPages();

  switch (payload.table) {
    case "events": {
      invalidateSnapshot(CACHE_TAGS.events);
      // The people list (getListedPeople) counts credits on published/archived events only, so an
      // event entering or leaving those statuses can add or drop a person. old_record is null on
      // INSERT, record on DELETE.
      if (rec?.status !== old?.status) invalidateSnapshot(CACHE_TAGS.profiles);
      revalidatePath("/");
      // I-167: the type-listing pages (/festivals etc.) read from the same events table as the
      // homepage but are separate static routes, so they need the same on-write revalidation the
      // homepage already gets here. Revalidating all of them on every events write (not just the
      // changed row's type) is deliberately simple: type changes are rare and the operation is cheap.
      for (const typePage of EVENT_TYPE_PAGES) revalidatePath(typePage.path);
      revalidatePath("/water-dance");
      for (const practicePage of PRACTICE_PAGES) revalidatePath(practicePage.path);
      revalidatePath("/online");
      revalidatePath("/formats");
      revalidateCountryFor(rec, old);
      // Its own page (old slug too when the title changed), its venue (old and new), and everyone
      // credited on it. The nightly archive fires this per archived row, which is exactly the set
      // of pages whose upcoming/past split changed. On DELETE the link rows are cascade-deleted and
      // fire their own triggers, so the lookups finding nothing is fine.
      pages.eventsFromRows(rec, old);
      pages.venues(valuesOf("venue_id", rec, old));
      // Other dates of the same series list this one (title, dates) on their pages.
      pages.linked("events", "series_id", valuesOf("series_id", rec, old), "id", (ids) => pages.events(ids));
      const eventIds = valuesOf("id", record);
      pages.linked("event_teachers", "event_id", eventIds, "teacher_id", (ids) => pages.profiles(ids));
      pages.linked("event_organizers", "event_id", eventIds, "organizer_id", (ids) => pages.profiles(ids));
      pages.linked("event_organizers", "event_id", eventIds, "community_id", (ids) => pages.communities(ids));
      // Every community page lists the next upcoming events in its country (cards with type,
      // title, dates and place). Refresh the country's communities only when the event can change
      // that box: a new or removed event, or one of the fields it selects or shows. Description,
      // price and link edits, most of the ~36 event edits a day, leave community pages alone.
      if (!rec || !old || COUNTRY_BOX_FIELDS.some((f) => rec[f] !== old[f])) {
        pages.linked("communities", "country", valuesOf("country", rec, old), "id", (ids) => pages.communities(ids));
        pages.practiceCommunities(neighborPracticesOf(rec, old));
      } else if (String(rec.discipline) !== String(old.discipline)) {
        pages.practiceCommunities(neighborPracticesOf(rec, old));
      }
      break;
    }
    case "profiles": {
      invalidateSnapshot(CACHE_TAGS.profiles);
      revalidatePath("/teachers");
      // I-197: a practice page lists the teachers carrying its tag (old side too, for a removed tag).
      const taggedWith = (practice: string) =>
        [rec, old].some((r) => Array.isArray(r?.discipline) && r.discipline.includes(practice));
      for (const { practice, path } of PRACTICE_PAGES) if (taggedWith(practice)) revalidatePath(path);
      if (WATER_PRACTICES.some(taggedWith)) revalidatePath("/water-dance");
      revalidateCountryFor(rec, old);
      pages.ownSlugs("/teachers", rec, old);
      // Pages that show this person's name: the events crediting them, and the venues and
      // communities linked to them.
      const ids = valuesOf("id", record);
      pages.linked("event_teachers", "teacher_id", ids, "event_id", (e) => pages.events(e));
      pages.linked("event_organizers", "organizer_id", ids, "event_id", (e) => pages.events(e));
      pages.linked("venue_profiles", "profile_id", ids, "venue_id", (v) => pages.venues(v));
      pages.linked("community_profiles", "profile_id", ids, "community_id", (c) => pages.communities(c));
      break;
    }
    case "venues": {
      invalidateSnapshot(CACHE_TAGS.venues);
      revalidatePath("/venues");
      revalidateCountryFor(rec, old);
      pages.ownSlugs("/venues", rec, old);
      if (cityLinkChanged(rec, old)) pages.inSameCity("communities", rec, old);
      const ids = valuesOf("id", record);
      pages.linked("events", "venue_id", ids, "id", (e) => pages.events(e));
      pages.linked("community_venues", "venue_id", ids, "community_id", (c) => pages.communities(c));
      pages.linked("venue_profiles", "venue_id", ids, "profile_id", (p) => pages.profiles(p));
      break;
    }
    case "communities": {
      invalidateSnapshot(CACHE_TAGS.communities);
      revalidatePath("/communities");
      revalidateCountryFor(rec, old);
      pages.ownSlugs("/communities", rec, old);
      if (cityLinkChanged(rec, old)) pages.inSameCity("venues", rec, old);
      // I-197: the practice pages and the groups of the same practice list this one by name and place.
      const practices = neighborPracticesOf(rec, old);
      if (
        practices.length &&
        (!rec || !old || ["status", "deleted_at", "slug", "name", "city", "country"].some((f) => rec[f] !== old[f]) ||
          String(rec.discipline) !== String(old.discipline))
      ) {
        for (const { practice, path } of PRACTICE_PAGES) if (practices.includes(practice)) revalidatePath(path);
        if (WATER_PRACTICES.some((p) => practices.includes(p))) revalidatePath("/water-dance");
        pages.practiceCommunities(practices);
      }
      const ids = valuesOf("id", record);
      pages.linked("event_organizers", "community_id", ids, "event_id", (e) => pages.events(e));
      pages.linked("community_profiles", "community_id", ids, "profile_id", (p) => pages.profiles(p));
      pages.linked("community_venues", "community_id", ids, "venue_id", (v) => pages.venues(v));
      break;
    }
    // Link tables (I-175 gap 1): both sides' pages, from the new and the old row, so a removed or
    // re-pointed link refreshes the page it was removed from. The people list counts event credits,
    // so the two credit tables also reload it. No other list snapshot shows links.
    case "event_teachers": {
      invalidateSnapshot(CACHE_TAGS.profiles);
      pages.events(valuesOf("event_id", rec, old));
      pages.profiles(valuesOf("teacher_id", rec, old));
      break;
    }
    case "event_organizers": {
      invalidateSnapshot(CACHE_TAGS.profiles);
      pages.events(valuesOf("event_id", rec, old));
      pages.profiles(valuesOf("organizer_id", rec, old));
      pages.communities(valuesOf("community_id", rec, old));
      break;
    }
    case "community_profiles": {
      pages.communities(valuesOf("community_id", rec, old));
      pages.profiles(valuesOf("profile_id", rec, old));
      break;
    }
    case "community_venues": {
      pages.communities(valuesOf("community_id", rec, old));
      pages.venues(valuesOf("venue_id", rec, old));
      break;
    }
    case "venue_profiles": {
      pages.venues(valuesOf("venue_id", rec, old));
      pages.profiles(valuesOf("profile_id", rec, old));
      break;
    }
    // Gated group invites show on the parent's page only. These used to reach the webhook by
    // touching the parent's updated_at (20261023140000_invites_touch_parent.sql), which the
    // updated_at-only WHEN clause on the entity triggers now deliberately ignores.
    case "profile_invites": {
      pages.profiles(valuesOf("profile_id", rec, old));
      break;
    }
    case "community_invites": {
      pages.communities(valuesOf("community_id", rec, old));
      break;
    }
    case "venue_invites": {
      pages.venues(valuesOf("venue_id", rec, old));
      break;
    }
    case "country_summaries": {
      // Table only carries `iso`, not a slug — same derivation getAllCountrySummaries() uses
      // (lib/country-pages.ts), kept in sync here since this route can't import a server-only
      // Supabase helper just to look up a string transform.
      // Every page reads the cached list of countries with a page (detail pages for their country
      // link, the root layout for its country band; I-175), so invalidating that tag marks the
      // whole site stale. Only adding or removing a country page, or a new size, changes the list; a prose edit
      // refreshes just its own country page.
      const iso = record?.iso as string | undefined;
      const listChanged = payload.type !== "UPDATE" || !rec || !old || rec.iso !== old.iso || rec.size !== old.size;
      if (listChanged) {
        invalidateSnapshot(CACHE_TAGS.countrySummaries);
        // The index and the sitemap list country pages too, so a crawler sent to the sitemap finds
        // a new one the same day instead of after their daily timers.
        revalidatePath("/countries");
        revalidatePath("/sitemap.xml");
      }
      if (iso) revalidatePath(`/${slugify(getCountryLabel(iso))}`);
      break;
    }
    default:
      return NextResponse.json({ error: "unknown table" }, { status: 400 });
  }

  const detailPages = await pages.flush();
  return NextResponse.json({ revalidated: true, table: payload.table, detailPages });
}
