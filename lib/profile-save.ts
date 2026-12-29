// I-155: create and update a profile from the admin editor. The counterpart of the owner's
// updateProfile (app/dashboard/profile/edit/actions.ts): same cleaning of links, numbers and
// invites, plus name, visibility and trust, and without the limit of three practices.
// Callers must have checked for an admin; everything here uses the service role.

import { parseLinkRows } from "@/lib/admin-links";
import { saveLinks } from "@/lib/admin-links-store";
import {
  PROFILE_VISIBILITY_OPTIONS,
  sanitizeAdminPractices,
  type AdminProfileFormData,
} from "@/lib/admin-profiles";
import { invitePlatformOf } from "@/lib/community-links";
import { setEntityEmail } from "@/lib/entity-email";
import { getEntityPhoneContacts, setEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import { isPhoneContactUrl, phoneContactsErrorMessage, resolvePhoneContacts } from "@/lib/phone-contacts";
import {
  getProfileInvites,
  profileInvitesErrorMessage,
  resolveProfileInvites,
  setProfileInvites,
} from "@/lib/profile-invites";
import { parseProfileLinks } from "@/lib/profile-links";
import { normalizeInstagram, normalizeTelegram } from "@/lib/profile-social";
import { slugify } from "@/lib/slug";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeExternalUrl } from "@/lib/url-safety";

/** A problem the admin can fix; the route answers 400 with the message. */
export class ProfileSaveError extends Error {}

const str = (v: unknown) => String(v ?? "").trim();
const orNull = (v: unknown) => str(v) || null;

