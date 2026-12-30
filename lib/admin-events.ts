import type { EventAvailability } from "@/lib/event-availability";
import type { PhoneContactInput } from "./phone-contacts";
import { sanitizeAdminPractices } from "./admin-profiles";
import { sanitizeAccommodation, sanitizeFeatures } from "./event-features";
import { normalizeLevel } from "./event-level";
import { DEFAULT_PRACTICE } from "./practices";

export const EVENT_TYPE_OPTIONS = [
  "jam",
  "class",
  "lab",
  "underscore",
  "cdp",
  "performance",
  "lecture",
  "workshop",
  "long_jam",
  "training",
  "festival",
  "camp",
  "retreat",
  "intensive",
  "residency",
  "other",
] as const;

// 'archived' deliberately excluded -- it's set only by the daily pg_cron job
// (published -> archived once end_date passes), never manually by an admin.
export const EVENT_STATUS_OPTIONS = ["draft", "published"] as const;
// Canonical list per ci-treasure-hunt/docs/web/link-types.md (2026-07-06) — keep in sync. This
// cross-repo reference has drifted twice already: deprecated values found live 2026-07-22
// (facebook/info/program from a stale copy of this list -- a self-submitted event picked
// "facebook" for its FB event link because facebook_event wasn't offered), and this comment's own
// path was wrong for weeks (said docs/enrichment/LINK_TYPES.md, a path that never existed) until
// the file was moved out of scripts/enrichment/ to docs/web/ on 2026-08-24 specifically to stop
// this recurring. `facebook_page`/`facebook_group` deliberately excluded here — those
// belong on the teacher/organizer profile, never the event, per link-types.md.
export const LINK_TYPE_OPTIONS = ["website", "registration", "info_pack", "schedule", "facebook_event", "video", "telegram", "whatsapp", "instagram", "youtube", "other"] as const;
// "facilitator" added 2026-09-19: 27 live event_teachers rows use it and announce-format's
// TEACHER_ROLES counts it as a headline teaching role, but it was missing here, so neither the
// organizer form nor the admin form could set it — a facilitator credit silently became "teacher".
export const TEACHER_ROLE_OPTIONS = ["teacher", "facilitator", "assistant", "guest", "musician", "intensive"] as const;
export const ORGANIZER_ROLE_OPTIONS = ["lead", "co-organizer", "hosting_venue"] as const;

export type AdminPriceItem = {
  amount: string;
  currency: string;
  description: string;
  // First and last day the price applies, YYYY-MM-DD or "" (I-211, lib/price-dates.ts).
  validFrom: string;
  validThrough: string;
};

export type AdminLinkItem = {
  type: string;
  url: string;
  // Not editable in either form yet, but carried through a save so a label set on the DB side
  // ("Workshop registration", "Accommodation Level 1") isn't silently dropped by an unrelated edit.
  label?: string;
};

export type AdminPersonItem = {
  profileId: string;
  name: string;
  role: string;
  // City and "not public", shown in the picker only.
  detail?: string;
  hidden?: boolean;
};

// A community credited as organizer (event_organizers.community_id, I-153).
export type AdminCommunityItem = {
  communityId: string;
  name: string;
  role: string;
  detail?: string;
  hidden?: boolean;
};

/**
 * event_organizers rows for the form's community credits, or null when the caller did not send the
 * field, so that a save without it leaves the stored credits alone. Deduped here because the table
 * has no unique constraint on (event_id, community_id).
 */
export function communityCreditRows(eventId: string, items: AdminCommunityItem[] | undefined) {
  if (!Array.isArray(items)) {
    return null;
  }
  const seen = new Set<string>();
  return items
    .filter((item) => !seen.has(item.communityId) && seen.add(item.communityId))
    .map((item) => ({ event_id: eventId, community_id: item.communityId, role: item.role }));
}

