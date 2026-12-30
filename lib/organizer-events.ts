// Shared types + pure helpers for the organizer-facing event form (/events/new,
// /events/[slug]/edit). Reuses the admin item shapes but is intentionally a smaller
// field set — no status/hide/cancelled/organizer-linking controls (those stay admin-only).
// Teacher-linking is the one exception: create mode collects it locally (see
// OrganizerTeacherItem) since organizers otherwise had no way to add a teacher until after
// their event already existed (found live 2026-07-22).

import { normalizeAvailability, type EventAvailability } from "@/lib/event-availability";
import { type EventFormat, normalizeEventFormat } from "@/lib/event-display";
import type { AdminLinkItem, AdminPriceItem } from "./admin-events";
import { normalizePriceDate, priceDatesError } from "./price-dates";
import { COUNTRIES } from "./countries";
import { safeExternalUrl } from "./url-safety";
import { isPhoneContactUrl, type PhoneContactInput } from "./phone-contacts";
import { addDays, daysBetween, parseDateList } from "./date-list";
import { sanitizeAccommodation, sanitizeFeatures } from "./event-features";

export { EVENT_TYPE_OPTIONS, LINK_TYPE_OPTIONS, TEACHER_ROLE_OPTIONS } from "./admin-events";
export type { AdminLinkItem, AdminPriceItem };

export type OrganizerTeacherItem = {
  profileId: string;
  name: string;
  role: string;
};

// Level is a free-text column. Canonical set (unified 2026-07-03): "all_levels" is the
// single "everyone welcome" value; open_level/mixed/intermediate_plus were migrated away.
export const LEVEL_OPTIONS = ["", "all_levels", "beginner", "intermediate", "advanced"] as const;

// Multi-select checkboxes (like discipline) instead of a free-text "en, de" field — the free-text
// version silently stored whatever the organizer typed ("English") instead of an ISO code, only
// caught downstream by a name→code guess-map. A closed list removes the guessing entirely. Covers
// the languages that actually recur across current events/organizers (checked live 2026-08-18);
// "Other" keeps a free-text escape hatch rather than blocking a genuine gap.
export const LANGUAGE_OPTIONS = [
  { code: "en", label: "English" },
  { code: "de", label: "German" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "it", label: "Italian" },
  { code: "pt", label: "Portuguese" },
  { code: "pl", label: "Polish" },
  { code: "cs", label: "Czech" },
  { code: "nl", label: "Dutch" },
  { code: "he", label: "Hebrew" },
  { code: "da", label: "Danish" },
  { code: "hu", label: "Hungarian" },
  { code: "sv", label: "Swedish" },
  { code: "tr", label: "Turkish" },
  { code: "zh", label: "Mandarin" },
  { code: "ja", label: "Japanese" },
] as const;

const KNOWN_LANGUAGE_CODES: Set<string> = new Set(LANGUAGE_OPTIONS.map((l) => l.code));

// Global timezone coverage, roughly ordered west→east, with Europe first (CI events
// skew European). The form shows each zone's live UTC offset and keeps the event's
// current value even if it's not listed, so edits never drop it. IANA names are stored
// (DST-aware) — a bare "GMT+6" would be wrong half the year.
export const TIMEZONE_OPTIONS = [
  // Europe
  "Europe/London",
  "Europe/Lisbon",
  "Europe/Berlin",
  "Europe/Paris",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Zurich",
  "Europe/Vienna",
  "Europe/Prague",
  "Europe/Warsaw",
  "Europe/Athens",
  "Europe/Stockholm",
  "Europe/Helsinki",
  "Europe/Bucharest",
  "Europe/Istanbul",
  "Europe/Moscow",
  // Americas
  "America/Sao_Paulo",
  "America/Argentina/Buenos_Aires",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Mexico_City",
  "America/Bogota",
  "America/Toronto",
  // Africa & Middle East
  "Africa/Casablanca",
  "Africa/Lagos",
  "Africa/Cairo",
  "Africa/Johannesburg",
  "Asia/Jerusalem",
  "Asia/Dubai",
  // Asia
  "Asia/Kolkata",
  "Asia/Kathmandu",
  "Asia/Dhaka",
  "Asia/Bangkok",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  // Oceania & Pacific
  "Australia/Perth",
  "Australia/Sydney",
  "Pacific/Auckland",
  "Pacific/Honolulu",
] as const;

