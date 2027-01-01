import { WATER_PRACTICES } from "@/lib/practice-family";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";

import { normalizePriceDate } from "@/lib/price-dates";
import { normalizeAvailability, type EventAvailability } from "@/lib/event-availability";
import { CACHE_TAGS, DETAIL_REVALIDATE_SECONDS, SNAPSHOT_REVALIDATE_SECONDS, eventTag } from "@/lib/cache-tags";
import { createClient } from "@/lib/supabase/server";
import { createClient as createStaticClient } from "@/lib/supabase/static";
import { normalizeLevel } from "@/lib/event-level";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeExternalUrl } from "@/lib/url-safety";
import { getEntityEmail } from "@/lib/entity-email";
import { getEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import type { PhoneContactInput } from "@/lib/phone-contacts";
import { sanitizeAccommodation, sanitizeFeatures } from "@/lib/event-features";
import {
  type EventListItem,
  type SegmentItem,
  type SegmentsData,
  collapseRecurringSeries,
  disciplineLabel,
  isClassSeries,
  isEditionsSeries,
  mapAccent,
  normalizeEventFormat,
  summarizeClassSeries,
  upcomingClassSeriesFilter,
} from "@/lib/event-display";

export type SupabaseEventRow = {
  id: string;
  short_id: string;
  title: string;
  description: string | null;
  type: string;
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  timezone: string;
  // Null only for online events (I-191, constraint events_place_required_unless_online).
  city: string | null;
  country: string | null;
  format?: string | null;
  listed_until?: string | null;
  self_paced?: boolean | null;
  cancelled: boolean;
  cancelled_text: string | null;
  availability?: string | null;
  image_url: string | null;
  image_credit?: string | null;
  links: unknown;
  price: unknown;
  segments: unknown;
  venue_id: string | null;
  // `full` is the street address; `text` is the same thing on a few early /addevent rows.
  address: { venue_name?: string; full?: string; text?: string } | null;
  lat: number | null;
  lng: number | null;
  has_email?: boolean | null;
  has_phone_contacts?: boolean | null;
  series_id?: string | null;
  series_order?: number | null;
  event_series?: { title?: string; series_type?: string } | null;
  discipline?: string[] | null;
  level?: string | null;
  language?: string[] | null;
  features?: string[] | null;
  accommodation_type?: string[] | null;
};

export type SeriesSibling = {
  id: string;
  shortId: string;
  slug: string;
  title: string;
  type: string;
  startDate: string;
  endDate: string;
  seriesOrder: number | null;
  cancelled: boolean;
  availability: EventAvailability | null;
  city: string | null;
  country: string | null;
};

// Shape returned by the get_event_credited_people RPC (lib/events.ts's getEventBySlug) —
// already flat, unlike a nested Supabase join.
type SupabaseProfileJoinFlat = {
  role?: string | null;
  name?: string | null;
  slug?: string | null;
  visibility?: string | null;
  is_claimed?: boolean | null;
};

export type LinkItem = {
  type: string;
  url: string;
  label?: string;
};

export type PriceItem = {
  amount: number | null;
  currency: string;
  description?: string;
  // First and last day the price applies (I-211, lib/price-dates.ts).
  validFrom?: string;
  validThrough?: string;
};

export type EventDetail = EventListItem & {
  startTime: string | null;
  endTime: string | null;
  timezone: string;
  cancelledText: string | null;
  linkItems: LinkItem[];
  priceItems: PriceItem[];
  // Free-text note under the price list (price.notes; "note" on two older rows): what's
  // included, sleeping/meal costs, discounts. Stored on ~60 events but never shown until 2026-10-23.
  priceNotes: string | null;
  segments: SegmentsData | null;
  teachers: Array<{ name: string; role?: string | null; slug?: string | null }>;
  organizers: Array<{ name: string; role?: string | null; slug?: string | null }>;
  // I-153: event_organizers.community_id — a community credited as organizer-of-record,
  // additive alongside the person-level organizers above (e.g. Confluence is organized by
  // Francisco Borges/Alexa Papa/Viktória Makra AND presented by Assembly).
  organizingCommunities: Array<{ name: string; slug: string; type: string | null; city: string | null; description: string | null }>;
  venueName: string | null;
  venueAddress: string | null;
  venueSlug: string | null;
  primaryRegistrationUrl: string | null;
  startDateIso: string;
  endDateIso: string;
  // I-165 F3: whether an address exists, for the reveal button. The address itself lives in
  // entity_emails and is never fetched into a public render.
  hasEmail: boolean;
  // Whether entity_phone_contacts has rows, for the gated phone/WhatsApp reveal. Same pattern as
  // hasEmail: the numbers themselves are never fetched into a render.
  hasPhoneContacts: boolean;
  // Populated only on the admin preview path (getEventDetailForAdmin), which is allowed to
  // show it as plain text. Always null in public renders.
  contactEmail: string | null;
  // Same rule as contactEmail: filled only by getEventDetailForAdmin, always empty in public renders.
  contactPhones: PhoneContactInput[];
  level: string | null;
  language: string[];
  // I-184: known values only, in vocabulary order (lib/event-features.ts). Room types are empty
  // unless the event is residential.
  features: string[];
  accommodationType: string[];
  seriesName: string | null;
  seriesType: string | null;
  // Published dates or parts; for an "editions" series also the archived ones.
  seriesSiblings: SeriesSibling[];
  imageCredit: string | null;
  // True for archived (past) events — the page renders an "event has ended" state.
  isPast: boolean;
  // True when at least one organizer on this event has no linked auth user yet, OR no
  // organizer is credited at all (82 events as of 2026-07-20) — either way there's a real
  // person who could self-serve into ownership. Drives the "claim your event" CTA (I-118).
  hasUnclaimedOrganizer: boolean;
  // Distinguishes the two hasUnclaimedOrganizer cases so the CTA copy can be accurate —
  // "claim it" implies an existing organizer credit to take over, which isn't true when
  // there's nothing credited yet.
  hasNoOrganizer: boolean;
};

function hasSupabaseEnv() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

const SLUG_CHAR_MAP: Record<string, string> = {
  ł: "l", ø: "o", ß: "ss", đ: "d", ð: "d", þ: "th", æ: "ae", å: "a",
};

export function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[łøßđðþæå]/g, (c) => SLUG_CHAR_MAP[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    // The line above leaves no run of "-" longer than one, so trimming one dash per end is the
    // same result in linear time (CodeQL js/polynomial-redos on /^-+|-+$/).
    .replace(/^-|-$/g, "");
}

export function mapEventRow(row: SupabaseEventRow): EventListItem {
  return {
    id: row.id,
    shortId: row.short_id,
    slug: `${row.short_id}-${slugify(row.title)}`,
    title: row.title,
    description: row.description,
    type: row.type,
    startDate: row.start_date,
    endDate: row.end_date,
    startTime: row.start_time,
    endTime: row.end_time,
    city: row.city,
    country: row.country,
    format: normalizeEventFormat(row.format),
    ...(row.self_paced ? { selfPaced: true } : {}),
    imageUrl: row.image_url,
    lat: row.lat,
    lng: row.lng,
    discipline: row.discipline ?? [],
    features: sanitizeFeatures(row.features, row.type) ?? [],
    language: row.language ?? [],
    level: normalizeLevel(row.level),
    cancelled: row.cancelled,
    availability: normalizeAvailability(row.availability),
    // Only when the query embedded event_series(series_type), i.e. the list queries below.
    recurringSeriesId: row.event_series?.series_type === "recurring" ? row.series_id ?? null : null,
    classSeries: isClassSeries({ type: row.type, startDate: row.start_date, endDate: row.end_date })
      ? summarizeClassSeries(
          { startDate: row.start_date, endDate: row.end_date },
          normalizeSegments(row.segments)?.items,
        )
      : null,
  };
}

// Columns for the two upcoming-event list queries. event_series is embedded for its type: only
// `recurring` series collapse in lists (I-171), sequential ones list part by part. `segments` is
// read for class series (DEC-8): mapEventRow() reduces it to a small summary, so the full
// program never reaches the client (~25 KB across all upcoming events, 2026-10-17).
const EVENT_LIST_COLUMNS =
  "id, short_id, title, description, type, start_date, end_date, start_time, end_time, city, country, format, self_paced, image_url, lat, lng, discipline, features, language, level, cancelled, availability, segments, series_id, event_series(series_type)";

export const LINK_CANONICAL_ORDER: Record<string, number> = {
  // Event link order (unchanged from original)
  website: 0, registration: 1, info_pack: 2, schedule: 3,
  facebook_event: 4, video: 5, telegram: 6, whatsapp: 7,
  instagram: 8, youtube: 9, other: 10,
  // Social page variants — facebook profile/group sorts near instagram, not with facebook_event
  facebook: 8, facebook_page: 8, facebook_group: 8,
  telegram_group: 6, telegram_channel: 6,
  whatsapp_channel: 7,
  newsletter: 11, calendar: 12,
  // legacy aliases
  info: 2, program: 3,
};

export function linkSortKey(type: string): number {
  return LINK_CANONICAL_ORDER[type] ?? 14;
}

export function normalizeLinkItems(payload: unknown): LinkItem[] {
  const rawItems =
    typeof payload === "object" && payload && "items" in payload
      ? (payload as { items?: unknown[] }).items
      : [];

  if (!Array.isArray(rawItems)) {
    return [];
  }

  return rawItems
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }
      const typed = item as { type?: unknown; url?: unknown; label?: unknown };
      const type = typeof typed.type === "string" ? typed.type : "website";
      const rawUrl = typeof typed.url === "string" ? typed.url : "";
      const label = typeof typed.label === "string" ? typed.label : undefined;
      // I-165: never hand an unchecked scheme to an href. Enforced on read as well as on write
      // (parseLinkItems), so rows already in the DB and any future write path that skips
      // parseLinkItems are both covered.
      const url = safeExternalUrl(rawUrl);
      if (!url) {
        if (rawUrl) {
          // Redact anything that looks like an address before logging: a bare email in `links` is
          // one of the things that lands here (see BARE_EMAIL in lib/organizer-events.ts), and
          // writing it to the runtime log would undercut the point of keeping emails gated.
          console.warn(
            `[links] dropped unsafe or unparseable URL (type=${type}): ` +
              rawUrl.replace(/[^\s@]+@[^\s@]+/g, "<redacted-email>").slice(0, 120),
          );
        }
        return null;
      }
      return { type, url, ...(label ? { label } : {}) };
    })
    .filter((item): item is LinkItem => Boolean(item))
    .sort((a, b) => linkSortKey(a.type) - linkSortKey(b.type));
}

