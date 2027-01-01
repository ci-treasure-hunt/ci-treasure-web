"use server";

import { isEditionsSeries } from "@/lib/event-display";
import { revalidatePath } from "next/cache";

import { ONLINE_FREE_UNTIL, looksOnline, normalizeEventFormat } from "@/lib/event-display";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildEventSlug } from "@/lib/events";
import { resolveExternalEventImage } from "@/lib/rehost-image";
import { isTitleCard } from "@/lib/title-card";
import { ensureTitleCards } from "@/lib/title-card-store";
import { removeImageIfUnused } from "@/lib/upload-action";
import { resolveVenueLocation } from "@/lib/geocode";
import {
  applySelfPacedDates,
  BARE_EMAIL,
  createEmptyOrganizerEventFormData,
  EVENT_TYPE_OPTIONS,
  MAX_PUBLIC_PRACTICES,
  validateOrganizerEvent,
  type OrganizerEventFormData,
} from "@/lib/organizer-events";
import { normalizeAvailability } from "@/lib/event-availability";
import { notifyAdminAvailabilityChanged } from "@/lib/notify";
import { keepRhythmBeforeSingleMove } from "@/lib/series-renewal";
import { createClient } from "@/lib/supabase/server";

import { getEntityEmail, setEntityEmail } from "@/lib/entity-email";
import { getEntityPhoneContacts, setEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import { phoneContactsErrorMessage } from "@/lib/phone-contacts";
import { uniqueProfileSlug } from "@/lib/profile-slug";
import { createEventFlyerTicket, createEventSubmitTicket, verifyEventSubmitTicket } from "@/lib/event-submit-ticket";
import { verifyTurnstile } from "@/lib/turnstile";
import { safeExternalUrl } from "@/lib/url-safety";
import { subscribeToNewsletter } from "@/lib/newsletter";
import {
  deriveTimezone,
  eventColumns,
  findListedEvents,
  guessLinkType,
  insertSubmittedEvent,
  ONLINE_LOCATION,
  resolveContactEmail,
  resolveEventPhoneContacts,
  type SubmitterRole,
} from "@/lib/event-submit";
type ActionResult = {
  success: boolean;
  // updateEvent, only for an event without a picture of its own: the title card it has now (I-203),
  // and whether this save made it, redrew it or left it.
  titleCard?: { url: string; change: "made" | "redrawn" | null };
  error?: string;
  slug?: string;
  warning?: string;
  published?: boolean;
  // updateEvent with applyToSeries: how many other upcoming dates of the series took the changes.
  seriesUpdated?: number;
};

// I-185 follow-up: columns a series-wide edit may copy to the other dates. Dates stay per date
// (that's what makes them different dates), and so do cancelling and the sold-out status (I-199):
// calling off or filling up one evening must not do the same to the season.
const SERIES_PROPAGATED_COLUMNS = [
  "title", "type", "start_time", "end_time", "timezone", "city", "country", "description",
  "image_url", "level", "language", "features", "accommodation_type", "discipline", "price",
  "links", "venue_id", "address", "lat", "lng", "format",
  // I-191: switching a series to online gives every date the free-launch limit, not just this one.
  "listed_until",
] as const;

// Same value, ignoring object key order: jsonb hands keys back in its own order (shortest first),
// not in the order the form built them, so a plain JSON.stringify would see every untouched price
// or link list as changed and copy it over the other dates.
function stableJson(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

// Tag-style columns are sets: the form rebuilds them in its own order (checked against all 273
// upcoming events, 2026-10-23), so order alone must not count as a change.
const SET_COLUMNS = new Set(["language", "features", "accommodation_type", "discipline"]);

// Older price rows keep their note under "note"; the form writes "notes" (buildPrice). Same text is
// the same price.
function normalizeForCompare(key: string, value: unknown): unknown {
  if (SET_COLUMNS.has(key) && Array.isArray(value)) return [...value].sort();
  if (key === "price" && value && typeof value === "object") {
    const { note, notes, ...rest } = value as Record<string, unknown>;
    return { ...rest, notes: notes ?? note };
  }
  return value;
}

function sameValue(key: string, a: unknown, b: unknown) {
  return stableJson(normalizeForCompare(key, a)) === stableJson(normalizeForCompare(key, b));
}

// Mirrors the events_update RLS policy exactly: owner, listed editor, admin or moderator role, or
// credited as an organizer through one of the caller's own profiles. Must never be stricter than
// that policy, or it would block someone RLS lets in; if the policy changes, change this with it.
async function mayEditEvent(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventId: string,
  userId: string,
): Promise<boolean> {
  const { data: event } = await supabase
    .from("events")
    .select("user_id, editors")
    .eq("id", eventId)
    .maybeSingle<{ user_id: string | null; editors: string[] | null }>();
  // Not visible to the caller means RLS would not let the update through either.
  if (!event) return false;
  if (event.user_id === userId || (event.editors ?? []).includes(userId)) return true;

  for (const role of ["admin", "moderator"] as const) {
    const { data: hasRole } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
    if (hasRole === true) return true;
  }

  const { data: ownProfiles } = await supabase.from("profiles").select("id").eq("user_id", userId);
  const profileIds = (ownProfiles ?? []).map((p) => p.id as string);
  if (profileIds.length === 0) return false;
  const { data: link } = await supabase
    .from("event_organizers")
    .select("event_id")
    .eq("event_id", eventId)
    .in("organizer_id", profileIds)
    .limit(1);
  return (link ?? []).length > 0;
}

export async function updateEvent(
  eventId: string,
  data: OrganizerEventFormData,
  options: { applyToSeries?: boolean } = {},
): Promise<ActionResult> {
  // I-191: a self-paced course's dates are its listing period, set here, not by the form.
  const today = new Date().toISOString().slice(0, 10);
  data = applySelfPacedDates(data, today, ONLINE_FREE_UNTIL);
  const validationError = validateOrganizerEvent(data);
  if (validationError) {
    return { success: false, error: validationError };
  }
  const phoneContacts = resolveEventPhoneContacts(data);
  if (phoneContacts.invalid.length) {
    return { success: false, error: phoneContactsErrorMessage(phoneContacts.invalid) };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: "You are not signed in." };
  }

  // The RLS-guarded update below stays the real gate. This pre-check only keeps the steps before
  // it (re-hosting an external image, geocoding, possibly inserting a hidden venue and pinging the
  // admins) from running for an event the caller cannot edit (I-165 November delta review).
  if (!(await mayEditEvent(supabase, eventId, user.id))) {
    return { success: false, error: "You don't have permission to edit this event." };
  }

  const { imageUrl, warning } = await resolveExternalEventImage(data.imageUrl);

  const { data: current } = await supabase
    .from("events")
    .select(`series_id, start_date, status, availability, ${SERIES_PROPAGATED_COLUMNS.join(", ")}`)
    .eq("id", eventId)
    .maybeSingle<Record<string, unknown> & {
      series_id: string | null;
      start_date: string;
      status: string;
      availability: string | null;
      lat: number | null;
      lng: number | null;
      venue_id: string | null;
      image_url: string | null;
      address: unknown;
    }>();
  // A paid listing runs past the free cutoff; a self-paced course then ends with it.
  if (data.selfPaced && typeof current?.listed_until === "string" && current.listed_until > ONLINE_FREE_UNTIL) {
    data = applySelfPacedDates(data, today, current.listed_until);
  }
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
          current,
          { source: "event_form", createdBy: user.id },
        );

  const timezone = deriveTimezone(data.timezone, lat ?? undefined, lng ?? undefined);
  if (!timezone) {
    return {
      success: false,
      error: "We couldn't auto-detect a timezone for this location — please pick one from the Timezone dropdown.",
    };
  }

  const columns: Record<string, unknown> = {
    ...eventColumns(data, imageUrl, timezone),
    venue_id,
    address,
    ...(lat != null && lng != null ? { lat, lng } : {}),
    // I-191: an event switched to online loses its map pin; one switched to online for the first
    // time gets the free-launch listing limit. An existing limit (a paid one) is never shortened.
    ...(data.format === "online" ? { lat: null, lng: null } : {}),
    ...(data.format === "online" && current?.format !== "online" ? { listed_until: ONLINE_FREE_UNTIL } : {}),
  };

  if (current?.series_id && columns.start_date !== current.start_date) {
    await keepRhythmBeforeSingleMove(current.series_id, eventId, current.start_date);
  }

  // RLS (events_update) enforces that the user owns or is linked to this event.
  // Status is intentionally not touched — published stays published.
  const { data: updated, error } = await supabase
    .from("events")
    .update({ ...columns, updated_by: user.id })
    .eq("id", eventId)
    .select("id, short_id, title")
    .maybeSingle();

  if (error) {
    return { success: false, error: error.message };
  }
  if (!updated) {
    return { success: false, error: "You don't have permission to edit this event." };
  }

  if (
    current?.status === "published" &&
    "availability" in columns &&
    columns.availability !== normalizeAvailability(current.availability)
  ) {
    await notifyAdminAvailabilityChanged(updated.title, updated.short_id, normalizeAvailability(columns.availability));
  }

  // I-185 follow-up (Michał's Wednesday jam, 2026-10-23): "apply to all upcoming dates". Only the
  // fields this save actually changed are copied, so a date with its own guest teacher in the title
  // or a different price keeps it unless the organizer changed that very field. The update goes
  // through the user's own client, so RLS limits it to dates they may edit anyway.
  let seriesUpdated: number | undefined;
  const cardIds = [eventId];
  // Editions are separate listings: a save never reaches the others, whatever the form sent.
  if (options.applyToSeries && current?.series_id) {
    const { data: series } = await createAdminClient()
      .from("event_series")
      .select("series_type")
      .eq("id", current.series_id)
      .maybeSingle();
    if (isEditionsSeries(series?.series_type)) options = { ...options, applyToSeries: false };
  }
  if (options.applyToSeries && current?.series_id) {
    const changed: Record<string, unknown> = {};
    for (const key of SERIES_PROPAGATED_COLUMNS) {
      if (!(key in columns)) continue;
      const before = current[key];
      const after = columns[key];
      const isTime = key === "start_time" || key === "end_time";
      const same = isTime
        ? String(before ?? "").slice(0, 5) === String(after ?? "").slice(0, 5)
        : sameValue(key, before, after);
      if (!same) changed[key] = after;
    }
    // Same linked venue: the form always resolves it to address null and the venue's own pin, so a
    // stored address or slightly different pin is not a change the organizer made.
    if (columns.venue_id && columns.venue_id === current.venue_id) {
      delete changed.address;
      delete changed.lat;
      delete changed.lng;
    } else if (("venue_id" in changed || "address" in changed) && lat != null && lng != null) {
      // A moved venue moves the map pin with it.
      changed.lat = lat;
      changed.lng = lng;
    }

    if (Object.keys(changed).length) {
      const today = new Date().toISOString().slice(0, 10);
      const { data: siblings, error: siblingsError } = await supabase
        .from("events")
        .update({ ...changed, updated_by: user.id })
        .eq("series_id", current.series_id)
        .eq("hide", false)
        .neq("id", eventId)
        .gte("end_date", today)
        .in("status", ["published", "pending"])
        .select("id, short_id, title");
      if (siblingsError) {
        return { success: false, error: `This date was saved, but the other dates were not: ${siblingsError.message}` };
      }
      seriesUpdated = siblings?.length ?? 0;
      cardIds.push(...(siblings ?? []).map((s) => s.id as string));
      for (const s of siblings ?? []) revalidatePath(`/events/${buildEventSlug(s.short_id, s.title)}`);

      // New dates added later start from the series' own title and description (lib/series.ts
      // addSeriesDates), so keep those in step. The organizer's right to this series was just
      // proven by the RLS-guarded update above.
      const seriesPatch: Record<string, unknown> = {};
      if ("title" in changed) seriesPatch.title = changed.title;
      if ("description" in changed) seriesPatch.description = changed.description;
      if (Object.keys(seriesPatch).length) {
        await createAdminClient().from("event_series").update(seriesPatch).eq("id", current.series_id);
      }
    } else {
      seriesUpdated = 0;
    }
  }

  // I-122: a replaced or removed image's files go once nothing else shows them. Only reached after
  // the RLS-guarded update matched, so the caller could edit this event. Runs after the series
  // copy above, so an image the other dates still showed is only removed once they've moved on.
  await removeImageIfUnused(current?.image_url, imageUrl);
  // I-203: an event left without a picture gets a title card, and a card that no longer matches the
  // title, date or place is drawn again. A picture somebody chose is never touched.
  await ensureTitleCards(cardIds);
  let titleCard: ActionResult["titleCard"];
  if (!imageUrl || isTitleCard(imageUrl)) {
    const { data: now } = await supabase.from("events").select("image_url").eq("id", eventId).maybeSingle();
    if (now?.image_url && isTitleCard(now.image_url)) {
      titleCard = { url: now.image_url, change: !imageUrl ? "made" : now.image_url !== imageUrl ? "redrawn" : null };
    }
  }

  // I-165 F3. Only reached when the RLS-guarded update above actually matched a row, so the
  // caller's permission to edit this event is already proven.
  const nextEmail = resolveContactEmail(data);
  const [prevEmail, prevPhones] = options.applyToSeries && current?.series_id
    ? await Promise.all([getEntityEmail("event", updated.id), getEntityPhoneContacts("event", updated.id)])
    : [null, []];
  await setEntityEmail("event", updated.id, nextEmail);
  await setEntityPhoneContacts("event", updated.id, phoneContacts.contacts);

  // Contacts live outside the events row, so the column copy above never reaches them: an organizer
  // who added the email after creating a series ended up with it on one date only (Michał's Ubud
  // series, 2026-11-14, twice). Carry a changed address or number set to the same upcoming dates.
  if (options.applyToSeries && current?.series_id) {
    const phoneKey = (rows: Array<{ channel: string; number: string; label: string | null }>) =>
      rows.map((r) => `${r.channel}:${r.number.replace(/^\+/, "")}:${r.label ?? ""}`).join("|");
    const emailChanged = (prevEmail ?? "") !== (nextEmail?.trim() ?? "");
    const phonesChanged = phoneKey(prevPhones) !== phoneKey(phoneContacts.contacts);
    if (emailChanged || phonesChanged) {
      // A no-op update through the user's own client, so RLS returns only the dates they may edit,
      // the same set the column copy above reaches.
      const { data: siblings } = await supabase
        .from("events")
        .update({ updated_by: user.id })
        .eq("series_id", current.series_id)
        .eq("hide", false)
        .neq("id", eventId)
        .gte("end_date", new Date().toISOString().slice(0, 10))
        .in("status", ["published", "pending"])
        .select("id");
      for (const s of siblings ?? []) {
        if (emailChanged) await setEntityEmail("event", s.id, nextEmail);
        if (phonesChanged) await setEntityPhoneContacts("event", s.id, phoneContacts.contacts);
      }
      if (seriesUpdated === 0 && siblings?.length) seriesUpdated = siblings.length;
    }
  }

  revalidatePath("/dashboard");
  // Cached ISR pages (homepage list, this event's own detail page) won't
  // otherwise pick up an organizer edit for up to an hour — revalidate both
  // immediately, same as the admin edit API route.
  revalidatePath("/");
  revalidatePath(`/events/${buildEventSlug(updated.short_id, updated.title)}`);
  return { success: true, slug: buildEventSlug(updated.short_id, updated.title), warning, seriesUpdated, titleCard };
}

