// I-141 Stage B0: an assistant shares an event into the review queue.
//
// The website's "share an event" rules, for a signed-in user (submitEventStep1 in
// app/events/actions.ts): always pending, a daily cap, no owner, and an event_submissions row that
// records who sent it, the source link and the assistant's notes for the reviewer. The submitter
// is a sharer (roles: []), never the event's organizer, and forcePending keeps it unpublished
// whoever is signed in (spec principle 7). Organizer ownership through an assistant is Stage C.
//
// check_listed is anonymous (read-only); submit_event is in SIGN_IN_TOOLS (lib/mcp/auth.ts).
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { isAdminEmail } from "@/lib/admin-emails";
import { EVENT_TYPE_OPTIONS, LINK_TYPE_OPTIONS } from "@/lib/admin-events";
import { EVENT_FEATURES } from "@/lib/event-features";
import { findListedEvents, guessLinkType, insertSubmittedEvent } from "@/lib/event-submit";
import { mcpUser } from "@/lib/mcp/auth";
import { json, siteUrl, toolError } from "@/lib/mcp/tools";
import { createEmptyOrganizerEventFormData, LEVEL_OPTIONS, validateOrganizerEvent, type OrganizerEventFormData } from "@/lib/organizer-events";
import { SELF_SELECTABLE_PRACTICES } from "@/lib/practices";
import { getTeacherBySlug } from "@/lib/teachers";
import { getVenueBySlug } from "@/lib/venues";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeExternalUrl } from "@/lib/url-safety";

// Same cap as a signed-in account on the website (SIGNED_IN_EVENTS_PER_DAY there), raised for
// research batches: an assistant sends many at once. Admins and trusted profiles are exempt.
const AGENT_EVENTS_PER_DAY = 25;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");
const TIME = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM, 24-hour.");
const FEATURE_SLUGS = EVENT_FEATURES.map((f) => f.slug) as [string, ...string[]];

const checkListedInput = z.object({
  title: z.string().min(2).max(200).describe("Event title as the organizer writes it."),
  start_date: DATE.describe("First day, YYYY-MM-DD."),
  source_url: z.string().max(500).optional().describe("The event's own page, Facebook event or post."),
});

const submitInput = z.object({
  source_url: z.string().min(8).max(500).describe("Where the event is announced: its website, Facebook event or a public post. Required; it becomes the event's first link and is what the reviewer checks."),
  title: z.string().min(2).max(200).describe("Short title as the organizer uses it, e.g. 'Contact Festival Freiburg'. No dates or city in the title."),
  type: z.enum(EVENT_TYPE_OPTIONS as unknown as [string, ...string[]]).describe("Event type. festival = multi-day gathering; workshop = teacher-led course, often a weekend; intensive = several full days of training; retreat = residential, often rural; long_jam = extended open practice; jam/class = a single session."),
  start_date: DATE,
  end_date: DATE.optional().describe("Last day. Omit for a one-day event."),
  start_time: TIME.optional().describe("Start time on the first day, local time."),
  end_time: TIME.optional().describe("End time on the last day, local time."),
  format: z.enum(["in_person", "online"]).default("in_person"),
  timezone: z.string().max(60).optional().describe("IANA timezone, required for online events (e.g. Europe/Berlin). In-person events get it from the place."),
  city: z.string().max(120).optional().describe("Required for in-person events."),
  country: z.string().max(60).optional().describe('ISO code ("DE") or English name. Required for in-person events.'),
  venue_slug: z.string().max(200).optional().describe("The venue's slug from search_venues (e.g. 'dock-11-berlin'), if the place is listed. Preferred over venue_name."),
  venue_name: z.string().max(150).optional().describe("Name of the place, if it is not listed."),
  venue_address: z.string().max(300).optional().describe("Street address of the place, if known."),
  practices: z.array(z.enum(SELF_SELECTABLE_PRACTICES)).min(1).max(3).default(["contact_improvisation"]).describe("Up to 3. contact_improvisation unless the event is clearly another practice."),
  description: z.string().max(5000).optional().describe("In English, in your own words from the source. Translate if the source is in another language. No invented details."),
  prices: z
    .array(
      z.object({
        amount: z.number().nonnegative().describe("In normal units, e.g. 350 for 350 EUR."),
        currency: z.string().length(3).describe("ISO currency code, e.g. EUR."),
        description: z.string().max(120).optional().describe("What this price is for, e.g. 'early bird until 1 May', 'shared room'."),
      }),
    )
    .max(12)
    .optional()
    .describe("Only prices the source states. Omit if none are published."),
  price_notes: z.string().max(500).optional(),
  links: z
    .array(z.object({ type: z.enum(LINK_TYPE_OPTIONS), url: z.string().max(500) }))
    .max(8)
    .optional()
    .describe("Further links besides source_url, e.g. the registration form (type registration)."),
  features: z.array(z.enum(FEATURE_SLUGS)).max(15).optional().describe("Only features the source clearly states."),
  level: z.enum(LEVEL_OPTIONS.filter(Boolean) as unknown as [string, ...string[]]).optional(),
  languages: z.array(z.string().regex(/^[a-z]{2}$/)).max(6).optional().describe("ISO 639-1 codes of the teaching languages, e.g. ['en', 'de']."),
  image_url: z.string().max(1000).optional().describe("Direct link to the event's flyer or photo, if it has one. Never a portrait found elsewhere."),
  teacher_slugs: z.array(z.string().max(200)).max(30).optional().describe("Slugs from search_teachers (e.g. 'charlie-morrissey') for teachers already listed. Teachers not listed go in notes, by name."),
  notes: z.string().max(3000).optional().describe("For the reviewer: anything uncertain, teachers not yet listed, why you think it is not a duplicate."),
  idempotency_key: z.string().min(8).max(100).describe("A unique id you generate per event, e.g. a UUID. Send the same key again if you retry, so the event is not saved twice."),
  confirm_not_duplicate: z.boolean().optional().describe("Set true only after submit_event reported possible duplicates and you checked they are different events."),
});