function normalizePriceNotes(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const { notes, note } = payload as { notes?: unknown; note?: unknown };
  const text = typeof notes === "string" ? notes : typeof note === "string" ? note : "";
  return text.trim() || null;
}

function normalizePriceItems(payload: unknown): PriceItem[] {
  const rawItems =
    typeof payload === "object" && payload && "items" in payload
      ? (payload as { items?: unknown[] }).items
      : [];

  if (!Array.isArray(rawItems)) {
    return [];
  }

  const items: Array<PriceItem | null> = rawItems.map((item) => {
    if (!item || typeof item !== "object") {
      return null;
    }
    const typed = item as { amount?: unknown; currency?: unknown; description?: unknown; valid_from?: unknown; valid_through?: unknown };
    const validFrom = normalizePriceDate(typed.valid_from);
    const validThrough = normalizePriceDate(typed.valid_through);
    return {
      amount: typeof typed.amount === "number" ? typed.amount : null,
      currency: typeof typed.currency === "string" ? typed.currency : "EUR",
      description: typeof typed.description === "string" ? typed.description : undefined,
      ...(validFrom && { validFrom }),
      ...(validThrough && { validThrough }),
    };
  });

  return items.filter((item): item is PriceItem => item !== null);
}

function normalizeSegments(payload: unknown): SegmentsData | null {
  if (typeof payload !== "object" || !payload || !("items" in payload)) {
    return null;
  }

  const rawItems = (payload as { items?: unknown[] }).items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return null;
  }

  const items = rawItems
    .map((item): SegmentItem | null => {
      if (!item || typeof item !== "object") {
        return null;
      }
      const typed = item as {
        title?: unknown;
        start_date?: unknown;
        end_date?: unknown;
        start_time?: unknown;
        end_time?: unknown;
        teachers?: unknown;
        description?: unknown;
        cancelled?: unknown;
      };

      if (typeof typed.title !== "string" || !typed.title) {
        return null;
      }

      return {
        title: typed.title,
        startDate: typeof typed.start_date === "string" ? typed.start_date : undefined,
        endDate: typeof typed.end_date === "string" ? typed.end_date : undefined,
        startTime: typeof typed.start_time === "string" ? typed.start_time : undefined,
        endTime: typeof typed.end_time === "string" ? typed.end_time : undefined,
        teachers: Array.isArray(typed.teachers)
          ? typed.teachers.filter((t): t is string => typeof t === "string")
          : undefined,
        description: typeof typed.description === "string" ? typed.description : undefined,
        cancelled: typed.cancelled === true ? true : undefined,
      };
    })
    .filter((item): item is SegmentItem => item !== null);

  if (items.length === 0) return null;
  return { items };
}

