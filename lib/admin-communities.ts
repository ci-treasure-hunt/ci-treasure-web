// I-111: shared shapes + option lists for the community admin editor (and, later, the public Add
// form). Option lists come from the live data on 2026-09-22; see the I-111 spec's "Build spec,
// Stage 1" for which values the public form offers and which are admin-only.

import type { LinkedEntity } from "./admin-links";
import type { PhoneContactInput } from "./phone-contacts";

export const COMMUNITY_TYPES = [
  "General CI Community",
  "Jam Series",
  "Festival",
  "Collective",
  // I-197: schools, associations and practice networks (WABA, an Axis Syllabus hub).
  "Network or Association",
  "Other",
  // Admin-only: a one-person practice belongs on a profile (headcount rule), so the public form
  // doesn't offer this. Kept for the remaining held/legacy rows.
  "Teacher Network or Channel",
] as const;

/**
 * I-197: the type as shown to visitors. "General CI Community" is the stored value for any broad
 * local group; on a community that does not practice CI it reads as a plain "Community".
 */
export function communityTypeLabel(type: string | null, discipline: readonly string[] | null | undefined): string | null {
  if (type === "General CI Community" && discipline?.length && !discipline.includes("contact_improvisation")) {
    return "Community";
  }
  return type;
}

export const ACTIVITY_LEVELS = [
  "Active daily",
  "Weekly or monthly",
  "Seasonal",
  "Several times a year",
  // Admin-only on the public form.
  "Inactive",
  "Overview / aggregator",
] as const;

// What the public Add form offers (the admin-only values above are left out).
export const PUBLIC_COMMUNITY_TYPES = COMMUNITY_TYPES.filter((t) => t !== "Teacher Network or Channel");
export const PUBLIC_ACTIVITY_LEVELS = ACTIVITY_LEVELS.filter(
  (a) => a !== "Inactive" && a !== "Overview / aggregator",
);

export const FOCUS_OPTIONS =["Jams", "Classes", "Workshops", "Festivals", "Other"] as const;

export const FRIENDLINESS_OPTIONS = ["Open for collaboration", "Neutral"] as const;

// Most-used first (the public form shows these as quick picks); the rest follow alphabetically.
export const LANGUAGE_OPTIONS = [
  "English", "Spanish", "German", "French", "Italian", "Portuguese", "Russian", "Dutch",
  "Bulgarian", "Cantonese", "Catalan", "Croatian", "Czech", "Danish", "Estonian", "Finnish",
  "Galician", "Greek", "Hebrew", "Hungarian", "Japanese", "Latvian", "Lithuanian", "Mandarin",
  "Norwegian", "Polish", "Romanian", "Serbian", "Slovak", "Slovene", "Swedish", "Thai", "Turkish",
  "Ukrainian", "Vietnamese",
] as const;

export const COMMUNITY_STATUSES = ["published", "pending", "rejected"] as const;
export type CommunityStatus = (typeof COMMUNITY_STATUSES)[number];

export type AdminCommunityInvite = {
  platform: string;
  url: string;
  published: boolean;
  /** The group's own name for Steve's Telegram chat lists; empty = the community name. */
  label: string;
  /** The link stopped working (weekly check or admin): hidden, and readers are asked for the new one. */
  broken: boolean;
  /** Admin ticked "remove". */
  remove: boolean;
};

export type AdminCommunityFormData = {
  id: string | null;
  name: string;
  slug: string;
  type: string;
  status: CommunityStatus;
  activityLevel: string;
  focus: string[];
  /** I-197: practice tags (communities.discipline). Never empty; CI by default. */
  discipline: string[];
  /** Comma-separated in the form, text[] in the DB. */
  languages: string;
  description: string;
  /** I-111 3a: live photo, set by admin upload or by approving a public submission. */
  imageUrl: string;
  imageCredit: string;

  worldwide: boolean;
  city: string;
  country: string;
  /** Empty = derive from country on save. */
  region: string;
  addressForMap: string;
  lat: string;
  lng: string;

  // Link boxes, run through classifyCommunityLinks on save.
  website: string;
  newsletter: string;
  instagram: string;
  facebookGroup: string;
  facebookPage: string;
  telegramGroup: string;
  telegramChannel: string;
  whatsappGroup: string;
  whatsappChannel: string;
  signalGroup: string;
  youtube: string;
  calendar: string;
  other: string;
  // Name for the "other" link (Matrix, Hipsy, Spreadsheet...), shown instead of "Other Resource".
  otherLabel: string;
  invites: AdminCommunityInvite[];
  // Gated phone/WhatsApp contacts (entity_phone_contacts), not a column on communities.
  phoneContacts: PhoneContactInput[];

  email: string;
  contactPerson: string;
  submitterContact: string;

  audienceSize: string;
  friendliness: string;
  lastVerified: string;
  adminNotes: string;
  deletedAt: string | null;

  // I-155: community_profiles and community_venues.
  people: LinkedEntity[];
  venues: LinkedEntity[];
};

export function createEmptyCommunityFormData(): AdminCommunityFormData {
  return {
    id: null,
    name: "",
    slug: "",
    type: "General CI Community",
    status: "published",
    activityLevel: "",
    focus: [],
    discipline: ["contact_improvisation"],
    languages: "",
    description: "",
    imageUrl: "",
    imageCredit: "",
    worldwide: false,
    city: "",
    country: "",
    region: "",
    addressForMap: "",
    lat: "",
    lng: "",
    website: "",
    newsletter: "",
    instagram: "",
    facebookGroup: "",
    facebookPage: "",
    telegramGroup: "",
    telegramChannel: "",
    whatsappGroup: "",
    whatsappChannel: "",
    signalGroup: "",
    youtube: "",
    calendar: "",
    other: "",
    otherLabel: "",
    invites: [],
    phoneContacts: [],
    email: "",
    contactPerson: "",
    submitterContact: "",
    audienceSize: "",
    friendliness: "",
    lastVerified: "",
    adminNotes: "",
    deletedAt: null,
    people: [],
    venues: [],
  };
}

/** "English, German ,, french" → ["English", "German", "French"] (known casing where possible). */
export function parseLanguages(value: string): string[] {
  const known = new Map<string, string>(LANGUAGE_OPTIONS.map((l) => [l.toLowerCase(), l]));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of value.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const canonical = known.get(trimmed.toLowerCase()) ?? trimmed;
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(canonical);
  }
  return out;
}