// I-199: the dashboard's "Places" select. Writes only this column, with the same permission check
// and RLS-guarded client as updateEvent.
export async function updateEventAvailability(eventId: string, value: string): Promise<ActionResult> {
  const availability = normalizeAvailability(value);
  if (value !== "" && !availability) return { success: false, error: "Unknown status." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "You are not signed in." };
  if (!(await mayEditEvent(supabase, eventId, user.id))) {
    return { success: false, error: "You don't have permission to edit this event." };
  }

  const { data: before } = await supabase.from("events").select("availability").eq("id", eventId).maybeSingle();
  const { data: updated, error } = await supabase
    .from("events")
    .update({ availability, updated_by: user.id })
    .eq("id", eventId)
    .select("short_id, title, status")
    .maybeSingle();
  if (error) return { success: false, error: error.message };
  if (!updated) return { success: false, error: "You don't have permission to edit this event." };

  if (updated.status === "published" && normalizeAvailability(before?.availability) !== availability) {
    await notifyAdminAvailabilityChanged(updated.title, updated.short_id, availability);
  }
  revalidatePath(`/events/${buildEventSlug(updated.short_id, updated.title)}`);
  revalidatePath("/dashboard");
  return { success: true };
}

export type SimilarProfileMatch = { id: string; name: string; bioSnippet: string | null };