function normalizePeopleFlat(rows: SupabaseProfileJoinFlat[] | null | undefined) {
  const items: Array<{ name: string; role: string | null; slug: string | null } | null> = (
    rows ?? []
  ).map((row) => {
    const name = row.name?.trim();
    if (!name) {
      return null;
    }
    return {
      name,
      role: row.role ?? null,
      // Name stays visible either way (it's the event's own historical record — who
      // actually taught/organized it), but only link to a profile page that actually
      // exists publicly. Shadow (never claimed) and deactivated (self-hidden) profiles
      // show as plain text, same treatment for both.
      slug: row.visibility === "public" ? row.slug ?? null : null,
    };
  });

  return items.filter(
    (item): item is { name: string; role: string | null; slug: string | null } => item !== null,
  );
}

// I-175: the upcoming-events snapshot, cached and tagged `events` (lib/cache-tags.ts). `today` is
// part of the cache key, so the daily rollover needs no invalidation. Every MCP search_events call
// used to reload all of these rows with descriptions (the 2026-10-19 sweep: 805 searches, roughly
// 0.3-0.5 GB of Supabase egress in an hour); now it filters this in memory. Throws on a query
// error so a failure is not cached, same as lib/og-image.ts.
const loadUpcomingEvents = unstable_cache(
  async (today: string): Promise<EventListItem[]> => {
    // Static (cookie-free) client: this is a public, single-purpose homepage
    // query with no auth-dependent RLS branch, and calling next/headers'
    // cookies() (via the default createClient()) would force this route to
    // render dynamically on every request, defeating the page's `revalidate`.
    const supabase = createStaticClient();
    // Paged: the API returns at most 1000 rows per request, and repeating jams add many dates at
    // once (557 upcoming on 2026-12-29). `id` keeps the order stable across pages.
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("events")
        .select(EVENT_LIST_COLUMNS)
        .eq("status", "published")
        .gte("end_date", today)
        .or(upcomingClassSeriesFilter(today))
        .order("start_date", { ascending: true })
        .order("id")
        .range(from, to),
    );

    if (error) throw new Error(error.message);

    // Every instance of a recurring series is returned, not collapsed: the homepage filters by
    // month on the client and collapses after that (collapseRecurringSeries), and the MCP tool
    // and the crawlable index want every date.
    return ((data ?? []) as unknown as SupabaseEventRow[]).map(mapEventRow);
  },
  ["upcoming-events-v2"],
  { tags: [CACHE_TAGS.events], revalidate: SNAPSHOT_REVALIDATE_SECONDS },
);

export async function getUpcomingEvents(today: string): Promise<{ events: EventListItem[]; error: string | null }> {
  if (!hasSupabaseEnv()) {
    return {
      events: [],
      error: "Supabase environment variables are missing, so the public calendar cannot load yet.",
    };
  }

  try {
    return { events: await loadUpcomingEvents(today), error: null };
  } catch (error) {
    return {
      events: [],
      error:
        error instanceof Error
          ? `Could not load public events: ${error.message}`
          : "Could not load public events.",
    };
  }
}