export type OrganizerEventFormData = {
  title: string;
  type: string;
  startDate: string;
  endDate: string;
  // HH:MM, optional. I-170: for a single-day event this is the whole schedule; for a short
  // multi-day block (workshop, lab, etc.) these are the first day's start and the last day's
  // end, matching formatTimeRange()'s existing "starts X first day, ends Y last day" phrasing
  // in lib/events.ts — not a daily-repeating window, since the schema has no day-of-week
  // concept (that's I-171's recurrence work, not this one's).
  startTime: string;
  endTime: string;
  timezone: string;
  // I-191: in_person | online | hybrid. Online hides the location fields and stores no place.
  format: EventFormat;
  // I-191: an online course without dates (start anytime). Online only; the server sets its dates
  // to the listing period (applySelfPacedDates).
  selfPaced: boolean;
  city: string;
  country: string;
  venueId: string | null;
  venueLabel: string;
  // Free text when no listed venue is picked: the place's name and its street address, kept
  // apart so the address alone can be geocoded (I-181). Stored as address.venue_name/.full.
  venueName: string;
  venueAddress: string;
  contactEmail: string;
  description: string;
  imageUrl: string;
  level: string;
  // Closed multi-select against LANGUAGE_OPTIONS, plus a free-text escape hatch for anything
  // not in that list (e.g. a language that hasn't come up in the DB yet).
  languages: string[];
  languagesOther: string;
  // I-184: closed checkbox lists from lib/event-features.ts, no free text. Room types only
  // count when "residential" is ticked (sanitizeAccommodation clears them otherwise).
  features: string[];
  accommodationType: string[];
  // Multi-select checkboxes against known values only — no free text, so the
  // taxonomy only grows through admin/addevent-vetted additions (2026-07-05 decision).
  discipline: string[];
  cancelled: boolean;
  cancelledText: string;
  // I-199: "" = open or unknown.
  availability: EventAvailability | "";
  priceItems: AdminPriceItem[];
  // price.notes, see buildPrice().
  priceNotes: string;
  linkItems: AdminLinkItem[];
  // Gated phone/WhatsApp contacts (entity_phone_contacts). Not on the events row, so eventRowToFormData
  // leaves this empty and the edit page fills it via getEntityPhoneContacts, like the contact email.
  phoneContacts: PhoneContactInput[];
  // Create mode only — edit mode manages this live via TeacherManager, which needs a real
  // event id that doesn't exist yet at this point. Always empty when hydrated from an
  // existing event (see eventRowToFormData); createEvent is the only consumer.
  teachers: OrganizerTeacherItem[];
  // Same create-mode-only reasoning as teachers, added 2026-09-19: additional organizers
  // beyond the submitter, who is always linked as lead separately in createEvent. `role` is
  // carried for shape reuse with teachers but ignored on write — createEvent always inserts
  // these as 'lead' (co-organizer was abolished as a distinct role, see feedback memory).
  organizers: OrganizerTeacherItem[];
  // I-171 Stage 4, create mode only: further dates of the same event. The form's own start/end
  // date is the first occurrence; createEvent turns the rest into a recurring series
  // (lib/series.ts). "" = one-off.
  repeat: RepeatMode;
  repeatUntil: string;
  repeatDates: string;
  // I-171 DEC-8, create mode, repeating classes only: can people book single dates (drop-in)?
  // "no" makes the dates the sessions of ONE listing, a class series booked as a whole, instead
  // of one listing per date. "" = not answered yet (required before a repeating class submits).
  dropIn: DropInAnswer;
};

export type DropInAnswer = "" | "yes" | "no";

// Practices an organizer can pick on the public forms (step 1 and the edit form), decided
// 2026-11-04: 759 of 765 listed events had three or fewer. The admin form has no limit, and an
// event that already has more keeps them; only adding beyond the limit is blocked.
export const MAX_PUBLIC_PRACTICES = 3;

