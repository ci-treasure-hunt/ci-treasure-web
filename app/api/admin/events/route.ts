import { NextResponse, type NextRequest } from "next/server";

import { normalizeAvailability } from "@/lib/event-availability";
import { requireAdminRequestUser } from "@/lib/admin-api";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildPrice } from "@/lib/organizer-events";
import { resolveExternalEventImage } from "@/lib/rehost-image";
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

export async function POST(request: NextRequest) {
  try {
    const user = await requireAdminRequestUser(request);
    const payload = await request.json();
    const supabase = createAdminClient();

    const phoneContacts = resolvePhoneContacts(
      payload.phoneContacts,
      (payload.linkItems ?? []).map((i: { url?: string }) => i.url ?? ""),
    );
    if (phoneContacts.invalid.length) {
      return NextResponse.json({ error: phoneContactsErrorMessage(phoneContacts.invalid) }, { status: 400 });
    }

    let imageUrl: string | null = payload.imageUrl || null;
    if (imageUrl) {
      const resolved = await resolveExternalEventImage(imageUrl);
      imageUrl = resolved.imageUrl;
    }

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
            null,
            { source: "admin", createdBy: user.id },
          );

    const { data, error } = await supabase
      .from("events")
      .insert({
        title: payload.title,
        type: payload.type,
        status: payload.status,
        start_date: payload.startDate,
        end_date: payload.endDate,
        start_time: payload.startTime?.trim() || null,
        end_time: payload.endTime?.trim() || null,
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
        price: buildPrice(parsePriceItems(payload.priceItems ?? []), payload.priceNotes),
        links: normalizeJsonItems(parseLinkItems(payload.linkItems ?? [])),
        ...eventDetailColumns(payload, null),
        source: "manual",
        user_id: user.id,
        updated_by: user.id,
      })
      .select("id")
      .single();

    if (error) {
      throw error;
    }

    // I-165 F3: the address lives in entity_emails, which denies anon/authenticated, not in
    // a column on the public events table. Admin auth for this route is already established
    // above; setEntityEmail does no authorization of its own.
    await setEntityEmail("event", data.id, payload.contactEmail ?? null);
    await setEntityPhoneContacts("event", data.id, phoneContacts.contacts, "admin");

    // Found live 2026-07-22: the create form already shows a Teachers/Organizers picker and
    // keeps selections in local state, but this route never persisted them — an admin who
    // added a teacher before their first save would have it silently discarded on submit
    // (the redirect to /admin/events/[id]/edit reloads teachers fresh from the DB, which had
    // nothing). Mirrors the PUT route's insert logic (no delete needed — this is a new row).
    const teacherRows = (payload.teachers ?? []).map((item: { profileId: string; role: string }) => ({
      event_id: data.id,
      teacher_id: item.profileId,
      role: item.role,
    }));
    if (teacherRows.length) {
      const { error: teachersError } = await supabase.from("event_teachers").insert(teacherRows);
      if (teachersError) throw teachersError;
    }

    const organizerRows = (payload.organizers ?? []).map((item: { profileId: string; role: string }) => ({
      event_id: data.id,
      organizer_id: item.profileId,
      role: item.role,
    }));
    if (organizerRows.length) {
      const { error: organizersError } = await supabase.from("event_organizers").insert(organizerRows);
      if (organizersError) throw organizersError;
    }

    const communityRows = communityCreditRows(data.id, payload.communities);
    if (communityRows?.length) {
      const { error: communitiesError } = await supabase.from("event_organizers").insert(communityRows);
      if (communitiesError) throw communitiesError;
    }

    await ensureTitleCards([data.id]);

    return NextResponse.json({ id: data.id });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create event." },
      { status: 500 },
    );
  }
}