// I-141: the MCP server's search over a date window that reaches into the past ("when did X
// happen last spring"). Upcoming-only search stays on getUpcomingEvents(); this one also returns
// archived events, with the same public-visibility rule as getVenueEvents (published, or archived
// and not hidden). Window semantics: the event is still running on or after `from`, and starts on
// or before `to`.
//
// I-175: cached per window (from, to are the cache key), tagged `events` like the upcoming list.
const loadPublicEventsInRange = unstable_cache(
  async (from: string, to: string | null): Promise<Array<EventListItem & { isPast: boolean }>> => {
    const supabase = createStaticClient();
    // Paged: a wide window (a year back already matches 1040 rows) passes the API's 1000-row cap.
    const { data, error } = await fetchAllRows((rangeFrom, rangeTo) => {
      let query = supabase
        .from("events")
        .select(`${EVENT_LIST_COLUMNS}, status`)
        .in("status", ["published", "archived"])
        .eq("hide", false)
        .gte("end_date", from)
        .order("start_date", { ascending: true })
        .order("id");
      if (to) query = query.lte("start_date", to);
      return query.range(rangeFrom, rangeTo);
    });
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as Array<SupabaseEventRow & { status: string }>).map((row) => ({
      ...mapEventRow(row),
      isPast: row.status === "archived",
    }));
  },
  ["public-events-in-range-v2"],
  { tags: [CACHE_TAGS.events], revalidate: SNAPSHOT_REVALIDATE_SECONDS },
);

export async function getPublicEventsInRange(
  from: string,
  to: string | null,
): Promise<{ events: Array<EventListItem & { isPast: boolean }>; error: string | null }> {
  if (!hasSupabaseEnv()) {
    return { events: [], error: "Supabase environment variables are missing." };
  }

  try {
    return { events: await loadPublicEventsInRange(from, to), error: null };
  } catch (error) {
    return {
      events: [],
      error: `Could not load events: ${error instanceof Error ? error.message : "unknown error"}`,
    };
  }
}

// I-167: one row per type-listing page (/festivals, /workshops, /retreats, /intensives,
// /long-jams). Deliberately its own query rather than a client-side filter of
// getUpcomingEvents()'s payload — that's exactly the pattern the homepage's `?type=` filter is
// excluded from search indexing for (filters live in client state, not in what got fetched), and
// these pages exist specifically to be crawlable.
export async function getEventsByType(types: string[], today: string): Promise<{ events: EventListItem[]; error: string | null }> {
  if (!hasSupabaseEnv()) {
    return {
      events: [],
      error: "Supabase environment variables are missing, so this listing cannot load yet.",
    };
  }

  try {
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("events")
      .select(EVENT_LIST_COLUMNS)
      .eq("status", "published")
      .in("type", types)
      .contains("discipline", ["contact_improvisation"])
      // I-191: type pages are about travelling somewhere; online programs have their own page.
      .neq("format", "online")
      .gte("end_date", today)
      .or(upcomingClassSeriesFilter(today))
      .order("start_date", { ascending: true });

    if (error) {
      return { events: [], error: `Could not load ${types.join("/")} events: ${error.message}` };
    }

    // Recurring series (e.g. a bimonthly retreat with 7 upcoming dates) show once, at their next
    // date, so one series doesn't dominate a listing meant to show variety. Until I-171 this
    // collapsed every series, which hid the distinct weekends of sequential programmes.
    const events = collapseRecurringSeries(((data ?? []) as unknown as SupabaseEventRow[]).map(mapEventRow));

    return { events, error: null };
  } catch (error) {
    return {
      events: [],
      error:
        error instanceof Error
          ? `Could not load ${types.join("/")} events: ${error.message}`
          : `Could not load ${types.join("/")} events.`,
    };
  }
}

// I-162 follow-up: the /water-dance page. Three strands in one list: the `water_dance` and
// `aquatic_bodywork` practices, and CI events with water sessions (`water_practice` feature).
// The class-series rule is applied after the query because PostgREST takes only one `or` here.
export const WATER_FEATURE = "water_practice";

export async function getWaterEvents(today: string): Promise<{ events: EventListItem[]; error: string | null }> {
  if (!hasSupabaseEnv()) {
    return { events: [], error: "Supabase environment variables are missing, so this listing cannot load yet." };
  }

  try {
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("events")
      .select(EVENT_LIST_COLUMNS)
      .eq("status", "published")
      .neq("format", "online")
      .gte("end_date", today)
      .or(`discipline.ov.{${WATER_PRACTICES.join(",")}},features.cs.{${WATER_FEATURE}}`)
      .order("start_date", { ascending: true });

    if (error) return { events: [], error: `Could not load water events: ${error.message}` };

    const rows = ((data ?? []) as unknown as SupabaseEventRow[]).filter(
      (row) => row.type !== "class" || row.start_date >= today,
    );
    return { events: collapseRecurringSeries(rows.map(mapEventRow)), error: null };
  } catch (error) {
    return {
      events: [],
      error: error instanceof Error ? `Could not load water events: ${error.message}` : "Could not load water events.",
    };
  }
}

// I-197: the practice pages (lib/practice-pages.ts), one `discipline` tag each.
export async function getPracticeEvents(
  practice: string,
  today: string,
): Promise<{ events: EventListItem[]; error: string | null }> {
  if (!hasSupabaseEnv()) {
    return { events: [], error: "Supabase environment variables are missing, so this listing cannot load yet." };
  }

  try {
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("events")
      .select(EVENT_LIST_COLUMNS)
      .eq("status", "published")
      .contains("discipline", [practice])
      .neq("format", "online")
      .gte("end_date", today)
      .or(upcomingClassSeriesFilter(today))
      .order("start_date", { ascending: true });

    if (error) return { events: [], error: `Could not load events: ${error.message}` };

    return {
      events: collapseRecurringSeries(((data ?? []) as unknown as SupabaseEventRow[]).map(mapEventRow)),
      error: null,
    };
  } catch (error) {
    return {
      events: [],
      error: error instanceof Error ? `Could not load events: ${error.message}` : "Could not load events.",
    };
  }
}