// A repeating class booked as a whole: one row, its dates stored as segments (DEC-8).
export function isClosedClassSeries(data: Pick<OrganizerEventFormData, "type" | "repeat" | "dropIn">) {
  return data.type === "class" && Boolean(data.repeat) && data.dropIn === "no";
}

// A closed class series has a fixed end and nothing to roll forward, so it may run longer than
// the drop-in horizon: a school-year course is about 9 months.
export const CLOSED_SERIES_HORIZON_DAYS = 366;
export const CLOSED_SERIES_MAX_DATES = 60;

export type RepeatMode = "" | "weekly" | "biweekly" | "dates";

export const REPEAT_OPTIONS: Array<{ value: RepeatMode; label: string }> = [
  { value: "", label: "No, a one-off event" },
  { value: "weekly", label: "Every week" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "dates", label: "On specific dates" },
];

// Rolling horizon (I-171 Stage 1): dates are materialised at most ~6 months ahead, so a weekly
// jam doesn't fill the calendar with a year of rows nobody has confirmed. Extending later is a
// matter of adding dates; staleness (Stage 5) will handle series that quietly stop.
export const REPEAT_HORIZON_DAYS = 183;
export const REPEAT_MAX_DATES = 30;
// I-198: the longest one date of a repeating event, or a one-off jam/class, may run (end date minus
// start date). A week minus a day: room for an overnight jam or a weekend, never a series.
export const MAX_DAYS_PER_DATE = 6;

// I-171 DEC-3b: "Repeat until" may be "keeps going" instead of a date (Michal Gregulec, 2026-11-11:
// an arbitrary end date is one he'd forget). The form then fills the six-month horizon and the
// series stores its pattern, so a confirmed renewal can generate the next six months
// (lib/series-renewal.ts). Stored in repeatUntil as this sentinel, never as a date.
export const REPEAT_ONGOING = "ongoing";

export function isOngoingRepeat(data: Pick<OrganizerEventFormData, "repeat" | "repeatUntil">) {
  return (data.repeat === "weekly" || data.repeat === "biweekly") && data.repeatUntil === REPEAT_ONGOING;
}

// RRULE for event_series.recurrence_rule. Only the two patterns the form offers.
export function recurrenceRuleFor(repeat: RepeatMode): string | null {
  if (repeat === "weekly") return "FREQ=WEEKLY;INTERVAL=1";
  if (repeat === "biweekly") return "FREQ=WEEKLY;INTERVAL=2";
  return null;
}

export function createEmptyOrganizerEventFormData(): OrganizerEventFormData {
  return {
    title: "",
    type: "workshop",
    startDate: "",
    endDate: "",
    startTime: "",
    endTime: "",
    timezone: "", // no default — see the blank <option> in event-form.tsx for why
    format: "in_person",
    selfPaced: false,
    city: "",
    country: "",
    venueId: null,
    venueLabel: "",
    venueName: "",
    venueAddress: "",
    contactEmail: "",
    description: "",
    imageUrl: "",
    level: "",
    languages: [],
    languagesOther: "",
    features: [],
    accommodationType: [],
    teachers: [],
    organizers: [],
    repeat: "",
    repeatUntil: "",
    repeatDates: "",
    dropIn: "",
    discipline: ["contact_improvisation"],
    cancelled: false,
    cancelledText: "",
    availability: "",
    priceItems: [],
    priceNotes: "",
    linkItems: [],
    phoneContacts: [],
  };
}

// ── Parsing (form → DB) ────────────────────────────────────────────────────

