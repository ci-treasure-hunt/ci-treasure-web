// I-155: shapes and option lists for the admin profile editor. lib/profile-save.ts writes them.

import type { LinkedEntity } from "./admin-links";
import type { PhoneContactInput } from "./phone-contacts";
import { LISTED_PRACTICES } from "./practices";
import type { ProfileLinkInput } from "./profile-links";

// "claimed" is left out: an old value nothing uses. Whether someone owns a profile is user_id.
export const PROFILE_VISIBILITY_OPTIONS = [
  { value: "public", label: "Public" },
  { value: "shadow", label: "Hidden (not reviewed or not ready)" },
  { value: "deactivated", label: "Deactivated (the owner can turn it back on)" },
  { value: "suspended", label: "Suspended (only an admin can turn it back on)" },
] as const;

// Every practice an admin can tag, on people and events: the listed ones plus the curated tags
// from ci-treasure-hunt/docs/web/practice-tags.md that we store but do not list by.
export const ADMIN_PRACTICES: readonly string[] = [
  ...LISTED_PRACTICES,
  "yoga",
  "acroyoga",
  "feldenkrais",
  "alexander_technique",
  "breathwork",
  "capoeira",
  "aikido",
  "acrobatics",
  "movement_practice",
  "dance_theatre",
];

/** Known practices plus whatever the row already carries, without duplicates, in the given order. */
export function sanitizeAdminPractices(input: unknown, stored: readonly string[] | null | undefined): string[] {
  const allowed = new Set<string>([...ADMIN_PRACTICES, ...(stored ?? [])]);
  return [...new Set((Array.isArray(input) ? input : []).filter((v): v is string => typeof v === "string" && allowed.has(v)))];
}

export type AdminProfileFormData = {
  id: string | null;
  name: string;
  slug: string;
  visibility: string;
  isTrusted: boolean;
  bio: string;
  city: string;
  country: string;
  isNomadic: boolean;
  isOrganizer: boolean;
  isTeacher: boolean;
  isMusician: boolean;
  discipline: string[];
  website: string;
  facebook: string;
  instagram: string;
  youtube: string;
  telegram: string;
  newsletter: string;
  links: ProfileLinkInput[];
  email: string;
  phoneContacts: PhoneContactInput[];
  // Gated (profile_invites), revealed behind the verification step.
  invites: { url: string }[];
  imageCredit: string;
  // community_profiles and venue_profiles.
  communities: LinkedEntity[];
  venues: LinkedEntity[];
  /** Stored updated_at when the form was opened, so a save cannot overwrite the owner's newer edit. */
  updatedAt: string;
};

export function createEmptyProfileFormData(): AdminProfileFormData {
  return {
    id: null,
    name: "",
    slug: "",
    visibility: "public",
    isTrusted: false,
    bio: "",
    city: "",
    country: "",
    isNomadic: false,
    isOrganizer: false,
    isTeacher: true,
    isMusician: false,
    discipline: ["contact_improvisation"],
    website: "",
    facebook: "",
    instagram: "",
    youtube: "",
    telegram: "",
    newsletter: "",
    links: [],
    email: "",
    phoneContacts: [],
    invites: [],
    imageCredit: "",
    communities: [],
    venues: [],
    updatedAt: "",
  };
}