// I-191: the /online page. Every published online program that hasn't ended, any practice (the
// page labels each card's practices). Expired free listings never reach this: the daily job sets
// hide = true once listed_until passes, and RLS drops hidden rows. Recurring series collapse like
// on the type pages.
export async function getOnlineEvents(today: string): Promise<{ events: EventListItem[]; error: string | null }> {
  if (!hasSupabaseEnv()) {
    return { events: [], error: "Supabase environment variables are missing, so this listing cannot load yet." };
  }

  try {
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("events")
      .select(EVENT_LIST_COLUMNS)
      .eq("status", "published")
      .eq("format", "online")
      .gte("end_date", today)
      .order("start_date", { ascending: true });

    if (error) return { events: [], error: `Could not load online events: ${error.message}` };

    // Programs with dates first, by start date; self-paced courses (no dates) after them.
    const events = collapseRecurringSeries(((data ?? []) as unknown as SupabaseEventRow[]).map(mapEventRow));
    return {
      events: [...events.filter((e) => !e.selfPaced), ...events.filter((e) => e.selfPaced)],
      error: null,
    };
  } catch (error) {
    return {
      events: [],
      error: error instanceof Error ? `Could not load online events: ${error.message}` : "Could not load online events.",
    };
  }
}

function getTimezoneOffset(timezone: string, date: Date) {
  try {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: timezone,
      timeZoneName: "longOffset",
    }).formatToParts(date);
    const offset = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    // offset is something like "GMT+02:00" or "GMT-05:00" or "GMT"
    if (offset === "GMT") return "+00:00";
    return offset.replace("GMT", "");
  } catch {
    return "+00:00";
  }
}

const EVENT_DETAIL_COLUMNS =
  "id, short_id, title, description, type, start_date, end_date, start_time, end_time, timezone, city, country, format, listed_until, self_paced, cancelled, cancelled_text, availability, image_url, image_credit, links, price, segments, venue_id, address, has_email, has_phone_contacts, series_id, series_order, status, level, language, discipline, features, accommodation_type, event_series(title, series_type)";