type SubmitInput = z.infer<typeof submitInput>;

function toFormData(
  input: SubmitInput,
  sourceUrl: string,
  extraLinks: Array<{ type: string; url: string }>,
  venueId: string | null,
  teacherIds: string[],
): OrganizerEventFormData {
  const online = input.format === "online";
  return {
    ...createEmptyOrganizerEventFormData(),
    title: input.title.trim(),
    type: input.type,
    startDate: input.start_date,
    endDate: input.end_date || input.start_date,
    startTime: input.start_time ?? "",
    endTime: input.end_time ?? "",
    format: online ? "online" : "in_person",
    timezone: online ? (input.timezone ?? "") : "",
    city: online ? "" : (input.city ?? "").trim(),
    country: online ? "" : (input.country ?? "").trim(),
    venueId: online ? null : venueId,
    venueName: online ? "" : (input.venue_name ?? "").trim(),
    venueAddress: online ? "" : (input.venue_address ?? "").trim(),
    description: (input.description ?? "").trim(),
    imageUrl: input.image_url ? (safeExternalUrl(input.image_url) ?? "") : "",
    level: input.level ?? "",
    languages: [],
    languagesOther: (input.languages ?? []).join(","),
    features: input.features ?? [],
    discipline: input.practices,
    priceItems: (input.prices ?? []).map((p) => ({
      amount: String(p.amount),
      currency: p.currency.toUpperCase(),
      description: p.description ?? "",
    })),
    priceNotes: input.price_notes ?? "",
    linkItems: [{ type: guessLinkType(sourceUrl), url: sourceUrl }, ...extraLinks],
    teachers: teacherIds.map((id) => ({ profileId: id, name: "", role: "teacher" })),
  };
}