// Dedup guard for suggestPersonProfile, added 2026-09-19 after shipping it without one — an
// organizer's search can miss a real match (typo, nickname, maiden name) and the picker only
// offers "suggest new" once search comes back empty, so without this a near-duplicate stub was
// one typo away. Mirrors checkSimilarProfiles in app/dashboard/new-profile/actions.ts exactly,
// including the same security reasoning: search_similar_profiles is SECURITY DEFINER, so this
// only runs signed in. It returns public profiles only since 2026-11-12.
export async function checkSimilarProfileNames(name: string): Promise<SimilarProfileMatch[]> {
  if (name.trim().length < 3) return [];

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase.rpc("search_similar_profiles", { p_name: name.trim() });

  return (data ?? []).map((p: { id: string; name: string; bio_snippet: string | null }) => ({
    id: p.id,
    name: p.name,
    bioSnippet: p.bio_snippet,
  }));
}

// Organizers drafting an event can suggest a teacher or co-organizer who isn't listed yet,
// instead of only getting a "contact us" dead end (found live 2026-09-19: the picker offered no
// way to add someone real). Creates a name-only stub for admin enrichment, same shape as the
// self-submitted profile flow but with no account behind it — there is no consenting person to
// hand editing to, so it stays admin-only until someone fills in a bio/photo and approves it.
// Deliberately thin: no bio, no photo, no socials — an organizer speaking for someone else
// shouldn't be the one writing their bio (same reasoning as "no profile portraits").
// Longest real profile name is 30 characters (checked live 2026-09-19); 120 is room to spare.
// `name` is an unbounded text column and this is a registered action endpoint taking raw JSON,
// so the cap is what stops a megabyte of text being written straight through the admin client.
const MAX_SUGGESTED_NAME = 120;