// Shared by the public event page (RLS-gated client, RPC-scoped credits) and the admin
// pending-event preview (service-role client, direct table reads) — same output shape either
// way so the preview is a faithful "what this will look like once published," not a
// hand-maintained second rendering of the same data (I-147).
async function buildEventDetail(
  eventRow: Record<string, unknown>,
  supabase: SupabaseClient,
  creditedPeopleOverride?: Array<SupabaseProfileJoinFlat & { kind: "teacher" | "organizer" }>,
): Promise<EventDetail> {
  const row = eventRow as unknown as SupabaseEventRow & {
    id: string;
    series_id: string | null;
    venue_id: string | null;
    status: string;
    event_series: { title?: string; series_type?: string } | { title?: string; series_type?: string }[] | null;
  };

  const base = mapEventRow(eventRow as unknown as SupabaseEventRow);

  const series = Array.isArray(row.event_series) ? row.event_series[0] : row.event_series;
  const seriesType = series?.series_type ?? null;

  let seriesSiblings: SeriesSibling[] = [];
  if (row.series_id) {
    const { data: siblingsData, error: siblingsError } = await supabase
      .from("events")
      .select("id, short_id, title, type, start_date, end_date, series_order, cancelled, availability, city, country")
      .eq("series_id", row.series_id)
      // A past edition stays worth linking; past dates and parts of other series do not.
      .in("status", isEditionsSeries(seriesType) ? ["published", "archived"] : ["published"])
      // series_order is NULL for recurring series by design (D-02: interchangeable instances have
      // no position), so ordering by it alone leaves those siblings in arbitrary order. Nulls last,
      // then chronological, which keeps sequential series numbered and gives recurring ones dates.
      .order("series_order", { ascending: true, nullsFirst: false })
      .order("start_date", { ascending: true });

    if (siblingsError) throw new Error(siblingsError.message);
    if (siblingsData) {
      seriesSiblings = siblingsData.map((sib) => ({
        id: sib.id,
        shortId: sib.short_id,
        slug: `${sib.short_id}-${slugify(sib.title)}`,
        title: sib.title,
        type: sib.type,
        startDate: sib.start_date,
        endDate: sib.end_date,
        seriesOrder: sib.series_order,
        cancelled: Boolean(sib.cancelled),
        availability: normalizeAvailability(sib.availability),
        city: sib.city,
        country: sib.country,
      }));
    }
  }

  // The event's teacher/organizer credit is public historical record (who actually
  // taught/organized it), so the name should still show even for a shadow/deactivated profile
  // — normalizePeople below is what decides whether it's also a clickable link, same gating
  // pattern as venueSlug just below. get_event_credited_people is a SECURITY DEFINER RPC scoped
  // to exactly (kind, role, name, slug, visibility) for credits on publicly-visible events —
  // deliberately not a blanket admin-client/RLS bypass, which would leak the full profile row
  // (bio, city, country, socials...) for a profile that chose to deactivate itself. A pending
  // event isn't publicly-visible yet, so the RPC would return nothing for it — the admin
  // preview path passes creditedPeopleOverride (fetched directly, service-role) instead.
  // No RPC needed here (unlike creditedPeople above) — event_organizers and communities both
  // already have public SELECT policies, and a community row carries no PII to protect.
  const [creditedPeopleResponse, venueResponse, organizingCommunitiesResponse] = await Promise.all([
    creditedPeopleOverride
      ? Promise.resolve({ data: creditedPeopleOverride, error: null })
      : supabase.rpc("get_event_credited_people", { p_event_id: row.id }),
    row.venue_id
      ? supabase.from("venues").select("name, address, slug, visibility").eq("id", row.venue_id).single()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("event_organizers")
      .select("community:community_id ( slug, name, type, city, description, deleted_at )")
      .eq("event_id", row.id)
      .not("community_id", "is", null),
  ]);

  // The public event page caches this result (I-175), so a failed lookup throws rather than
  // rendering the event without its teachers, venue or communities for a day. PGRST116 is
  // .single() finding no venue row, which is just "no venue".
  if (creditedPeopleResponse.error) throw new Error(creditedPeopleResponse.error.message);
  if (venueResponse.error && venueResponse.error.code !== "PGRST116") throw new Error(venueResponse.error.message);
  if (organizingCommunitiesResponse.error) throw new Error(organizingCommunitiesResponse.error.message);

  const linkItems = normalizeLinkItems(row.links);
  const venueData = venueResponse.data as { name?: string; address?: string; slug?: string; visibility?: string } | null;
  const creditedPeople = (creditedPeopleResponse.data ?? []) as Array<
    SupabaseProfileJoinFlat & { kind: "teacher" | "organizer" }
  >;
  type OrganizingCommunityRowShape = { slug: string; name: string; type: string | null; city: string | null; description: string | null; deleted_at: string | null };
  type OrganizingCommunityRow = { community: OrganizingCommunityRowShape | OrganizingCommunityRowShape[] | null };
  const organizingCommunities = ((organizingCommunitiesResponse.data ?? []) as OrganizingCommunityRow[])
    .map((r) => (Array.isArray(r.community) ? r.community[0] : r.community))
    .filter((c): c is OrganizingCommunityRowShape => Boolean(c) && !c!.deleted_at)
    .map(({ slug, name, type, city, description }) => ({ slug, name, type, city, description }));
  return {
    ...base,
    startTime: row.start_time,
    endTime: row.end_time,
    timezone: row.timezone,
    cancelledText: row.cancelled_text,
    linkItems,
    priceItems: normalizePriceItems(row.price),
    priceNotes: normalizePriceNotes(row.price),
    segments: normalizeSegments(row.segments),
    teachers: normalizePeopleFlat(creditedPeople.filter((p) => p.kind === "teacher")),
    organizers: normalizePeopleFlat(creditedPeople.filter((p) => p.kind === "organizer")),
    organizingCommunities,
    hasUnclaimedOrganizer:
      creditedPeople.filter((p) => p.kind === "organizer").length === 0 ||
      creditedPeople.some((p) => p.kind === "organizer" && !p.is_claimed),
    hasNoOrganizer: creditedPeople.filter((p) => p.kind === "organizer").length === 0,
    venueName: venueData?.name ?? row.address?.venue_name ?? null,
    // Without a linked venue the event's own street address is the only one there is; it was
    // stored but never shown until I-181.
    venueAddress: venueData?.address ?? row.address?.full ?? row.address?.text ?? null,
    venueSlug: venueData?.visibility === "public" ? (venueData.slug ?? null) : null,
    hasEmail: Boolean(row.has_email),
    hasPhoneContacts: Boolean(row.has_phone_contacts),
    contactEmail: null,
    contactPhones: [],
    level: row.level ?? null,
    language: row.language ?? [],
    features: sanitizeFeatures(row.features, row.type) ?? [],
    accommodationType: sanitizeAccommodation(row.accommodation_type, row.features) ?? [],
    primaryRegistrationUrl:
      linkItems.find((item) => item.type === "registration")?.url ?? linkItems[0]?.url ?? null,
    startDateIso: `${row.start_date}T${row.start_time ?? "00:00:00"}${getTimezoneOffset(
      row.timezone,
      new Date(`${row.start_date}T${row.start_time ?? "00:00:00"}`),
    )}`,
    endDateIso: `${row.end_date}T${row.end_time ?? "23:59:00"}${getTimezoneOffset(
      row.timezone,
      new Date(`${row.end_date}T${row.end_time ?? "23:59:00"}`),
    )}`,
    seriesName: series?.title ?? null,
    seriesType,
    seriesSiblings,
    imageCredit: row.image_credit ?? null,
    isPast: row.status === "archived",
  };
}

export async function getEventBySlug(shortId: string): Promise<EventDetail | null> {
  if (!hasSupabaseEnv()) {
    return null;
  }

  // I-175 step 4: cached per event, tagged event:<shortId>, shared by the event page and the MCP
  // get_event tool. The revalidate webhook invalidates the tag on any write that changes what this
  // returns (the event, its credits, venue, organizing communities, series siblings). A miss is
  // cached too (null), and an INSERT with that short_id clears it. A hand-typed case variant
  // ("cibs" for "CIbs") gets its own entry under its own key, which the webhook does not know
  // about; it only feeds the redirect to the canonical URL, so up to the fallback lifetime of
  // staleness there is harmless.
  return unstable_cache(() => loadEventBySlug(shortId), ["event-detail-v3", shortId], {
    tags: [eventTag(shortId)],
    revalidate: DETAIL_REVALIDATE_SECONDS,
  })();
}

