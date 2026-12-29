import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";

import { normalizeAvailability } from "@/lib/event-availability";
import { requireAdminRequestUser } from "@/lib/admin-api";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildPrice } from "@/lib/organizer-events";
import { resolveExternalEventImage } from "@/lib/rehost-image";
import { removeImageIfUnused } from "@/lib/upload-action";
import { resolveVenueLocation } from "@/lib/geocode";
import { communityCreditRows, eventDetailColumns } from "@/lib/admin-events";

import { setEntityEmail } from "@/lib/entity-email";
import { setEntityPhoneContacts } from "@/lib/entity-phone-contacts";
import { isPhoneContactUrl, phoneContactsErrorMessage, resolvePhoneContacts } from "@/lib/phone-contacts";
import { ensureTitleCards } from "@/lib/title-card-store";
function normalizeJsonItems<T>(items: T[]) {
  return items.length ? { items } : null;
}

function parsePriceItems(items: Array<{ amount: string; currency: string; description: string }>) {
  return items
    .map((item) => {
      const amount = item.amount.trim();
      return {
        amount: amount ? Math.round(Number.parseFloat(amount) * 100) : null,
        currency: item.currency.trim() || "EUR",
        description: item.description.trim() || undefined,
      };
    })
    .filter((item) => item.amount !== null || item.description || item.currency);
}