// All currencies are stored ×100 (minor units); the display layer divides by 100.
//
// No "|| EUR" fallback on a missing currency (removed 2026-08-18) — that silently mislabeled
// every price as EUR whenever the currency picker was left untouched, which happened across 4
// real submissions (all DKK/HUF events saved as EUR). A row with an amount but no currency is
// dropped rather than guessed: a visibly missing price tier gets noticed and fixed on the event
// page; a wrong-but-plausible-looking currency does not.
//
// The one place that builds events.price items from a form (organizer action, both admin routes, the
// assistant tool). The admin routes had their own copies until I-211; a field missing here is
// deleted by the next save.
export function parsePriceItems(items: AdminPriceItem[]) {
  return items
    // A row with an amount but no currency is the broken middle case (see comment above) —
    // drop it before mapping rather than guess a currency for it.
    .filter((item) => !(item.amount.trim() && !item.currency.trim()))
    .map((item) => {
      const amount = item.amount.trim();
      const currency = item.currency.trim();
      const hasValidAmount = Boolean(amount) && Boolean(currency);
      const validFrom = normalizePriceDate(item.validFrom);
      const validThrough = normalizePriceDate(item.validThrough);
      return {
        amount: hasValidAmount ? Math.round(Number.parseFloat(amount) * 100) : null,
        currency: hasValidAmount ? currency : undefined,
        description: item.description.trim() || undefined,
        // Left out when empty, so an untouched older price still compares as unchanged.
        ...(validFrom && { valid_from: validFrom }),
        ...(validThrough && { valid_through: validThrough }),
      };
    })
    .filter((item) => item.amount !== null || item.description);
}

// A bare email address ("cicopenhagen@gmail.com") typed into the URL field — found live
// 2026-08-18, 3 of 4 submissions from one organizer put contact_email's value here too, since
// the field is a plain text input with no format hint beyond a placeholder.
//
// First fix (same day) auto-prefixed "mailto:" so it wasn't a dead link — wrong: `links` is
// rendered as a plain, public <a> tag, while contact_email is Turnstile-gated + rate-limited
// (lib/protected-email-action.ts, email_reveal_log). Silently promoting a bare email into
// `links` would ship it unprotected, defeating the exact scraping protection that field exists
// for. extractBareEmailFromLinks() in actions.ts pulls it out and routes it to contact_email
// instead — parseLinkItems just drops what's left behind (never stores an email as a link).
export const BARE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseLinkItems(items: AdminLinkItem[]) {
  return items
    .map((item) => ({
      type: item.type.trim() || "website",
      url: item.url.trim(),
      ...(item.label?.trim() ? { label: item.label.trim() } : {}),
    }))
    .filter((item) => item.url && !BARE_EMAIL.test(item.url))
    // Same reasoning as BARE_EMAIL: a wa.me / t.me/+<digits> / signal.me / tel: link carries a phone
    // number, and `links` is public. resolvePhoneContacts() in the save action moves it into the gated
    // entity_phone_contacts instead; here it is only kept out of `links`.
    .filter((item) => !isPhoneContactUrl(item.url))
    // I-165: scheme allowlist, http/https only. Runs after the BARE_EMAIL filter above so a bare
    // address is still routed to contact_email by extractBareEmailFromLinks rather than being
    // dropped here as an unparseable link.
    .map((item) => ({ ...item, url: safeExternalUrl(item.url) }))
    .filter((item): item is { type: string; url: string; label?: string } => item.url !== null);
}

export function normalizeJsonItems<T>(items: T[]) {
  return items.length ? { items } : null;
}

// events.price: {items, notes}. The free-text note ("meals self-catered", "€10/night to sleep in the
// studio") was dropped by every form save until 2026-10-23, since all three save paths wrote only
// {items}. Shared by the organizer action and both admin routes so none of them can drop it again.
export function buildPrice<T>(items: T[], notes: string | null | undefined) {
  const note = (notes ?? "").trim();
  if (!items.length && !note) return null;
  return { ...(items.length > 0 && { items }), ...(note && { notes: note }) };
}

// languages is already ISO codes from the checkbox picker (LANGUAGE_OPTIONS) — this just merges
// in the free-text "Other" field, comma-split and lowercased, without re-guessing anything the
// picker already got right. Replaces the earlier name→code guess-map approach (2026-08-18):
// organizers typed full names ("English") into a free-text field despite the "en, de"
// placeholder, so the closed picker removes the guessing rather than papering over it.
export function parseLanguages(codes: string[], other: string): string[] | null {
  const extra = other
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const parts = [...new Set([...codes, ...extra])];
  return parts.length ? parts : null;
}

// ── Prefill (DB → form) ────────────────────────────────────────────────────