// I-200: for a hidden date of a series, the slug of the series' next public date.
export function getNextSeriesDateSlug(shortId: string): Promise<string | null> {
  return unstable_cache(
    async () => {
      const admin = createAdminClient();
      const { data: hidden, error } = await admin
        .from("events")
        .select("series_id")
        .eq("short_id", shortId)
        .eq("hide", true)
        .in("status", ["published", "archived"])
        .not("series_id", "is", null)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!hidden) return null;
      const { data: next, error: nextError } = await admin
        .from("events")
        .select("short_id, title")
        .eq("series_id", hidden.series_id)
        .eq("status", "published")
        .eq("hide", false)
        .eq("cancelled", false)
        .gte("start_date", new Date().toISOString().slice(0, 10))
        .order("start_date")
        .limit(1)
        .maybeSingle();
      if (nextError) throw new Error(nextError.message);
      return next ? buildEventSlug(next.short_id, next.title) : null;
    },
    ["next-series-date-v1", shortId],
    { tags: [eventTag(shortId)], revalidate: DETAIL_REVALIDATE_SECONDS },
  )();
}

async function loadEventBySlug(shortId: string): Promise<EventDetail | null> {
  // events_select_public RLS covers both 'published' and 'archived' (I-112) -- archived
  // (past) events stay publicly readable so their pages keep working for SEO + history,
  // rendered as "ended"; drafts/pending/rejected stay excluded by RLS regardless of query.
  //
  // Static (cookie-free) client since I-175: the page is cached and shared by everyone, so it
  // must be the signed-out view. It used to be the cookie client, which let an admin or the
  // event's own organizer see a pending or hidden event at its public URL; nothing links there
  // (the dashboard links only published/archived events, admins preview via
  // /admin/events/pending/[id]/preview), and the cookie read kept the route dynamic.
  const supabase = createStaticClient();

  // Exact match first, then a case-insensitive fallback. This used to be a single
  // .ilike(...).maybeSingle(), which is a bug: short_id is case-sensitive base62, so
  // generate_short_id() is free to mint both "CIbs" and "CIBs" as distinct IDs — and it did.
  // ilike then matched both rows, maybeSingle() errors on more than one, and BOTH events 404ed:
  // "Campamento CImbiosis" and the September edition of "CI Basics with Adrian Russi, Bern",
  // the latter while still linked from the homepage and /workshops (found via Ahrefs 2026-09-21,
  // broken since the second ID was minted on 2026-08-28).
  //
  // The fallback keeps the old forgiveness for a hand-typed or lower-cased URL, but only when it
  // resolves unambiguously. A row reached that way has a short_id in different case to the one
  // requested, so the page's slug check permanent-redirects to the canonical URL.
  // Errors throw (I-175): this result is cached, and a transient failure must not be stored as a
  // 404 for a day.
  const exact = await supabase.from("events").select(EVENT_DETAIL_COLUMNS).eq("short_id", shortId).maybeSingle();
  if (exact.error) throw new Error(exact.error.message);
  let eventRow: unknown = exact.data;

  if (!eventRow) {
    const { data: fuzzy, error: fuzzyError } = await supabase
      .from("events")
      .select(EVENT_DETAIL_COLUMNS)
      .ilike("short_id", shortId)
      .limit(2);
    if (fuzzyError) throw new Error(fuzzyError.message);
    if (fuzzy?.length === 1) {
      eventRow = fuzzy[0];
    }
  }

  if (!eventRow) {
    return null;
  }

  return buildEventDetail(eventRow as unknown as Record<string, unknown>, supabase);
}

// Admin-only: same shape as getEventBySlug, but for a pending/rejected event by id, via the
// service-role client (bypasses RLS — safe here since this is only reachable from
// requireAdminUser()-gated routes). Credited people are fetched directly rather than through
// get_event_credited_people, since that RPC only returns rows for published/archived events —
// see buildEventDetail's comment. Built for the I-147 pending-event preview.
export async function getEventDetailForAdmin(eventId: string): Promise<EventDetail | null> {
  const admin = createAdminClient();

  const { data: eventRow } = await admin
    .from("events")
    .select(EVENT_DETAIL_COLUMNS)
    .eq("id", eventId)
    .maybeSingle();

  if (!eventRow) {
    return null;
  }

  const [teachersRes, organizersRes] = await Promise.all([
    admin.from("event_teachers").select("role, profiles(name, slug, visibility, user_id)").eq("event_id", eventId),
    admin.from("event_organizers").select("role, profiles(name, slug, visibility, user_id)").eq("event_id", eventId),
  ]);

  type CreditRow = { role: string | null; profiles: { name: string; slug: string; visibility: string; user_id: string | null } | null };
  const mapCredit = (kind: "teacher" | "organizer") => (r: CreditRow) => ({
    kind,
    role: r.role,
    name: r.profiles?.name ?? null,
    slug: r.profiles?.slug ?? null,
    visibility: r.profiles?.visibility ?? null,
    is_claimed: Boolean(r.profiles?.user_id),
  });
  const creditedPeople = [
    ...((teachersRes.data ?? []) as unknown as CreditRow[]).map(mapCredit("teacher")),
    ...((organizersRes.data ?? []) as unknown as CreditRow[]).map(mapCredit("organizer")),
  ];

  const detail = await buildEventDetail(
    eventRow as unknown as Record<string, unknown>,
    admin,
    creditedPeople as never,
  );

  // I-165 F3: the I-147 admin preview is the one screen allowed to render the address as
  // plain text, so it is the one caller that reads it back out of entity_emails.
  // buildEventDetail hands every other path contactEmail: null, and those go through the
  // Turnstile-gated reveal instead. The phone numbers follow the same rule.
  const [contactEmail, contactPhones] = await Promise.all([
    getEntityEmail("event", eventId),
    getEntityPhoneContacts("event", eventId),
  ]);
  return { ...detail, contactEmail, contactPhones };
}

export function parseEventSlug(value: string) {
  const shortId = value.split("-")[0];
  if (!shortId) return null;
  return { shortId };
}