export async function createUniqueProfileSlug(name: string): Promise<string> {
  const base = slugify(name) || "profile";
  // Old slugs redirect to their profile, so they are taken too.
  const supabase = createAdminClient();
  const [{ data, error }, { data: old, error: oldError }] = await Promise.all([
    supabase.from("profiles").select("slug").ilike("slug", `${base}%`),
    supabase.from("profiles").select("previous_slugs").not("previous_slugs", "is", null),
  ]);
  if (error) throw error;
  if (oldError) throw oldError;
  const taken = new Set([
    ...(data ?? []).map((r) => String(r.slug).toLowerCase()),
    ...(old ?? []).flatMap((r) => (r.previous_slugs as string[]).map((s) => s.toLowerCase())),
  ]);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/** Roles an event link proves; they cannot be switched off. */
export async function getLockedRoles(profileId: string) {
  const supabase = createAdminClient();
  const [{ data: organizer, error: organizerError }, { data: teaching, error: teachingError }] = await Promise.all([
    supabase.from("event_organizers").select("id").eq("organizer_id", profileId).limit(1),
    supabase.from("event_teachers").select("role").eq("teacher_id", profileId),
  ]);
  if (organizerError) throw new Error(organizerError.message);
  if (teachingError) throw new Error(teachingError.message);
  return {
    organizer: Boolean(organizer?.length),
    teacher: Boolean(teaching?.some((t) => t.role !== "musician")),
    musician: Boolean(teaching?.some((t) => t.role === "musician")),
  };
}

export async function saveProfile(
  payload: Partial<AdminProfileFormData>,
  id: string | null,
): Promise<{ id: string; slug: string }> {
  const supabase = createAdminClient();
  const name = str(payload.name);
  if (!name) throw new ProfileSaveError("Name is required.");

  const { data: stored, error: storedError } = id
    ? await supabase
        .from("profiles")
        .select("id, user_id, bio, visibility, discipline, updated_at")
        .eq("id", id)
        .maybeSingle()
    : { data: null, error: null };
  if (storedError) throw new Error(storedError.message);
  if (id && !stored) throw new ProfileSaveError("This profile no longer exists.");

  const visibility = str(payload.visibility) || "public";
  if (visibility !== stored?.visibility && !PROFILE_VISIBILITY_OPTIONS.some((o) => o.value === visibility)) {
    throw new ProfileSaveError("Unknown visibility.");
  }

  // ---- Links: numbers and group invites never go into a public column --------------------------
  const telegram = normalizeTelegram(str(payload.telegram));
  const extraLinks = (Array.isArray(payload.links) ? payload.links : []).map((l) => ({
    type: str(l?.type),
    url: str(l?.url),
    label: str(l?.label),
  }));
  const publicFields = [
    str(payload.website),
    str(payload.facebook),
    str(payload.instagram),
    str(payload.youtube),
    telegram,
    str(payload.newsletter),
    ...extraLinks.map((l) => l.url),
  ];
  const phoneContacts = resolvePhoneContacts(payload.phoneContacts, publicFields);
  if (phoneContacts.invalid.length) throw new ProfileSaveError(phoneContactsErrorMessage(phoneContacts.invalid));
  const invites = resolveProfileInvites(payload.invites, publicFields);
  if (invites.invalid.length) throw new ProfileSaveError(profileInvitesErrorMessage(invites.invalid));

  // Unlike the owner's form, a link that cannot be used is reported, not silently emptied.
  const link = (label: string, raw: string) => {
    if (!raw || isPhoneContactUrl(raw) || invitePlatformOf(raw)) return null;
    const url = safeExternalUrl(raw);
    if (!url) throw new ProfileSaveError(`${label} is not a valid link.`);
    return url;
  };

  const locked = id ? await getLockedRoles(id) : { organizer: false, teacher: false, musician: false };
  const nomadic = Boolean(payload.isNomadic);
  const discipline = sanitizeAdminPractices(payload.discipline, stored?.discipline as string[] | null);

  const row = {
    name,
    visibility,
    is_trusted: Boolean(payload.isTrusted),
    // The owner's text is theirs: it stays as stored, whatever the form sends.
    ...(stored?.user_id ? {} : { bio: orNull(payload.bio) }),
    city: nomadic ? null : orNull(payload.city),
    country: nomadic ? null : orNull(payload.country),
    is_nomadic: nomadic,
    is_organizer: Boolean(payload.isOrganizer) || locked.organizer,
    is_teacher: Boolean(payload.isTeacher) || locked.teacher,
    is_musician: Boolean(payload.isMusician) || locked.musician,
    discipline: discipline.length ? discipline : null,
    website: link("Website", str(payload.website)),
    facebook: link("Facebook", str(payload.facebook)),
    instagram: link("Instagram", normalizeInstagram(str(payload.instagram))),
    youtube: link("YouTube", str(payload.youtube)),
    telegram: link("Telegram", telegram),
    newsletter: link("Newsletter", str(payload.newsletter)),
    links: parseProfileLinks(extraLinks),
    image_credit: orNull(payload.imageCredit),
  };

  let saved: { id: string; slug: string };
  if (id) {
    // Only if nobody saved in between: the owner may be editing the same profile.
    const { data, error } = await supabase
      .from("profiles")
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("updated_at", str(payload.updatedAt))
      .select("id, slug")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      throw new ProfileSaveError("This profile was changed since you opened it. Reload the page and make your change again.");
    }
    saved = data;
  } else {
    const { data, error } = await supabase
      .from("profiles")
      .insert({ ...row, slug: await createUniqueProfileSlug(name), source: "manual" })
      .select("id, slug")
      .single();
    if (error) throw new Error(error.message);
    saved = data;
  }

  const emailResult = await setEntityEmail("profile", saved.id, str(payload.email));
  if (emailResult.error) throw new Error(emailResult.error);

  // Numbers and invites are replaced as a set, so only when they differ: the rows remember who
  // entered them.
  const digits = (n: string) => n.replace(/\D/g, "");
  const numberKey = (c: { channel: string; number: string; label?: string | null }) =>
    `${c.channel}|${digits(c.number)}|${c.label ?? ""}`;
  const storedNumbers = (await getEntityPhoneContacts("profile", saved.id)).map(numberKey).join();
  if (storedNumbers !== phoneContacts.contacts.map(numberKey).join()) {
    const result = await setEntityPhoneContacts("profile", saved.id, phoneContacts.contacts, "admin");
    if (result.error) throw new Error(result.error);
  }
  const inviteKey = (list: Array<{ platform: string; url: string }>) =>
    list.map((i) => `${i.platform}|${i.url}`).sort().join();
  if (inviteKey(await getProfileInvites(saved.id)) !== inviteKey(invites.invites)) {
    const result = await setProfileInvites(saved.id, invites.invites);
    if (result.error) throw new Error(result.error);
  }

  const own = { column: "profile_id", id: saved.id };
  await saveLinks("community_profiles", own, "communities", parseLinkRows(payload.communities));
  await saveLinks("venue_profiles", own, "venues", parseLinkRows(payload.venues));

  // The profile's own page and the pages that show the person are refreshed by the revalidate
  // triggers on the tables written above (I-175).
  return saved;
}
