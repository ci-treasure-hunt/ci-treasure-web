// The write half of event submission, shared by the website's step-1 action
// (app/events/actions.ts, submitEventStep1) and the MCP connector's submit_event (lib/mcp/
// submit.ts, I-141 Stage B0). Plain server module, deliberately without "use server": nothing here
// may become a browser-callable endpoint, because insertSubmittedEvent trusts its context.
import { normalizeLanguages } from "@/lib/event-languages";
import { revalidatePath } from "next/cache";
import tzlookup from "tz-lookup";

import { normalizeAvailability } from "@/lib/event-availability";
import { ONLINE_FREE_UNTIL } from "@/lib/event-display";
import { setEntityEmail } from "@/lib/entity-email";
import { setEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import { sanitizeAccommodation, sanitizeFeatures } from "@/lib/event-features";
import { buildEventSlug } from "@/lib/events";
import { resolveVenueLocation } from "@/lib/geocode";
import {
  BARE_EMAIL,
  buildPrice,
  computeRepeatDates,
  isClosedClassSeries,
  isOngoingRepeat,
  normalizeCountry,
  normalizeJsonItems,
  parseLinkItems,
  parsePriceItems,
  recurrenceRuleFor,
  type OrganizerEventFormData,
} from "@/lib/organizer-events";
import { similarTitles } from "@/lib/listed-match";
import { phoneContactsErrorMessage, resolvePhoneContacts } from "@/lib/phone-contacts";
import { resolveExternalEventImage } from "@/lib/rehost-image";
import { ensureTitleCards } from "@/lib/title-card-store";
import { addSeriesDates, createSeriesFromEvent } from "@/lib/series";
import { createAdminClient } from "@/lib/supabase/admin";

// Columns written from the organizer form. Status is handled separately so an
// organizer can never set it directly. imageUrl is resolved separately (see
// resolveExternalEventImage, I-126) rather than read straight off data.imageUrl, since a
// pasted external URL needs to be rehosted first.
// timezone is resolved by the caller (auto-derived from lat/lng via tz-lookup when the
// organizer leaves the dropdown blank, see createEvent/updateEvent) rather than read off
// data.timezone directly.
// A bare email typed into a Links URL field ("cicopenhagen@gmail.com" instead of a website)
// is routed to the protected email store instead of stored as a link — found live 2026-08-18, 3 of 4
// submissions from one organizer did this. `links` renders as a plain, public <a> tag on the
// event page; the address is Turnstile-gated + rate-limited (lib/protected-email-action.ts,
// email_reveal_log). Storing the email as a link would silently defeat that protection, so it
// only ever fills the address when that field was left blank — never overwrites a real one.
//
// I-165 F3: resolved separately from eventColumns, because the address no longer lives on the
// events row. It goes to entity_emails via setEntityEmail once the row id is known.
export function resolveContactEmail(data: OrganizerEventFormData): string | null {
  const bareEmailInLinks = (data.linkItems ?? []).find((i) => BARE_EMAIL.test(i.url.trim()))?.url.trim();
  return data.contactEmail.trim() || bareEmailInLinks || null;
}

// Gated phone/WhatsApp contacts: the form's own rows plus any phone link the organizer pasted into
// Links instead (parseLinkItems keeps those out of the public `links`; this is where they land).
// Resolved before any write so an unusable number is reported without leaving a half-saved event.
export function resolveEventPhoneContacts(data: OrganizerEventFormData) {
  return resolvePhoneContacts(
    data.phoneContacts,
    (data.linkItems ?? []).map((i) => i.url),
  );
}

// I-191: an online program skips geocoding and venue lookup entirely.
export const ONLINE_LOCATION = { venue_id: null, address: null, lat: undefined, lng: undefined } as const;

export function eventColumns(data: OrganizerEventFormData, imageUrl: string | null, timezone: string) {
  // I-184: unknown values are dropped, "jams" is dropped on a jam/long jam, and room types are
  // cleared when the event isn't residential (lib/event-features.ts).
  const features = sanitizeFeatures(data.features, data.type);
  return {
    title: data.title.trim(),
    type: data.type,
    start_date: data.startDate,
    end_date: data.endDate,
    start_time: data.startTime.trim() || null,
    end_time: data.endTime.trim() || null,
    timezone,
    // I-191: an online program has no place (constraint events_place_required_unless_online).
    format: data.format,
    self_paced: data.format === "online" && data.selfPaced,
    city: data.format === "online" ? null : data.city.trim(),
    country: data.format === "online" ? null : normalizeCountry(data.country),
    description: data.description.trim() || null,
    image_url: imageUrl,
    level: data.level || null,
    language: normalizeLanguages(data.languages),
    features,
    accommodation_type: sanitizeAccommodation(data.accommodationType, features),
    // Real, user-controlled field (checkbox picker, validated non-empty) — safe to share
    // between create and edit, unlike a silent auto-default would be.
    discipline: data.discipline,
    cancelled: data.cancelled,
    cancelled_text: data.cancelled ? data.cancelledText.trim() || "" : null,
    // I-199. Left alone when the form didn't send it (a page opened before this field existed).
    ...(data.availability !== undefined ? { availability: normalizeAvailability(data.availability) } : {}),
    price: buildPrice(parsePriceItems(data.priceItems ?? []), data.priceNotes),
    links: normalizeJsonItems(parseLinkItems(data.linkItems ?? [])),
    // venue_id/address/lat/lng are resolved by the caller (createEvent/updateEvent) — a
    // linked venue takes its coordinates from the venues table and skips both the free-text
    // address and a redundant geocode.
  };
}

// Auto-derive from the resolved lat/lng (tz-lookup, offline IANA boundary data) when the
// organizer left the dropdown blank — most organizers have no reason to know their own UTC
// offset, and we already geocode every submission for the map pin. Only asks explicitly when
// geocoding itself came up empty (no city/country match at all).
export function deriveTimezone(explicit: string, lat: number | undefined, lng: number | undefined): string | null {
  const trimmed = explicit.trim();
  if (trimmed) return trimmed;
  if (lat == null || lng == null) return null;
  try {
    return tzlookup(lat, lng);
  } catch {
    return null;
  }
}

// createEvent (the long form's create mode) was removed with I-192 stage 3 (2026-11-04): new
// events start with submitEventStep1 below and the long form is edit-only. Its write half lives
// on as insertSubmittedEvent, shared with step 1.

export type SubmitterRole = "organizer" | "teacher";

// I-192 stage 3: who is submitting and how the rows get written. `db` is the user's own client
// (RLS, events.user_id = them) for an organizer or teacher who is signed in, and the admin client
// for a sharer or a signed-out submission (no owner; the private event_submissions row records
// who sent it). Callers have already validated, rate-limited and authorized.
export type SubmitterContext = {
  // Either Supabase client; same reason as resolveVenueLocation's untyped parameter.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any;
  userId: string | null;
  profile: { id: string; is_trusted: boolean } | null;
  roles: SubmitterRole[];
  source: string;
  // A flyer follows from step 1 (app/api/events/flyer): a trusted organizer's event is published
  // there, after the image, so the Telegram announcement carries it.
  deferPublish?: boolean;
  // I-141 principle 7: agent submissions (MCP) always stay pending, whoever is signed in.
  forcePending?: boolean;
};

export type InsertResult =
  | { ok: true; eventId: string; slug: string; title: string; warning?: string; published: boolean }
  | { ok: false; error: string };

// The write half of createEvent, shared with the I-192 step-1 flow (app/events/new/actions.ts):
// venue + timezone, the pending row, organizer/teacher links by role, repeating dates, and
// auto-publish for a trusted organizer. Not exported as an action on purpose: "use server" makes
// every export callable from the browser, and this trusts its context.
export async function insertSubmittedEvent(data: OrganizerEventFormData, ctx: SubmitterContext): Promise<InsertResult> {
  const { db: supabase, userId, profile, roles } = ctx;
  const isOrganizer = roles.includes("organizer") && Boolean(profile);
  const isTeacher = roles.includes("teacher") && Boolean(profile);

  const phoneContacts = resolveEventPhoneContacts(data);
  if (phoneContacts.invalid.length) {
    return { ok: false, error: phoneContactsErrorMessage(phoneContacts.invalid) };
  }

  const { imageUrl, warning } = await resolveExternalEventImage(data.imageUrl);
  const { venue_id, address, lat, lng } =
    data.format === "online"
      ? ONLINE_LOCATION
      : await resolveVenueLocation(
          supabase,
          data.venueId,
          data.venueName,
          data.venueAddress,
          data.city,
          data.country,
          null,
          { source: "event_form", createdBy: userId },
        );

  const timezone = deriveTimezone(data.timezone, lat, lng);
  if (!timezone) {
    return {
      ok: false,
      error: "We couldn't auto-detect a timezone for this location — please pick one from the Timezone dropdown.",
    };
  }

  // I-171 DEC-8: a repeating class without drop-in is ONE listing, booked as a whole. Its dates
  // become dated sessions (segments) on this row, which then spans first to last date; no series
  // rows are created below. Each session carries the form's times.
  const { dates: repeatDates } = computeRepeatDates(data);
  const closedSeries = isClosedClassSeries(data) && repeatDates.length > 0;
  const sessionDates = closedSeries ? [data.startDate, ...repeatDates] : [];
  const closedSeriesColumns = closedSeries
    ? {
        end_date: sessionDates[sessionDates.length - 1],
        segments: {
          items: sessionDates.map((date, index) => ({
            title: `Session ${index + 1}`,
            start_date: date,
            end_date: date,
            ...(data.startTime.trim() ? { start_time: data.startTime.trim() } : {}),
            ...(data.endTime.trim() ? { end_time: data.endTime.trim() } : {}),
          })),
        },
      }
    : {};

  // Insert as pending. short_id is filled by the generate_short_id() DB trigger. Status, hide and
  // editors are fixed here and never come from the form (the admin client skips the RLS insert
  // check that enforces the same for signed-in users).
  const { data: inserted, error: insertError } = await supabase
    .from("events")
    .insert({
      ...eventColumns(data, imageUrl, timezone),
      ...closedSeriesColumns,
      venue_id,
      address,
      ...(lat != null && lng != null ? { lat, lng } : {}),
      // I-191: free launch. Online listings run until the cutoff unless the organizer pays.
      ...(data.format === "online" ? { listed_until: ONLINE_FREE_UNTIL } : {}),
      status: "pending",
      source: ctx.source,
      user_id: userId,
      updated_by: userId,
    })
    .select("id, short_id, title")
    .single();
  if (insertError || !inserted) {
    return { ok: false, error: insertError?.message ?? "Could not create event." };
  }

  // I-165 F3. Ownership is already established: this row was just inserted under this context.
  await setEntityEmail("event", inserted.id, resolveContactEmail(data));
  await setEntityPhoneContacts("event", inserted.id, phoneContacts.contacts);

  // The submitter's own profile, by role: lead organizer (roles are always 'lead'), teacher, or
  // both (I-192: someone can organize and teach). Non-fatal: the event exists and is in the admin
  // queue either way; admin can fix a link.
  if (isOrganizer && profile) {
    const { error: linkError } = await supabase.from("event_organizers").insert({
      event_id: inserted.id,
      organizer_id: profile.id,
      role: "lead",
    });
    if (linkError) console.error("event_organizers link failed:", linkError.message);
  }

  // Teachers picked in the create form (PersonPicker) — can only be written now, since
  // event_teachers needs the real id this insert just produced. The submitter teaching (I-192)
  // joins them unless they already picked themselves.
  let teacherWarning: string | undefined;
  const teacherRows = (data.teachers ?? []).map((t) => ({ event_id: inserted.id, teacher_id: t.profileId, role: t.role }));
  if (isTeacher && profile && !teacherRows.some((t) => t.teacher_id === profile.id)) {
    teacherRows.push({ event_id: inserted.id, teacher_id: profile.id, role: "teacher" });
  }
  if (teacherRows.length) {
    const { error: teacherError } = await supabase.from("event_teachers").insert(teacherRows);
    if (teacherError) {
      console.error("event_teachers link failed:", teacherError.message);
      teacherWarning = "Event created, but teachers couldn't be linked — add them from the edit page.";
    }
  }

  // Additional organizers picked in the create form, added 2026-09-19 alongside the same
  // PersonPicker teachers use. Filter out the submitter's own profile when they are linked as
  // lead above: event_organizers has a UNIQUE(event_id, organizer_id) that a re-add would trip.
  // Always 'lead' regardless of whatever role the item carries.
  let organizerWarning: string | undefined;
  const extraOrganizers = (data.organizers ?? []).filter((o) => !(isOrganizer && o.profileId === profile?.id));
  if (extraOrganizers.length) {
    const { error: organizerError } = await supabase.from("event_organizers").insert(
      extraOrganizers.map((o) => ({ event_id: inserted.id, organizer_id: o.profileId, role: "lead" })),
    );
    if (organizerError) {
      console.error("event_organizers extra link failed:", organizerError.message);
      organizerWarning = "Event created, but the extra organizers couldn't be linked — add them from the edit page.";
    }
  }

  // I-171 Stage 4: a repeating jam/class (or anything else that repeats). The row above is the
  // first date; it becomes a recurring series and the generator adds the rest from it, with the
  // same teachers, organizers and contacts. Non-fatal like the links above: the first date
  // exists either way, and the series can be completed from /admin/series.
  const repeatIds: string[] = [];
  let repeatWarning: string | undefined;
  if (repeatDates.length && !closedSeries) {
    try {
      const seriesId = await createSeriesFromEvent({
        eventId: inserted.id,
        title: data.title.trim(),
        seriesType: "recurring",
        createdBy: userId,
        recurrenceRule: isOngoingRepeat(data) ? recurrenceRuleFor(data.repeat) : null,
      });
      const result = await addSeriesDates({
        seriesId,
        dates: repeatDates,
        copyTeachers: true,
        updatedBy: userId,
        source: ctx.source,
        skipTitleCards: true,
      });
      repeatIds.push(...result.created.map((c) => c.id));
      if (result.skipped.length) {
        repeatWarning = `Event created, but these dates couldn't be added: ${result.skipped.map((s) => s.date).join(", ")}. Email hello@citreasurehunt.com and we'll add them.`;
      }
    } catch (error) {
      console.error("repeat dates failed:", error instanceof Error ? error.message : error);
      repeatWarning = "Event created, but the repeating dates couldn't be added. Email hello@citreasurehunt.com and we'll add them.";
    }
  }

  // I-203: no picture, so we make one. Before publishing, because the announcement can't gain a
  // photo afterwards. Not when a flyer is about to be uploaded (app/api/events/flyer).
  if (!imageUrl && !ctx.deferPublish) await ensureTitleCards([inserted.id, ...repeatIds]);

  // Trusted organizers auto-publish. The announce Edge Function fires on the
  // pending→published UPDATE (not on INSERT), so publish via a follow-up update. All dates of a
  // repeating event publish together; the announce series guard posts only the earliest
  // (_shared/series-guard.ts), so a weekly jam doesn't post once per week. Only for the organizer
  // role: a teacher or a sharer is not the one vouching for the event (I-192).
  const published = isOrganizer && Boolean(profile?.is_trusted) && !ctx.deferPublish && !ctx.forcePending;
  if (published) {
    const admin = createAdminClient();
    await admin.from("events").update({ status: "published" }).in("id", [inserted.id, ...repeatIds]);
    revalidatePath("/");
  } else {
    const who = isOrganizer ? (isTeacher ? "organizer + teacher" : "organizer") : isTeacher ? "teacher" : userId ? "shared, signed in" : "shared";
    notifyAdminNewEvent(`${inserted.title} (${who})`).catch(() => {});
  }

  // Only an owner sees the event on a dashboard. Without one this also runs outside Next (I-209).
  if (userId) revalidatePath("/dashboard");
  return {
    ok: true,
    eventId: inserted.id,
    slug: buildEventSlug(inserted.short_id, inserted.title),
    title: inserted.title,
    warning: teacherWarning ?? organizerWarning ?? repeatWarning ?? warning,
    published,
  };
}

// Admin group topic for pending-event submissions (env-overridable).
const EVENT_THREAD_ID = Number(process.env.TELEGRAM_EVENT_THREAD_ID ?? 685);

// No submitter email here by design, same reasoning as the claims and report notifiers: a nudge
// to go look, not a record of who did what. Keeps account holders' email addresses out of
// Telegram entirely (I-159) — the review page shows who submitted it.
export async function notifyAdminNewEvent(title: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const text = [
    `🆕 New event submitted: ${title}`,
    `Review: https://citreasurehunt.com/admin/events/pending`,
  ].join("\n");

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      message_thread_id: EVENT_THREAD_ID,
      text,
      link_preview_options: { is_disabled: true },
    }),
  });
}