export function registerSubmitTools(server: McpServer) {
  server.registerTool(
    "check_listed",
    {
      title: "Check whether an event is already listed",
      description:
        "Check whether CI Treasure Hunt already lists an event, before suggesting or submitting it. Matches by the same link, the same title on the same date, and similar titles within a week either side (listed or waiting for review). Returns the matches with their URLs, or an empty list.",
      inputSchema: checkListedInput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ title, start_date, source_url }) => {
      const sourceUrl = source_url ? safeExternalUrl(source_url.trim()) : null;
      const matches = await findListedEvents({ sourceUrl, title, startDate: start_date, fuzzy: true });
      return json({
        listed: matches.length > 0,
        matches: matches.map((m) => ({
          title: m.title,
          startDate: m.startDate,
          inReview: m.status === "pending" || undefined,
          match: m.match,
          url: m.status === "published" ? siteUrl(`/events/${m.slug}`) : undefined,
        })),
      });
    },
  );

  server.registerTool(
    "submit_event",
    {
      title: "Send an event for review",
      description:
        "Send a Contact Improvisation event (or a related practice) to CI Treasure Hunt for review. It is not published right away: a person checks every submission first. Needs the person to be signed in to citreasurehunt.com; the first call asks them to. Before calling, use check_listed, and search_venues / search_teachers to pass the slugs of places and teachers that are already listed. Only send facts the source states, descriptions in English, prices only if published. Use notes for anything uncertain. Refuses likely duplicates unless confirm_not_duplicate is true.",
      inputSchema: submitInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (input, ctx) => {
      const user = mcpUser(ctx.http?.authInfo);
      if (!user) return toolError("Not signed in. Sign in to CI Treasure Hunt and try again.");
      const admin = createAdminClient();

      // A retry of a call that was already saved returns the first result.
      const { data: earlier } = await admin
        .from("event_submissions")
        .select("event_id")
        .eq("user_id", user.userId)
        .eq("idempotency_key", input.idempotency_key)
        .maybeSingle<{ event_id: string }>();
      if (earlier) {
        const { data: ev } = await admin.from("events").select("short_id, title").eq("id", earlier.event_id).maybeSingle<{ short_id: string; title: string }>();
        return json({ status: "in_review", alreadySubmitted: true, id: ev?.short_id, title: ev?.title });
      }

      const { data: profile } = await admin
        .from("profiles")
        .select("is_trusted")
        .eq("user_id", user.userId)
        .limit(1)
        .maybeSingle<{ is_trusted: boolean }>();
      if (!isAdminEmail(user.email) && !profile?.is_trusted) {
        const { count } = await admin
          .from("event_submissions")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.userId)
          .gte("created_at", new Date(Date.now() - 86400_000).toISOString());
        if ((count ?? 0) >= AGENT_EVENTS_PER_DAY) {
          return toolError(`Daily limit reached (${AGENT_EVENTS_PER_DAY} events per account per day). Try again tomorrow, or send the rest to hello@citreasurehunt.com.`);
        }
      }

      const sourceUrl = safeExternalUrl(input.source_url.trim());
      if (!sourceUrl) return toolError("source_url must be a public http(s) link to the event.");
      const extraLinks: Array<{ type: string; url: string }> = [];
      for (const link of input.links ?? []) {
        const url = safeExternalUrl(link.url.trim());
        if (!url) return toolError(`Link is not a public http(s) URL: ${link.url.slice(0, 100)}`);
        if (url !== sourceUrl) extraLinks.push({ type: link.type, url });
      }
      if (input.format === "in_person" && (!input.city?.trim() || !input.country?.trim()) && !input.venue_slug) {
        return toolError("In-person events need city and country (or a venue_slug from search_venues).");
      }

      // Slugs from search_venues / search_teachers, resolved through the same public lookups the
      // read tools use (only listed, public venues and profiles). Unknown ones are refused, not
      // guessed, so the assistant falls back to venue_name or notes.
      let venueId: string | null = null;
      if (input.venue_slug) {
        const venue = await getVenueBySlug(input.venue_slug.trim().toLowerCase());
        if (!venue) return toolError("venue_slug not found. Use a slug from search_venues, or venue_name and venue_address instead.");
        venueId = venue.id;
        input.city ||= venue.city ?? "";
        input.country ||= venue.country ?? "";
      }
      const teacherIds: string[] = [];
      const unknownTeachers: string[] = [];
      for (const slug of [...new Set((input.teacher_slugs ?? []).map((t) => t.trim().toLowerCase()))]) {
        const profile = await getTeacherBySlug(slug);
        if (profile) teacherIds.push(profile.id);
        else unknownTeachers.push(slug);
      }
      if (unknownTeachers.length) {
        return toolError(`Unknown teacher slugs: ${unknownTeachers.join(", ")}. Use slugs from search_teachers; put teachers who are not listed in notes, by name.`);
      }

      const data = toFormData(input, sourceUrl, extraLinks, venueId, teacherIds);
      const validationError = validateOrganizerEvent(data, { enforceMinDuration: true, optionalSingleDayTime: true });
      if (validationError) return toolError(validationError);

      if (!input.confirm_not_duplicate) {
        const matches = await findListedEvents({ sourceUrl, title: data.title, startDate: data.startDate, fuzzy: true });
        if (matches.length) {
          return json({
            status: "possible_duplicate",
            message: "Not saved: this may already be listed. Compare these; if they are different events, call again with confirm_not_duplicate: true.",
            matches: matches.map((m) => ({
              title: m.title,
              startDate: m.startDate,
              inReview: m.status === "pending" || undefined,
              match: m.match,
              url: m.status === "published" ? siteUrl(`/events/${m.slug}`) : undefined,
            })),
          });
        }
      }

      const result = await insertSubmittedEvent(data, {
        db: admin,
        userId: null,
        profile: null,
        roles: [],
        source: "agent",
        forcePending: true,
      });
      if (!result.ok) return toolError(result.error);

      const { error: submissionError } = await admin.from("event_submissions").insert({
        event_id: result.eventId,
        roles: [],
        user_id: user.userId,
        source_url: sourceUrl,
        pasted_text: input.notes?.trim() || null,
        claimed_at: new Date().toISOString(),
        idempotency_key: input.idempotency_key,
      });
      if (submissionError) console.error("[mcp] event_submissions insert failed:", submissionError.message);

      return json({
        status: "in_review",
        id: result.slug.split("-")[0],
        title: result.title,
        message: "Saved for review. It appears on citreasurehunt.com once a person has checked it; it is not public yet.",
        warning: result.warning,
      });
    },
  );
}