function parseLinkItems(items: Array<{ type: string; url: string; label?: string }>) {
  return items
    .map((item) => ({
      type: item.type.trim() || "website",
      url: item.url.trim(),
      // Carried through unedited (lib/admin-events.ts AdminLinkItem.label).
      ...(item.label?.trim() ? { label: item.label.trim() } : {}),
    }))
    .filter((item) => item.url)
    // A phone-number link never goes in public `links`; resolvePhoneContacts moves it into the gated
    // entity_phone_contacts below (same rule as the organizer form, lib/organizer-events.ts).
    .filter((item) => !isPhoneContactUrl(item.url));
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAdminRequestUser(request);
    const { id } = await params;
    const payload = await request.json();
    const supabase = createAdminClient();

    const phoneContacts = resolvePhoneContacts(
      payload.phoneContacts,
      (payload.linkItems ?? []).map((i: { url?: string }) => i.url ?? ""),
    );
    if (phoneContacts.invalid.length) {
      return NextResponse.json({ error: phoneContactsErrorMessage(phoneContacts.invalid) }, { status: 400 });
    }

    // A pasted image URL must go through the same rehost pipeline as the organizer form
    // and the file-upload widget above — otherwise it's saved raw and (a) rots when the
    // source expires (Facebook CDN links included) and (b) never gets the medium/small
    // siblings other pages expect (I-129). Skips (no-op) for URLs already in our own bucket,
    // so re-saving a form that already has an uploaded/rehosted image is cheap.
    let imageUrl: string | null = payload.imageUrl || null;
    if (imageUrl) {
      const resolved = await resolveExternalEventImage(imageUrl);
      imageUrl = resolved.imageUrl;
    }

    const { data: current } = await supabase
      .from("events")
      .select("lat, lng, venue_id, image_url, address, status, discipline")
      .eq("id", id)
      .maybeSingle();
    const { venue_id, address, lat, lng } =
      payload.format === "online"
        ? { venue_id: null, address: null, lat: undefined, lng: undefined }
        : await resolveVenueLocation(
            supabase,
            payload.venueId ?? null,
            payload.venueName ?? "",
            payload.venueAddress ?? "",
            payload.city ?? "",
            payload.country ?? "",
            current,
            { source: "admin", createdBy: user.id },
          );

    // I-203: publishing waits until the end of this request. An event without a picture gets its
    // title card first, because the announcement that publishing triggers can't gain a photo later.
    const publishing = payload.status === "published" && Boolean(current) && current?.status !== "published";

    const { error: updateError } = await supabase
      .from("events")
      .update({
        title: payload.title,
        type: payload.type,
        status: publishing ? current?.status : payload.status,
        start_date: payload.startDate,
        end_date: payload.endDate,
        // Only written when the caller actually sent the field. `payload` is untyped
        // (request.json()), and the admin form is the only current caller, but an update that
        // simply omits these shouldn't silently wipe a time the organizer or /addevent set —
        // same reasoning as the lat/lng spread below.
        ...(payload.startTime !== undefined ? { start_time: payload.startTime?.trim() || null } : {}),
        ...(payload.endTime !== undefined ? { end_time: payload.endTime?.trim() || null } : {}),
        timezone: payload.timezone,
        // I-191: online events store no place, and are listed until listed_until.
        ...(payload.format !== undefined ? { format: payload.format === "online" || payload.format === "hybrid" ? payload.format : "in_person" } : {}),
        ...(payload.listedUntil !== undefined ? { listed_until: payload.listedUntil || null } : {}),
        // I-191: a self-paced course's end date is its listing end, so extending the listing (after
        // payment) also keeps it from being archived.
        ...(payload.selfPaced !== undefined ? { self_paced: payload.format === "online" && Boolean(payload.selfPaced) } : {}),
        ...(payload.format === "online" && payload.selfPaced && payload.listedUntil ? { end_date: payload.listedUntil } : {}),
        city: payload.format === "online" ? payload.city?.trim() || null : payload.city,
        country: payload.format === "online" ? payload.country?.trim() || null : payload.country,
        description: payload.description || null,
        image_url: imageUrl,
        cancelled: Boolean(payload.cancelled),
        cancelled_text: payload.cancelled ? payload.cancelledText || "" : null,
        // I-199: only when sent, so a caller that omits it can't wipe an organizer's status.
        ...(payload.availability !== undefined ? { availability: normalizeAvailability(payload.availability) } : {}),
        hide: Boolean(payload.hide),
        venue_id,
        address,
        ...(lat != null && lng != null ? { lat, lng } : {}),
        // I-191: an online event has no map pin.
        ...(payload.format === "online" ? { lat: null, lng: null } : {}),
        price: buildPrice(parsePriceItems(payload.priceItems ?? []), payload.priceNotes),
        links: normalizeJsonItems(parseLinkItems(payload.linkItems ?? [])),
        ...eventDetailColumns(payload, current),
        updated_by: user.id,
      })
      .eq("id", id);

    if (updateError) {
      throw updateError;
    }

    // I-122: a replaced or removed image's files go once nothing else shows them.
    await removeImageIfUnused(current?.image_url, imageUrl);

    // I-165 F3: see the POST route. Passing null/empty deletes the row, so clearing the
    // field in the admin form clears the stored address.
    await setEntityEmail("event", id, payload.contactEmail ?? null);
    await setEntityPhoneContacts("event", id, phoneContacts.contacts, "admin");

    const { error: deleteTeachersError } = await supabase.from("event_teachers").delete().eq("event_id", id);
    if (deleteTeachersError) {
      throw deleteTeachersError;
    }

    const teacherRows = (payload.teachers ?? []).map((item: { profileId: string; role: string }) => ({
      event_id: id,
      teacher_id: item.profileId,
      role: item.role,
    }));

    if (teacherRows.length) {
      const { error: insertTeachersError } = await supabase.from("event_teachers").insert(teacherRows);
      if (insertTeachersError) {
        throw insertTeachersError;
      }
    }

    // Only people: community credits (I-153) are rows in the same table with organizer_id NULL and
    // are replaced separately below.
    const { error: deleteOrganizersError } = await supabase
      .from("event_organizers")
      .delete()
      .eq("event_id", id)
      .not("organizer_id", "is", null);
    if (deleteOrganizersError) {
      throw deleteOrganizersError;
    }

    const organizerRows = (payload.organizers ?? []).map((item: { profileId: string; role: string }) => ({
      event_id: id,
      organizer_id: item.profileId,
      role: item.role,
    }));

    if (organizerRows.length) {
      const { error: insertOrganizersError } = await supabase.from("event_organizers").insert(organizerRows);
      if (insertOrganizersError) {
        throw insertOrganizersError;
      }
    }

    // null = the field was not sent, so the stored community credits stay as they are.
    const communityRows = communityCreditRows(id, payload.communities);
    if (communityRows) {
      const { error: deleteCommunitiesError } = await supabase
        .from("event_organizers")
        .delete()
        .eq("event_id", id)
        .not("community_id", "is", null);
      if (deleteCommunitiesError) {
        throw deleteCommunitiesError;
      }
      if (communityRows.length) {
        const { error: insertCommunitiesError } = await supabase.from("event_organizers").insert(communityRows);
        if (insertCommunitiesError) {
          throw insertCommunitiesError;
        }
      }
    }

    await ensureTitleCards([id]);
    if (publishing) {
      const { error: publishError } = await supabase.from("events").update({ status: "published" }).eq("id", id);
      if (publishError) throw publishError;
    }

    // The homepage list refreshes right away for the admin. This event's own page, and the
    // teacher/venue/community pages that list it, are refreshed by the revalidate webhook the
    // event and link-table writes above fire (I-175). The old path-pattern call here invalidated
    // every event page on any single edit, which defeats caching them.
    revalidatePath("/");

    // The form shows the title card this save may have made (I-203).
    const { data: saved } = await supabase.from("events").select("image_url").eq("id", id).maybeSingle();
    return NextResponse.json({ ok: true, imageUrl: saved?.image_url ?? null });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update event." },
      { status: 500 },
    );
  }
}
