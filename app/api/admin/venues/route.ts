import { NextResponse, type NextRequest } from "next/server";

import { parseLinkRows } from "@/lib/admin-links";
import { saveLinks } from "@/lib/admin-links-store";
import { requireAdminRequestUser } from "@/lib/admin-api";
import { geocodeAddress } from "@/lib/geocode";
import { slugify } from "@/lib/slug";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUniqueVenueSlug } from "@/lib/venue-records";

import { setEntityEmail } from "@/lib/entity-email";
import { setEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import { phoneContactsErrorMessage, resolvePhoneContacts, stripPhoneLinks } from "@/lib/phone-contacts";
import { resolveVenueInvites, setVenueInvites, stripInviteLinks, venueInvitesErrorMessage } from "@/lib/venue-invites";

// Two callers share this route: (1) the inline quick-add from the event form, which sends
// only name/city/country/address and deliberately always lands as 'hidden' (see below —
// that path skips the addvenue skill's research, so it can't make a real visibility-tier
// call); (2) the full /admin/venues/new form (I-088 admin UI), which sends every field and
// picks its own visibility/show_in_list. Optional fields all default to the quick-add's
// original behavior when omitted, so caller (1) is unaffected by this extension.
export async function POST(request: NextRequest) {
  try {
    const user = await requireAdminRequestUser(request);
    const payload = await request.json();
    const name = String(payload.name ?? "").trim();
    const city = String(payload.city ?? "").trim();
    const country = String(payload.country ?? "").trim();
    const address = String(payload.address ?? "").trim();

    if (!name || !city || !country) {
      return NextResponse.json({ error: "Name, city, and country are required." }, { status: 400 });
    }

    // A phone-number link never goes in a public column; it moves into the gated
    // entity_phone_contacts below (rule: ci-treasure-hunt/docs/web/link-types.md). The quick-add
    // caller sends none of these fields, so for it this is a no-op.
    const { fields: withoutPhones, phoneUrls } = stripPhoneLinks({
      website: String(payload.website ?? "").trim(),
      newsletter: String(payload.newsletter ?? "").trim(),
      facebook: String(payload.facebook ?? "").trim(),
      instagram: String(payload.instagram ?? "").trim(),
      youtube: String(payload.youtube ?? "").trim(),
    });
    const phoneContacts = resolvePhoneContacts(payload.phoneContacts, phoneUrls);
    if (phoneContacts.invalid.length) {
      return NextResponse.json({ error: phoneContactsErrorMessage(phoneContacts.invalid) }, { status: 400 });
    }
    // Group invite links likewise never sit in a public column: they move to the gated venue_invites.
    // Callers that don't send `invites` (the event form's quick-add) leave the stored set untouched.
    const { fields: socials, inviteUrls } = stripInviteLinks(withoutPhones);
    const manageInvites = Array.isArray(payload.invites) || inviteUrls.length > 0;
    const venueInvites = resolveVenueInvites(payload.invites, inviteUrls);
    if (venueInvites.invalid.length) {
      return NextResponse.json({ error: venueInvitesErrorMessage(venueInvites.invalid) }, { status: 400 });
    }

    const manualLat = Number.parseFloat(String(payload.lat ?? ""));
    const manualLng = Number.parseFloat(String(payload.lng ?? ""));
    const hasManualCoords = Number.isFinite(manualLat) && Number.isFinite(manualLng);
    const coords = hasManualCoords
      ? { lat: manualLat, lng: manualLng }
      : await geocodeAddress([address || name, city, country].filter(Boolean).join(", "));

    const supabase = createAdminClient();
    const slug = await createUniqueVenueSlug(slugify(String(payload.slug ?? "").trim() || name) || "venue");
    const { data, error } = await supabase
      .from("venues")
      .insert({
        name,
        slug,
        city,
        country,
        region: String(payload.region ?? "").trim() || null,
        address: address || null,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        description: String(payload.description ?? "").trim() || null,
        website: socials.website || null,
        newsletter: socials.newsletter || null,
        facebook: socials.facebook || null,
        instagram: socials.instagram || null,
        youtube: socials.youtube || null,
        image_url: String(payload.imageUrl ?? "").trim() || null,
        image_credit: String(payload.imageCredit ?? "").trim() || null,
        admin_notes: String(payload.adminNotes ?? "").trim() || null,
        visibility: payload.visibility === "public" ? "public" : "hidden",
        show_in_list: Boolean(payload.showInList),
        show_in_announce: Boolean(payload.showInAnnounce),
        announce_name: String(payload.announceName ?? "").trim() || null,
        source: "admin",
        created_by: user.id,
      })
      .select("id, name, city, country, lat, lng")
      .single();
    if (error) throw error;

    // I-165 F3: address goes to entity_emails, not venues.email.
    await setEntityEmail("venue", data.id, String(payload.email ?? ""));
    if (phoneContacts.contacts.length) {
      const phoneResult = await setEntityPhoneContacts("venue", data.id, phoneContacts.contacts, "admin");
      if (phoneResult.error) throw new Error(phoneResult.error);
    }
    if (manageInvites && venueInvites.invites.length) {
      const inviteResult = await setVenueInvites(data.id, venueInvites.invites);
      if (inviteResult.error) throw new Error(inviteResult.error);
    }

    const own = { column: "venue_id", id: data.id };
    await saveLinks("venue_profiles", own, "people", parseLinkRows(payload.people));
    await saveLinks("community_venues", own, "communities", parseLinkRows(payload.communities));

    return NextResponse.json({ venue: data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create venue." },
      { status: 500 },
    );
  }
}
