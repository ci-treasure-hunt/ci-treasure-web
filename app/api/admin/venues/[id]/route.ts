import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";

import { parseLinkRows } from "@/lib/admin-links";
import { saveLinks } from "@/lib/admin-links-store";
import { requireAdminRequestUser } from "@/lib/admin-api";
import { createAdminClient } from "@/lib/supabase/admin";
import { geocodeAddress } from "@/lib/geocode";

import { setEntityEmail } from "@/lib/entity-email";
import { setEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import { phoneContactsErrorMessage, resolvePhoneContacts, stripPhoneLinks } from "@/lib/phone-contacts";
import { resolveVenueInvites, setVenueInvites, stripInviteLinks, venueInvitesErrorMessage } from "@/lib/venue-invites";
import { removeImageIfUnused } from "@/lib/upload-action";
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdminRequestUser(request);
    const { id } = await params;
    const payload = await request.json();
    const supabase = createAdminClient();

    const name = String(payload.name ?? "").trim();
    const city = String(payload.city ?? "").trim();
    const country = String(payload.country ?? "").trim();
    const address = String(payload.address ?? "").trim();
    if (!name || !city || !country) {
      return NextResponse.json({ error: "Name, city, and country are required." }, { status: 400 });
    }

    // A phone-number link never goes in a public column; it moves into the gated
    // entity_phone_contacts below (rule: ci-treasure-hunt/docs/web/link-types.md).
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

    // Manual lat/lng always wins if provided (an admin correcting a bad geocode). Otherwise
    // only re-geocode when the location text actually changed from what's stored — editing
    // an unrelated field (e.g. fixing a typo in the description) shouldn't silently move the
    // pin, same protection resolveVenueLocation gives the event form. Deliberately does NOT
    // force a geocode attempt just because current coords are null: a handful of venues
    // (e.g. Leviathan Studio, Rhizome Springs — off-grid islands, no public address) have
    // null lat/lng on purpose, documented as "confirmed unfillable, don't re-research" in
    // I-088. Auto-retrying on every unrelated save would silently overwrite that deliberate
    // null with a misleading city-center approximation.
    const { data: previousImage } = await supabase.from("venues").select("image_url").eq("id", id).maybeSingle();
    const newImageUrl = String(payload.imageUrl ?? "").trim() || null;

    const manualLat = Number.parseFloat(String(payload.lat ?? ""));
    const manualLng = Number.parseFloat(String(payload.lng ?? ""));
    const hasManualCoords = Number.isFinite(manualLat) && Number.isFinite(manualLng);

    let lat: number | null = hasManualCoords ? manualLat : null;
    let lng: number | null = hasManualCoords ? manualLng : null;
    if (!hasManualCoords) {
      const { data: current } = await supabase
        .from("venues")
        .select("address, city, country, lat, lng")
        .eq("id", id)
        .maybeSingle();
      const locationChanged =
        !current || current.address !== (address || null) || current.city !== city || current.country !== country;
      if (locationChanged) {
        const coords = await geocodeAddress([address || name, city, country].filter(Boolean).join(", "));
        lat = coords?.lat ?? current?.lat ?? null;
        lng = coords?.lng ?? current?.lng ?? null;
      } else {
        lat = current?.lat ?? null;
        lng = current?.lng ?? null;
      }
    }

    const { error } = await supabase
      .from("venues")
      .update({
        name,
        city,
        country,
        region: String(payload.region ?? "").trim() || null,
        address: address || null,
        lat,
        lng,
        description: String(payload.description ?? "").trim() || null,
        website: socials.website || null,
        newsletter: socials.newsletter || null,
        facebook: socials.facebook || null,
        instagram: socials.instagram || null,
        youtube: socials.youtube || null,
        image_url: newImageUrl,
        image_credit: String(payload.imageCredit ?? "").trim() || null,
        admin_notes: String(payload.adminNotes ?? "").trim() || null,
        visibility: payload.visibility === "public" ? "public" : "hidden",
        show_in_list: Boolean(payload.showInList),
        show_in_announce: Boolean(payload.showInAnnounce),
        announce_name: String(payload.announceName ?? "").trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) throw error;

    // I-122: a replaced or removed image's files go once nothing else shows them.
    await removeImageIfUnused(previousImage?.image_url, newImageUrl);

    // I-165 F3: address goes to entity_emails, not venues.email.
    await setEntityEmail("venue", id, String(payload.email ?? ""));
    const phoneResult = await setEntityPhoneContacts("venue", id, phoneContacts.contacts, "admin");
    if (phoneResult.error) throw new Error(phoneResult.error);
    if (manageInvites) {
      const inviteResult = await setVenueInvites(id, venueInvites.invites);
      if (inviteResult.error) throw new Error(inviteResult.error);
    }

    const own = { column: "venue_id", id };
    await saveLinks("venue_profiles", own, "people", parseLinkRows(payload.people));
    await saveLinks("community_venues", own, "communities", parseLinkRows(payload.communities));

    // The /venues directory refreshes right away for the admin. This venue's own page and the
    // event/community/teacher pages that show it are refreshed by the revalidate webhook the
    // venue write fires (I-175); the path-pattern calls that used to be here invalidated every
    // venue and every event page on any single edit.
    revalidatePath("/venues");

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update venue." },
      { status: 500 },
    );
  }
}