// Canonical event slug from its short_id + title. `getEventBySlug` resolves by the
// short_id prefix, so the title portion is cosmetic — but keep this the single source
// of truth so dashboard/edit links match public links.
export function buildEventSlug(shortId: string, title: string) {
  return `${shortId}-${slugify(title)}`;
}

// All discipline values currently in use, for the organizer submission form's practice
// picker — deliberately checkbox-only (no free text) so the taxonomy only grows through
// admin/addevent-vetted additions, not organizer-invented categories. contact_improvisation
// is always included even if (hypothetically) no event had it, since it's the default.
export async function getKnownDisciplines(): Promise<string[]> {
  try {
    // Regular client, not admin: discipline tags aren't sensitive, only event visibility needs
    // gating, and events_select_public RLS already restricts this to public
    // (hide=false, status published/archived) rows — same condition, no bypass needed.
    const supabase = await createClient();
    // Paged: over the API's 1000-row cap since 2026-12 (I-150).
    const { data } = await fetchAllRows((from, to) =>
      supabase.from("events").select("discipline").not("discipline", "is", null).order("id").range(from, to),
    );
    const all = new Set<string>(["contact_improvisation"]);
    for (const row of data ?? []) {
      for (const d of (row.discipline as string[] | null) ?? []) all.add(d);
    }
    const rest = Array.from(all)
      .filter((d) => d !== "contact_improvisation")
      .sort((a, b) => disciplineLabel(a).localeCompare(disciplineLabel(b)));
    return ["contact_improvisation", ...rest];
  } catch {
    return ["contact_improvisation"];
  }
}

export function getLevelLabel(level: string): string {
  const labels: Record<string, string> = {
    all_levels: "All levels",
    beginner: "Beginner",
    intermediate: "Intermediate",
    advanced: "Advanced",
    mixed: "Mixed levels",
  };
  return labels[level] ?? level;
}

export { getLanguageLabel } from "@/lib/language-label";

export function getLinkLabel(type: string, label?: string) {
  if (label) return label;
  const labels: Record<string, string> = {
    website: "Website",
    email: "Email",
    registration: "Registration",
    info_pack: "Info pack",
    schedule: "Schedule",
    facebook: "Facebook",
    facebook_event: "Facebook event",
    facebook_page: "Facebook Page",
    facebook_group: "Facebook Group",
    video: "Video",
    telegram: "Telegram",
    telegram_group: "Telegram Group",
    telegram_channel: "Telegram Channel",
    whatsapp: "WhatsApp",
    whatsapp_channel: "WhatsApp Channel",
    instagram: "Instagram",
    youtube: "YouTube",
    newsletter: "Newsletter",
    calendar: "Calendar",
    other: "Open link",
    // legacy — kept for any missed renames
    info: "Info pack",
    program: "Schedule",
  };
  return labels[type] ?? "Open link";
}

// Shared by generateMetadata (page <meta> description) and EventDetailView (JSON-LD
// description) — both want plain text, not raw markdown syntax.
export function stripMarkdown(text: string) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // Replace links [text](url) with 'text'
    .replace(/[#*`_~]/g, "") // Remove basic markdown characters
    .replace(/\n+/g, " ") // Replace newlines with spaces
    .trim();
}

export function formatTimeRange(
  event: Pick<EventDetail, "startTime" | "endTime" | "timezone" | "startDate" | "endDate"> &
    Partial<Pick<EventDetail, "classSeries">>,
) {
  if (!event.startTime && !event.endTime) {
    return event.timezone;
  }

  const start = event.startTime ? event.startTime.slice(0, 5) : "TBA";
  const end = event.endTime ? event.endTime.slice(0, 5) : "TBA";
  // Bug fixed 2026-09-19: this used to branch on startTime !== endTime, which is true for the
  // ordinary single-day case (e.g. 10:00-17:00) — so every single-day event with a distinct end
  // time got the multi-day "first day / last day" phrasing. The phrasing is only meaningful when
  // the event actually spans more than one date.
  // A class series (I-171 DEC-8) spans weeks, but these are the times of each session.
  if (event.startTime && event.endTime && event.startDate !== event.endDate && !event.classSeries) {
    return `Starts ${start} first day · ends ${end} last day (${event.timezone})`;
  }
  return `${start}${event.endTime ? ` - ${end}` : ""} (${event.timezone})`;
}

export function formatPriceLabel(item: PriceItem) {
  if (typeof item.amount !== "number") {
    return item.currency;
  }

  const normalizedAmount = item.amount / 100;
  // Intl.NumberFormat throws on a non-ISO-4217 currency string (found live: "Pound",
  // "pounds" from the self-service form's free-text field, which crashed the whole event
  // page's render, not just the price line) — fall back to a plain "123 CODE" label rather
  // than letting one bad event take down its page.
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: item.currency,
      maximumFractionDigits: normalizedAmount % 1 === 0 ? 0 : 2,
    }).format(normalizedAmount);
  } catch {
    return `${normalizedAmount} ${item.currency}`;
  }
}

export function getOgImageStyle(type: string) {
  return `${mapAccent(type)} bg-cover bg-center`;
}

export async function getAllPublishedEventSlugs(): Promise<string[]> {
  if (!hasSupabaseEnv()) {
    return [];
  }

  try {
    const supabase = await createClient();
    const today = new Date().toISOString().split("T")[0];
    const { data, error } = await supabase
      .from("events")
      .select("short_id, title")
      .eq("status", "published")
      .gte("end_date", today);

    if (error || !data) {
      return [];
    }

    return data.map((row: { short_id: string; title: string }) =>
      `${row.short_id}-${slugify(row.title)}`
    );
  } catch {
    return [];
  }
}