type EventRowForForm = {
  title: string;
  type: string;
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  timezone: string | null;
  format?: string | null;
  self_paced?: boolean | null;
  city: string | null;
  country: string | null;
  address: { venue_name?: string; full?: string } | null;
  contact_email: string | null;
  venue_id: string | null;
  venues: { id: string; name: string; city: string; country: string } | null;
  description: string | null;
  image_url: string | null;
  level: string | null;
  language: string[] | null;
  features: string[] | null;
  accommodation_type: string[] | null;
  discipline: string[] | null;
  cancelled: boolean | null;
  cancelled_text: string | null;
  availability: string | null;
  price: { items?: Array<{ amount?: number | null; currency?: string; description?: string; valid_from?: string; valid_through?: string }>; notes?: string; note?: string } | null;
  links: { items?: Array<{ type?: string; url?: string; label?: string }> } | null;
};

export function eventRowToFormData(row: EventRowForForm): OrganizerEventFormData {
  return {
    title: row.title ?? "",
    type: row.type ?? "workshop",
    startDate: row.start_date ?? "",
    endDate: row.end_date ?? "",
    // Stored HH:MM:SS → HH:MM for the <input type="time"> in event-form.tsx.
    startTime: row.start_time?.slice(0, 5) ?? "",
    endTime: row.end_time?.slice(0, 5) ?? "",
    timezone: row.timezone ?? "Europe/Berlin",
    format: normalizeEventFormat(row.format),
    selfPaced: normalizeEventFormat(row.format) === "online" && Boolean(row.self_paced),
    city: row.city ?? "",
    country: row.country ?? "",
    venueId: row.venue_id ?? null,
    venueLabel: row.venues ? `${row.venues.name} — ${row.venues.city}, ${row.venues.country}` : "",
    venueName: row.address?.venue_name ?? "",
    venueAddress: row.address?.full ?? "",
    contactEmail: row.contact_email ?? "",
    description: row.description ?? "",
    imageUrl: row.image_url ?? "",
    level: row.level ?? "",
    languages: (row.language ?? []).filter((l) => KNOWN_LANGUAGE_CODES.has(l)),
    languagesOther: (row.language ?? []).filter((l) => !KNOWN_LANGUAGE_CODES.has(l)).join(", "),
    // Legacy free-text values outside the vocabulary are left out here, so saving the form
    // drops them. sanitizeFeatures applies the same rule server-side.
    features: sanitizeFeatures(row.features, row.type) ?? [],
    accommodationType: sanitizeAccommodation(row.accommodation_type, row.features) ?? [],
    // Defensive fallback only — every real event has discipline set since the 2026-07-04
    // cleanup; a NULL here would mean a new insert path forgot to set it.
    discipline: row.discipline?.length ? row.discipline : ["contact_improvisation"],
    cancelled: row.cancelled ?? false,
    cancelledText: row.cancelled_text ?? "",
    availability: normalizeAvailability(row.availability) ?? "",
    priceItems: (row.price?.items ?? []).map((p) => ({
      // Stored minor units → back to major units for editing.
      amount: p.amount != null ? String(p.amount / 100) : "",
      currency: p.currency ?? "EUR",
      description: p.description ?? "",
      validFrom: normalizePriceDate(p.valid_from) ?? "",
      validThrough: normalizePriceDate(p.valid_through) ?? "",
    })),
    priceNotes: row.price?.notes ?? row.price?.note ?? "",
    linkItems: (row.links?.items ?? []).map((l) => ({
      type: l.type ?? "website",
      url: l.url ?? "",
      ...(l.label ? { label: l.label } : {}),
    })),
    // Edit mode manages teachers live via TeacherManager, not this field — see its comment
    // on OrganizerEventFormData.
    teachers: [],
    organizers: [],
    phoneContacts: [],
    repeat: "",
    repeatUntil: "",
    repeatDates: "",
    dropIn: "",
  };
}