// How many un-reviewed stubs one account may have outstanding. This writes with the admin
// client (RLS can't express "a stub for someone else"), so without a ceiling one authenticated
// account could create profiles rows without limit and bury the review queue. Anyone hitting
// this legitimately has more unlisted people than a single event plausibly needs, and the queue
// drains as soon as they're reviewed.
const MAX_PENDING_SUGGESTIONS = 10;

export async function suggestPersonProfile(
  name: string,
  kind: "teacher" | "organizer",
): Promise<{ success: boolean; profileId?: string; error?: string }> {
  const trimmed = name.trim();
  if (!trimmed) {
    return { success: false, error: "Name is required." };
  }
  if (trimmed.length > MAX_SUGGESTED_NAME) {
    return { success: false, error: "That name is too long." };
  }
  // The union type is a compile-time promise, and this is reachable as a plain HTTP endpoint
  // with a JSON body, so narrow it at runtime the same way /api/admin/profiles does.
  const resolvedKind = kind === "organizer" ? "organizer" : "teacher";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: "You are not signed in." };
  }

  const admin = createAdminClient();

  // Must own a profile, matching createEvent's gate. Both real entry points guarantee it
  // (/events/new redirects to /dashboard/claim without one, and editing requires being the
  // event's owner or a linked organizer), so this costs no legitimate caller anything while
  // keeping a fresh throwaway account from reaching an admin-client insert at all. It also
  // doubles as the enrichment breadcrumb: who suggested this, if it needs a follow-up question.
  const { data: submitter } = await admin
    .from("profiles")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!submitter) {
    return { success: false, error: "Create your own profile before suggesting other people." };
  }

  const { count: pending } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("source", "organizer_submitted")
    .eq("visibility", "shadow")
    .eq("source_id", submitter.id);
  if ((pending ?? 0) >= MAX_PENDING_SUGGESTIONS) {
    return {
      success: false,
      error: "You have several suggested people waiting for review already. We'll get to those first.",
    };
  }

  const slug = await uniqueProfileSlug(admin, trimmed);
  const { data: inserted, error } = await admin
    .from("profiles")
    .insert({
      name: trimmed,
      slug,
      is_teacher: resolvedKind === "teacher",
      is_organizer: resolvedKind === "organizer",
      source: "organizer_submitted",
      source_id: submitter.id,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return { success: false, error: error?.message ?? "Could not create profile." };
  }

  notifyAdminNewPersonSuggestion(trimmed, resolvedKind).catch(() => {});

  return { success: true, profileId: inserted.id };
}