export type AdminEventFormData = {
  id: string | null;
  title: string;
  type: string;
  status: string;
  startDate: string;
  endDate: string;
  // HH:MM, optional. I-170: same meaning as the organizer form's fields — for a single-day
  // event the whole schedule, for a multi-day one the first day's start and the last day's
  // end (matching formatTimeRange() in lib/events.ts). Admins previously had no way to set
  // these from the dashboard at all, so an organizer-submitted time could be read but never
  // corrected without going to SQL.
  startTime: string;
  endTime: string;
  timezone: string;
  // I-191: in_person | online | hybrid. Online stores no place (city/country null).
  format: string;
  // I-191: last public day of an online listing (YYYY-MM-DD), "" = no limit. Admins move it when
  // an organizer pays; the daily job hides online listings past it.
  listedUntil: string;
  // I-191: online course without dates. Its end date follows listedUntil on save.
  selfPaced: boolean;
  city: string;
  country: string;
  venueId: string | null;
  venueLabel: string;
  // Same split as the organizer form (I-181): place name and street address, stored as
  // address.venue_name/.full, and only the address is geocoded first.
  venueName: string;
  venueAddress: string;
  contactEmail: string;
  description: string;
  imageUrl: string;
  cancelled: boolean;
  cancelledText: string;
  // I-199: "" = open or unknown.
  availability: EventAvailability | "";
  hide: boolean;
  priceItems: AdminPriceItem[];
  // price.notes, see buildPrice() in lib/organizer-events.ts.
  priceNotes: string;
  linkItems: AdminLinkItem[];
  // Gated phone/WhatsApp contacts (entity_phone_contacts), not a column on events.
  phoneContacts: PhoneContactInput[];
  teachers: AdminPersonItem[];
  organizers: AdminPersonItem[];
  communities: AdminCommunityItem[];
  // I-155: the columns the organizer form already had. Practices are never empty.
  discipline: string[];
  level: string;
  languages: string[];
  // Comma-separated codes that are not in LANGUAGE_OPTIONS.
  languagesOther: string;
  features: string[];
  accommodationType: string[];
  imageCredit: string;
  adminNotes: string;
};

/**
 * The I-155 columns of an events row from a form payload. Only what was sent, so a caller that
 * omits a field never empties it. `stored` keeps curated practice tags the row already has.
 */
export function eventDetailColumns(
  payload: Record<string, unknown>,
  stored: { discipline?: string[] | null } | null,
) {
  const text = (v: unknown) => String(v ?? "").trim() || null;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  const features = sanitizeFeatures(list(payload.features), String(payload.type ?? ""));
  const practices = sanitizeAdminPractices(payload.discipline, stored?.discipline);
  const languages = [
    ...list(payload.languages),
    ...String(payload.languagesOther ?? "").split(","),
  ].map((l) => l.trim().toLowerCase()).filter(Boolean);
  return {
    ...(payload.discipline !== undefined ? { discipline: practices.length ? practices : [DEFAULT_PRACTICE] } : {}),
    ...(payload.level !== undefined ? { level: normalizeLevel(text(payload.level)) } : {}),
    ...(payload.languages !== undefined ? { language: languages.length ? [...new Set(languages)] : null } : {}),
    ...(payload.features !== undefined
      ? { features, accommodation_type: sanitizeAccommodation(list(payload.accommodationType), features) }
      : {}),
    ...(payload.imageCredit !== undefined ? { image_credit: text(payload.imageCredit) } : {}),
    ...(payload.adminNotes !== undefined ? { admin_notes: text(payload.adminNotes) } : {}),
  };
}

export function createEmptyEventFormData(): AdminEventFormData {
  return {
    id: null,
    title: "",
    type: "workshop",
    status: "draft",
    startDate: "",
    endDate: "",
    startTime: "",
    endTime: "",
    timezone: "Europe/Berlin",
    format: "in_person",
    listedUntil: "",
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
    cancelled: false,
    cancelledText: "",
    availability: "",
    hide: false,
    priceItems: [],
    priceNotes: "",
    linkItems: [],
    phoneContacts: [],
    teachers: [],
    organizers: [],
    communities: [],
    discipline: [DEFAULT_PRACTICE],
    level: "",
    languages: [],
    languagesOther: "",
    features: [],
    accommodationType: [],
    imageCredit: "",
    adminNotes: "",
  };
}
