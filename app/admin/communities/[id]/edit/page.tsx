import { CommunityForm } from "@/components/admin/community-form";
import { createEmptyCommunityFormData, type AdminCommunityFormData } from "@/lib/admin-communities";
import { getLinks } from "@/lib/admin-links-store";
import { requireAdminUser } from "@/lib/admin-auth";
import { deriveCommunityLocation } from "@/lib/community-regions";
import { getEntityEmail } from "@/lib/entity-email";
import { getEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function AdminEditCommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireAdminUser();
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const supabase = createAdminClient();

  const [{ data: c, error }, { data: invites }] = await Promise.all([
    supabase
      .from("communities")
      .select(
        "id, name, slug, type, status, activity_level, focus, discipline, languages, description, city, country, region, address_for_map, lat, lng, website, newsletter, instagram, facebook_group, facebook_page, telegram_group, telegram_channel, whatsapp_channel, youtube, calendar, other_resource, other_resource_label, contact_person, submitter_contact, audience_size, friendliness, last_verified, admin_notes, image_url, image_credit, deleted_at, updated_at",
      )
      .eq("id", id)
      .single(),
    supabase.from("community_invites").select("platform, url, published, label, broken_since").eq("community_id", id).order("platform"),
  ]);

  if (error || !c) {
    throw new Error(error?.message ?? "Community not found.");
  }

  const own = { column: "community_id", id: c.id };
  const [people, venues] = await Promise.all([
    getLinks("community_profiles", own, "people"),
    getLinks("community_venues", own, "venues"),
  ]);

  const initialCommunity: AdminCommunityFormData = {
    ...createEmptyCommunityFormData(),
    id: c.id,
    name: c.name,
    slug: c.slug ?? "",
    type: c.type ?? "General CI Community",
    status: c.status,
    activityLevel: c.activity_level ?? "",
    focus: c.focus ?? [],
    discipline: c.discipline?.length ? c.discipline : ["contact_improvisation"],
    languages: (c.languages ?? []).join(", "),
    description: c.description ?? "",
    worldwide: !c.country,
    city: c.city ?? "",
    country: c.country ?? "",
    // Shown only when it differs from what the country would give, i.e. was picked by hand, so a
    // manual pick survives the next save. Blank means "derive", which every existing row is.
    region: c.country && c.region !== deriveCommunityLocation(c.country).region ? (c.region ?? "") : "",
    addressForMap: c.address_for_map ?? "",
    lat: c.lat != null ? String(c.lat) : "",
    lng: c.lng != null ? String(c.lng) : "",
    website: c.website ?? "",
    newsletter: c.newsletter ?? "",
    instagram: c.instagram ?? "",
    facebookGroup: c.facebook_group ?? "",
    facebookPage: c.facebook_page ?? "",
    telegramGroup: c.telegram_group ?? "",
    telegramChannel: c.telegram_channel ?? "",
    whatsappChannel: c.whatsapp_channel ?? "",
    youtube: c.youtube ?? "",
    calendar: c.calendar ?? "",
    other: c.other_resource ?? "",
    otherLabel: c.other_resource_label ?? "",
    invites: (invites ?? []).map(({ broken_since, ...inv }) => ({ ...inv, label: inv.label ?? "", broken: Boolean(broken_since), remove: false })),
    phoneContacts: await getEntityPhoneContacts("community", c.id),
    email: (await getEntityEmail("community", c.id)) ?? "",
    contactPerson: c.contact_person ?? "",
    submitterContact: c.submitter_contact ?? "",
    audienceSize: c.audience_size != null ? String(c.audience_size) : "",
    friendliness: c.friendliness ?? "",
    lastVerified: c.last_verified ?? "",
    adminNotes: c.admin_notes ?? "",
    imageUrl: c.image_url ?? "",
    imageCredit: c.image_credit ?? "",
    deletedAt: c.deleted_at,
    people,
    venues,
  };

  // Keyed on updated_at so the client form remounts with the saved state after router.refresh():
  // a save can move links between boxes (an invite typed into "Other" becomes a private invite),
  // and a form holding its pre-save state would show them where they no longer are.
  return <CommunityForm key={`${c.updated_at}-${saved ?? ""}`} mode="edit" justSaved={Boolean(saved)} initialCommunity={initialCommunity} />;
}