// Same admin topic as new-profile notifications (dashboard/new-profile/actions.ts) — both land
// in the same /admin/profiles/pending queue. No personal data (I-159): the submitter isn't named.
async function notifyAdminNewPersonSuggestion(name: string, kind: "teacher" | "organizer") {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const threadId = process.env.TELEGRAM_PROFILE_THREAD_ID
    ? Number(process.env.TELEGRAM_PROFILE_THREAD_ID)
    : undefined;

  const text = [
    `An organizer suggested a ${kind} who isn't listed yet: "${name}".`,
    "Review: https://citreasurehunt.com/admin/profiles/pending",
  ].join("\n");

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      ...(threadId ? { message_thread_id: threadId } : {}),
      text,
      link_preview_options: { is_disabled: true },
    }),
  });
}

// I-166 F3: notifyAdminTeacherAdded moved to lib/notify.ts. It was exported from this module,
// which carries "use server", and every export in such a module is a callable endpoint whose
// caller's authorization does not protect it. It is server-only, so it now lives in a plain
// module where it cannot become one by accident.

// ── I-192 stage 3: step 1 of the three-step event flow ─────────────────────────────────────────
//
// /events/new, for everyone. A short form (what, when, where, link) saved as a pending event
// before anyone signs in. Who the submitter is decides how it is written:
//   - signed in with a profile, ticking "I organize it" and/or "I teach at it": their own event
//     (events.user_id, RLS client), linked by role; a trusted organizer still auto-publishes.
//     Next: the edit form (step 3) for the details.
//   - signed in, neither ticked, or no profile (a volunteer passing an event on): a shared
//     submission, no owner. Next: thank-you.
//   - signed out: a shared submission with a ticket. Next: step 2 ("who are you?"), where an
//     organizer or teacher signs in and claims it (lib/event-submission-claim.ts).
// Details for review that never go public (role, own email, source link, pasted post text) are in
// event_submissions (service role only).