// The further dates a create-mode submission repeats on, not including its own start date.
// Pure, so the form can preview exactly what the server will create.
export function computeRepeatDates(
  data: Pick<OrganizerEventFormData, "startDate" | "repeat" | "repeatUntil" | "repeatDates"> &
    Partial<Pick<OrganizerEventFormData, "type" | "dropIn">>,
): {
  dates: string[];
  error: string | null;
} {
  if (!data.repeat || !data.startDate) return { dates: [], error: null };
  const closed = isClosedClassSeries({ type: data.type ?? "", repeat: data.repeat, dropIn: data.dropIn ?? "" });
  const horizonDays = closed ? CLOSED_SERIES_HORIZON_DAYS : REPEAT_HORIZON_DAYS;
  const maxDates = closed ? CLOSED_SERIES_MAX_DATES : REPEAT_MAX_DATES;
  const horizonEnd = addDays(data.startDate, horizonDays);

  let dates: string[];
  if (data.repeat === "dates") {
    const { dates: parsed, invalid } = parseDateList(data.repeatDates);
    if (invalid.length) return { dates: [], error: `Not a date: ${invalid.join(", ")}. Use 2026-11-07 or 07.11.2026.` };
    dates = parsed.filter((d) => d !== data.startDate);
    if (dates.some((d) => d < data.startDate)) {
      return { dates: [], error: "The other dates should come after the first date." };
    }
    if (dates.some((d) => d > horizonEnd)) {
      return {
        dates: [],
        error: closed
          ? "A class series can run up to a year from its first date."
          : "Add dates up to about 6 months ahead. You can add later ones nearer the time.",
      };
    }
  } else {
    const ongoing = data.repeatUntil === REPEAT_ONGOING;
    if (ongoing && closed) {
      return { dates: [], error: "A class series booked as a whole needs its last date." };
    }
    if (!data.repeatUntil) return { dates: [], error: "Pick the last date it repeats until, or that it keeps going." };
    if (!ongoing && data.repeatUntil <= data.startDate) {
      return { dates: [], error: "The repeat-until date should come after the first date." };
    }
    const until = ongoing || data.repeatUntil >= horizonEnd ? horizonEnd : data.repeatUntil;
    const step = data.repeat === "weekly" ? 7 : 14;
    dates = [];
    for (let offset = step; daysBetween(data.startDate, until) >= offset; offset += step) {
      dates.push(addDays(data.startDate, offset));
    }
  }

  if (!dates.length) return { dates: [], error: "Add at least one more date, or choose a one-off event." };
  if (dates.length > maxDates) {
    return {
      dates: [],
      error: closed
        ? `That's ${dates.length + 1} sessions. A class series can have up to ${maxDates + 1}.`
        : `That's ${dates.length + 1} dates. Add up to ${maxDates + 1} for now, you can add more later.`,
    };
  }
  return { dates, error: null };
}

