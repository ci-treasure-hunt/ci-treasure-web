import { notFound } from "next/navigation";

import { ProfileForm } from "@/components/admin/profile-form";
import { requireAdminUser } from "@/lib/admin-auth";
import { getLinks } from "@/lib/admin-links-store";
import type { AdminProfileFormData } from "@/lib/admin-profiles";
import { getEntityEmail } from "@/lib/entity-email";
import { getEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import { getProfileInvites } from "@/lib/profile-invites";
import { readProfileLinks } from "@/lib/profile-links";
import { getLockedRoles } from "@/lib/profile-save";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function AdminEditProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireAdminUser();
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);

  const { data: p, error } = await createAdminClient().from("profiles").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!p) notFound();

  const own = { column: "profile_id", id: p.id as string };
  const [email, phoneContacts, invites, communities, venues, lockedRoles] = await Promise.all([
    getEntityEmail("profile", p.id),
    getEntityPhoneContacts("profile", p.id),
    getProfileInvites(p.id),
    getLinks("community_profiles", own, "communities"),
    getLinks("venue_profiles", own, "venues"),
    getLockedRoles(p.id),
  ]);

  const initialProfile: AdminProfileFormData = {
    id: p.id,
    name: p.name,
    slug: p.slug,
    visibility: p.visibility,
    isTrusted: p.is_trusted,
    bio: p.bio ?? "",
    city: p.city ?? "",
    country: p.country ?? "",
    isNomadic: p.is_nomadic,
    isOrganizer: p.is_organizer || lockedRoles.organizer,
    isTeacher: p.is_teacher || lockedRoles.teacher,
    isMusician: p.is_musician || lockedRoles.musician,
    discipline: p.discipline ?? [],
    website: p.website ?? "",
    facebook: p.facebook ?? "",
    instagram: p.instagram ?? "",
    youtube: p.youtube ?? "",
    telegram: p.telegram ?? "",
    newsletter: p.newsletter ?? "",
    links: readProfileLinks(p.links).map((l) => ({ type: l.type, url: l.url, label: l.label ?? "" })),
    email: email ?? "",
    phoneContacts,
    invites: invites.map(({ url }) => ({ url })),
    imageCredit: p.image_credit ?? "",
    communities,
    venues,
    updatedAt: p.updated_at,
  };

  // Keyed on updated_at: a save can move a number or an invite out of the box it was typed into,
  // and the next save needs the new updated_at.
  return (
    <ProfileForm
      key={`${p.updated_at}-${saved ?? ""}`}
      mode="edit"
      initialProfile={initialProfile}
      lockedRoles={lockedRoles}
      isClaimed={Boolean(p.user_id)}
      awaitingReview={p.visibility === "shadow" && ["self_submitted", "organizer_submitted"].includes(p.source ?? "")}
      photo={p.image_url ? { url: p.image_url, status: p.image_status } : null}
      justSaved={Boolean(saved)}
    />
  );
}