export type EventStep1Input = {
  title: string;
  type: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  /** I-191: in_person (default) | online. Hybrid is set by admins only. */
  format?: string;
  /** I-191: asked only for an online event, which has no place to detect it from. */
  timezone?: string;
  /** I-191: an online course without dates (start anytime). */
  selfPaced?: boolean;
  city: string;
  country: string;
  venueId: string | null;
  venueLabel: string;
  venueName: string;
  venueAddress: string;
  sourceUrl: string;
  pastedText: string;
  discipline: string[];
  repeat: OrganizerEventFormData["repeat"];
  repeatUntil: string;
  repeatDates: string;
  dropIn: OrganizerEventFormData["dropIn"];
  /** Signed in with a profile only; ignored otherwise. Empty = just sharing. */
  roles: SubmitterRole[];
  /** Signed out only. */
  turnstileToken?: string;
  /** Set after the submitter has seen the "this looks already listed" notice. */
  confirmDuplicate?: boolean;
  /** A flyer is chosen; it is uploaded right after with flyerTicket. */
  hasFlyer?: boolean;
};

type FlyerUpload = { eventId: string; flyerTicket: string | null };
export type EventStep1Result =
  | ({ ok: true; next: "edit"; slug: string; published: boolean; warning?: string } & FlyerUpload)
  | ({ ok: true; next: "thanks"; title: string } & FlyerUpload)
  | ({ ok: true; next: "who"; ticket: string; title: string } & FlyerUpload)
  | { ok: false; error: string; duplicate?: { title: string; slug: string } };