// Validation shared by create + edit. `enforceMinDuration` is only passed true from
// createEvent. Until 2026-09-18 this flatly blocked any same-day submission (2026-07-05
// decision) because neither the organizer nor admin web forms captured start/end time of day,
// and a single-day listing without a time is barely usable (I-170). Now: a same-day event for a
// one-off format is allowed once it has a start time — the actual problem the 2026-07-05 guard
// was standing in for. Editing
// an existing event never re-checks this, so already-linked single-day events (added via
// /addevent or admin) stay editable.
export function validateOrganizerEvent(
  data: OrganizerEventFormData,
  // optionalSingleDayTime (I-192): someone passing on an event they saw often has no start time;
  // review fills it in. Organizers and teachers still give one.
  options?: { enforceMinDuration?: boolean; optionalSingleDayTime?: boolean }
): string | null {
  if (!data.title.trim()) return "Title is required.";
  if (!data.startDate) return "Start date is required.";
  if (!data.endDate) return "End date is required.";
  if (data.endDate < data.startDate) return "End date can't be before the start date.";
  if (options?.enforceMinDuration && !options.optionalSingleDayTime && data.endDate === data.startDate) {
    if (!data.startTime.trim()) {
      return "Add a start time for a single-day event.";
    }
  }
  // I-171 Stage 4: jam/class were blocked here until repeating dates existed. They're now
  // submittable like any other type, as a one-off or with further dates (computeRepeatDates).
  if (options?.enforceMinDuration && data.repeat) {
    if (data.type === "class" && !data.dropIn) {
      return "Say whether people can come to single dates (drop-in), or only book the whole series.";
    }
    const { error } = computeRepeatDates(data);
    if (error) return error;
  }
  // I-198: the end date is the end of one date, never of a series. Found live 2026-12-06: a
  // monthly jam was shared with its end date ten years out (meant as "until"), and every date the
  // repeat generator added copied that span. A one-off jam or class runs a few hours; anything
  // longer is a long jam or workshop, or a series entered with repeating dates. Create only, so
  // editing an older row (a class series booked as a whole spans weeks) is never blocked.
  if (options?.enforceMinDuration && data.startDate && data.endDate) {
    const span = daysBetween(data.startDate, data.endDate);
    if (data.repeat && span > MAX_DAYS_PER_DATE) {
      return "The end date is for one date only. Put the last date under Repeat until, or in the list of dates, and keep the end date on the same day as the start (or the next day if it runs overnight).";
    }
    if (!data.repeat && !data.selfPaced && (data.type === "jam" || data.type === "class") && span > MAX_DAYS_PER_DATE) {
      return "A jam or class lasts a few hours. If it repeats, choose how it repeats below instead of a later end date; for several days in a row, pick Long jam, Workshop or Intensive.";
    }
  }
  // I-191: an online program has no place, but it needs a timezone for its dates and live
  // session times (nothing to auto-detect it from).
  // A self-paced course has no live sessions, so no timezone either (applySelfPacedDates sets UTC).
  if (data.format === "online") {
    if (!data.selfPaced && !data.timezone.trim()) return "Pick the timezone your live sessions run in.";
    if (data.timezone.trim()) {
      try {
        new Intl.DateTimeFormat("en", { timeZone: data.timezone.trim() });
      } catch {
        return "Pick a timezone from the list.";
      }
    }
  } else {
    if (!data.city.trim()) return "City is required.";
    if (!data.country.trim()) return "Country is required.";
    // Found live 2026-07-22: the old free-text "2-letter code" field let "UK" (not a real ISO
    // code — "GB" is) straight through, since it happens to match the length check. The form
    // now uses a country-name dropdown, but validate against the real list here too in case the
    // API route is ever hit directly.
    if (!COUNTRIES.some((c) => c.code === data.country.trim().toUpperCase())) {
      return "Select a valid country from the list.";
    }
  }
  // Timezone itself is no longer required here — createEvent/updateEvent auto-derive it
  // from the resolved lat/lng (tz-lookup) when the organizer leaves it blank, and only
  // fall back to asking if geocoding also failed. See actions.ts.
  if (!data.discipline || data.discipline.length === 0) {
    return "Select at least one practice.";
  }
  // Found live 2026-07-22: "Pound"/"pounds" typed into the free-text currency field crashed
  // both the event page and the announce Edge Functions (Intl.NumberFormat throws on a
  // non-ISO-4217 string) — catch it here instead, before it reaches the database.
  for (const item of data.priceItems ?? []) {
    if (!item.currency.trim()) continue;
    try {
      new Intl.NumberFormat("en", { style: "currency", currency: item.currency.trim() });
    } catch {
      return `"${item.currency}" isn't a valid currency code — use the 3-letter ISO code instead (e.g. GBP, EUR, USD).`;
    }
  }
  return priceDatesError(data.priceItems ?? []);
}

// Normalize a 2-letter country code to uppercase for storage.
export function normalizeCountry(value: string) {
  return value.trim().toUpperCase();
}

// I-191: a self-paced online course has no dates of its own. Its row still needs a start and an end
// (every listing, date filter and the archive job run on them), so they become the listing period:
// from the day it is submitted (or its existing start, if earlier) to listedUntil. No times, no
// repeats; the timezone only matters for live sessions, so UTC unless one was given.
export function applySelfPacedDates(data: OrganizerEventFormData, today: string, listedUntil: string): OrganizerEventFormData {
  if (data.format !== "online" || !data.selfPaced) return { ...data, selfPaced: false };
  const start = data.startDate && data.startDate <= today ? data.startDate : today;
  return {
    ...data,
    startDate: start,
    endDate: listedUntil > start ? listedUntil : start,
    startTime: "",
    endTime: "",
    repeat: "",
    repeatUntil: "",
    repeatDates: "",
    timezone: data.timezone.trim() || "UTC",
  };
}