// The source link becomes the event's first link, typed by the link rules
// (docs/web/link-types.md): forms → registration, a Facebook event → facebook_event, else website.
export function guessLinkType(url: string): string {
  const u = url.toLowerCase();
  if (/forms\.gle|docs\.google\.com\/forms|typeform\.com|tally\.so|jotform/.test(u)) return "registration";
  if (/facebook\.com\/events|fb\.me\/e\//.test(u)) return "facebook_event";
  if (/(^|\/\/|\.)t\.me\//.test(u)) return "telegram";
  if (/instagram\.com/.test(u)) return "instagram";
  return "website";
}

// ── Already listed? ─────────────────────────────────────────────────────────────────────────────
// The website's step 1 asks "same link, or same title on the same start date" and shows the first
// hit. The MCP tools also ask the fuzzy question (similar title within a week), because agent
// research gets titles slightly wrong: on 2026-12-09, 14 of 88 "missing" events were listed.

export type ListedMatch = {
  shortId: string;
  title: string;
  startDate: string | null;
  status: string;
  slug: string;
  match: "same_link" | "same_title_and_date" | "similar_title_nearby";
};

const FUZZY_WINDOW_DAYS = 7;

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function findListedEvents(input: {
  sourceUrl?: string | null;
  title: string;
  startDate: string;
  fuzzy?: boolean;
}): Promise<ListedMatch[]> {
  const admin = createAdminClient();
  const found = new Map<string, ListedMatch>();
  type Row = { short_id: string; title: string; start_date: string | null; status: string };
  const add = (rows: Row[] | null, match: ListedMatch["match"]) => {
    for (const r of rows ?? []) {
      if (found.has(r.short_id)) continue;
      found.set(r.short_id, {
        shortId: r.short_id,
        title: r.title,
        startDate: r.start_date,
        status: r.status,
        slug: buildEventSlug(r.short_id, r.title),
        match,
      });
    }
  };

  if (input.sourceUrl) {
    const { data } = await admin
      .from("events")
      .select("short_id, title, start_date, status")
      .contains("links", { items: [{ url: input.sourceUrl }] })
      .in("status", ["published", "pending"])
      .limit(3);
    add(data, "same_link");
  }
  const title = input.title.trim().replace(/[%_]/g, "");
  if (title && input.startDate) {
    const { data } = await admin
      .from("events")
      .select("short_id, title, start_date, status")
      .ilike("title", title)
      .eq("start_date", input.startDate)
      .in("status", ["published", "pending"])
      .limit(3);
    add(data, "same_title_and_date");
  }
  if (input.fuzzy && title && input.startDate) {
    const { data } = await admin
      .from("events")
      .select("short_id, title, start_date, status")
      .gte("start_date", shiftDate(input.startDate, -FUZZY_WINDOW_DAYS))
      .lte("start_date", shiftDate(input.startDate, FUZZY_WINDOW_DAYS))
      .in("status", ["published", "pending"])
      .limit(200);
    add(
      ((data ?? []) as Row[]).filter((r) => similarTitles(r.title, title, r.start_date === input.startDate)),
      "similar_title_nearby",
    );
  }
  return [...found.values()];
}