// Signed-out shared submissions, all submitters together, per 24 hours.
const ANONYMOUS_EVENTS_PER_DAY = 30;
// Per signed-in account, per 24 hours. Accounts are free, so without this a throwaway one could
// fill the review queue (and the admin pings, and hidden venues) with no Turnstile in the way.
// Real use peaks at one a day; trusted organizers are exempt (I-165 November delta review).
const SIGNED_IN_EVENTS_PER_DAY = 10;

export async function submitEventStep1(input: EventStep1Input): Promise<EventStep1Result> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const admin = createAdminClient();

  let profile: { id: string; is_trusted: boolean } | null = null;
  if (user) {
    const { data } = await supabase.from("profiles").select("id, is_trusted").eq("user_id", user.id).maybeSingle();
    profile = data ?? null;
  }
  const roles: SubmitterRole[] =
    user && profile
      ? (["organizer", "teacher"] as const).filter((r) => (input.roles ?? []).includes(r))
      : [];

  if (user && !profile?.is_trusted) {
    const { count } = await admin
      .from("event_submissions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", new Date(Date.now() - 86400_000).toISOString());
    if ((count ?? 0) >= SIGNED_IN_EVENTS_PER_DAY) {
      return {
        ok: false,
        error: "You've added a lot of events today. Please try again tomorrow, or send the rest to hello@citreasurehunt.com.",
      };
    }
  }

  if (!user) {
    if (!(await verifyTurnstile(input.turnstileToken))) {
      return { ok: false, error: "The spam check didn't go through. Please try again." };
    }
    const { count } = await admin
      .from("event_submissions")
      .select("id", { count: "exact", head: true })
      .is("user_id", null)
      .gte("created_at", new Date(Date.now() - 86400_000).toISOString());
    if ((count ?? 0) >= ANONYMOUS_EVENTS_PER_DAY) {
      return {
        ok: false,
        error: "We've had a lot of new events today. Please try again tomorrow, or send the link to hello@citreasurehunt.com.",
      };
    }
  }

  const sourceUrl = safeExternalUrl(String(input.sourceUrl ?? "").trim().slice(0, 500));
  if (!sourceUrl) {
    return { ok: false, error: "Please add a link to the event: its website, Facebook event or a post about it." };
  }
  const pastedText = String(input.pastedText ?? "").trim().slice(0, 5000);

  // I-191: "Online" (or Zoom, virtual...) typed as the city means an online program.
  // Hybrid is admin-only for now (I-191), so a new submission is either online or in person.
  const format =
    input.selfPaced || looksOnline(String(input.city ?? "")) || normalizeEventFormat(input.format) === "online"
      ? "online"
      : "in_person";
  const rawData: OrganizerEventFormData = {
    ...createEmptyOrganizerEventFormData(),
    title: String(input.title ?? "").slice(0, 200),
    type: input.type,
    startDate: input.startDate,
    endDate: input.endDate || input.startDate,
    startTime: input.startTime ?? "",
    endTime: input.endTime ?? "",
    format,
    selfPaced: format === "online" && Boolean(input.selfPaced),
    timezone: format === "online" ? String(input.timezone ?? "").slice(0, 60) : "",
    city: format === "online" ? "" : String(input.city ?? "").slice(0, 120),
    country: format === "online" ? "" : input.country ?? "",
    venueId: input.venueId,
    venueLabel: input.venueLabel ?? "",
    venueName: String(input.venueName ?? "").slice(0, 150),
    venueAddress: String(input.venueAddress ?? "").slice(0, 300),
    discipline: Array.isArray(input.discipline) && input.discipline.length ? input.discipline : ["contact_improvisation"],
    repeat: input.repeat ?? "",
    repeatUntil: input.repeatUntil ?? "",
    repeatDates: input.repeatDates ?? "",
    dropIn: input.dropIn ?? "",
    linkItems: [{ type: guessLinkType(sourceUrl), url: sourceUrl }],
  };
  const data = applySelfPacedDates(rawData, new Date().toISOString().slice(0, 10), ONLINE_FREE_UNTIL);
  if (!(EVENT_TYPE_OPTIONS as readonly string[]).includes(data.type)) {
    return { ok: false, error: "Please pick a type." };
  }
  if (data.discipline.length > MAX_PUBLIC_PRACTICES) {
    return { ok: false, error: `Please pick up to ${MAX_PUBLIC_PRACTICES} practices.` };
  }
  const validationError = validateOrganizerEvent(data, {
    enforceMinDuration: true,
    optionalSingleDayTime: roles.length === 0,
  });
  if (validationError) return { ok: false, error: validationError };

  // Already listed? Same link, or same title on the same start date. Shown once; the submitter can
  // go ahead anyway (a second edition, a different event behind the same Facebook page).
  if (!input.confirmDuplicate) {
    const [match] = await findListedEvents({ sourceUrl, title: data.title, startDate: data.startDate });
    if (match) {
      return {
        ok: false,
        error: "This event may already be listed.",
        duplicate: { title: match.title, slug: match.slug },
      };
    }
  }

  const owner = user && profile && roles.length ? { userId: user.id, profile } : null;
  const result = await insertSubmittedEvent(data, {
    db: owner ? supabase : admin,
    userId: owner?.userId ?? null,
    profile: owner?.profile ?? null,
    roles,
    source: owner ? "self_submitted" : "web_share",
    deferPublish: Boolean(input.hasFlyer),
  });
  if (!result.ok) return { ok: false, error: result.error };

  const { error: submissionError } = await admin.from("event_submissions").insert({
    event_id: result.eventId,
    roles,
    user_id: user?.id ?? null,
    source_url: sourceUrl,
    pasted_text: pastedText || null,
    claimed_at: user ? new Date().toISOString() : null,
  });
  if (submissionError) console.error("event_submissions insert failed:", submissionError.message);

  const flyer: FlyerUpload = {
    eventId: result.eventId,
    flyerTicket: input.hasFlyer ? createEventFlyerTicket(result.eventId) : null,
  };
  if (owner) {
    return { ok: true, next: "edit", slug: result.slug, published: result.published, warning: result.warning, ...flyer };
  }
  if (user) return { ok: true, next: "thanks", title: result.title, ...flyer };
  return { ok: true, next: "who", ticket: createEventSubmitTicket(result.eventId), title: result.title, ...flyer };
}

// Step 2, "I'm just sharing it", signed out: the optional own email, for questions only. Only for
// the browser holding the ticket, and only while nobody has claimed the submission.
// The newsletter box is a separate, unticked opt-in (never a condition of passing the event on).
// EmailOctopus sends the confirmation email; nothing is sent before the person confirms.
export async function saveSharedSubmission(
  eventId: string,
  ticket: string,
  email: string,
  newsletter = false,
): Promise<{ ok: true; newsletter: "pending" | "already" | null } | { ok: false; error: string }> {
  if (!verifyEventSubmitTicket(eventId, ticket)) {
    return { ok: false, error: "This link has expired. Your event is saved; thank you!" };
  }
  const address = String(email ?? "").trim().slice(0, 200);
  if (address && !BARE_EMAIL.test(address)) {
    return { ok: false, error: "This doesn't look like an email address." };
  }
  if (newsletter && !address) {
    return { ok: false, error: "Add your email address for the newsletter, or untick the box." };
  }
  if (address) {
    await createAdminClient()
      .from("event_submissions")
      .update({ email: address })
      .eq("event_id", eventId)
      .is("user_id", null);
  }
  let subscribed: "pending" | "already" | null = null;
  if (newsletter && address) {
    const result = await subscribeToNewsletter(address, "share");
    if (result === "pending" || result === "already") subscribed = result;
  }
  return { ok: true, newsletter: subscribed };
}
