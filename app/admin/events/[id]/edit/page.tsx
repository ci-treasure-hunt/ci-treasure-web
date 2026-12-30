import { EventForm } from "@/components/admin/event-form";
import {
  createEmptyEventFormData,
  type AdminEventFormData,
} from "@/lib/admin-events";
import { normalizeAvailability } from "@/lib/event-availability";
import { sanitizeAccommodation, sanitizeFeatures } from "@/lib/event-features";
import { normalizeLevel } from "@/lib/event-level";
import { LANGUAGE_OPTIONS } from "@/lib/organizer-events";
import { DEFAULT_PRACTICE } from "@/lib/practices";
import { requireAdminUser } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";

import { getEntityEmail } from "@/lib/entity-email";
import { getEntityPhoneContacts } from "@/lib/entity-phone-contacts";
type LinkedRow = {
  name: string;
  city: string | null;
  country: string | null;
  visibility?: string;
  status?: string;
  deleted_at?: string | null;
};

function describe(row: LinkedRow) {
  return {
    name: row.name,
    detail: [row.city, row.country].filter(Boolean).join(", "),
    hidden: row.status !== undefined ? row.status !== "published" || Boolean(row.deleted_at) : row.visibility !== "public",
  };
}

const KNOWN_LANGUAGES = new Set<string>(LANGUAGE_OPTIONS.map((l) => l.code));

export default async function AdminEditEventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminUser();
  const { id } = await params;
  const supabase = createAdminClient();

  const [
    { data: event, error: eventError },
    { data: teachers, error: teacherError },
    { data: organizers, error: organizerError },
    { data: communities, error: communityError },
  ] = await Promise.all([
      supabase
        .from("events")
        .select("id, title, type, status, start_date, end_date, start_time, end_time, timezone, format, listed_until, self_paced, city, country, address, venue_id, venues(id, name, city, country), description, image_url, cancelled, cancelled_text, availability, hide, price, links, discipline, level, language, features, accommodation_type, image_credit, admin_notes, short_id, series_id")
        .eq("id", id)
        .single(),
      supabase
        .from("event_teachers")
        .select("teacher_id, role, profiles!inner(name, city, country, visibility)")
        .eq("event_id", id),
      supabase
        .from("event_organizers")
        .select("organizer_id, role, profiles!inner(name, city, country, visibility)")
        .eq("event_id", id),
      supabase
        .from("event_organizers")
        .select("community_id, role, communities!inner(name, city, country, status, deleted_at)")
        .eq("event_id", id),
    ]);

  if (eventError || !event) {
    throw new Error(eventError?.message ?? "Event not found.");
  }
  if (teacherError) {
    throw new Error(teacherError.message);
  }
  if (organizerError) {
    throw new Error(organizerError.message);
  }
  if (communityError) {
    throw new Error(communityError.message);
  }

  // `text` is the shape a few early /addevent rows used for the same thing as `full`.
  const address =
    typeof event.address === "object" && event.address
      ? (event.address as { venue_name?: string; full?: string; text?: string })
      : null;
  const venue = Array.isArray(event.venues) ? event.venues[0] ?? null : (event.venues as { id: string; name: string; city: string; country: string } | null);
  const teacherRows = (teachers ?? []) as unknown as Array<{ teacher_id: string; role: string; profiles: LinkedRow }>;
  const organizerRows = (organizers ?? []) as unknown as Array<{ organizer_id: string; role: string; profiles: LinkedRow }>;
  const communityRows = (communities ?? []) as unknown as Array<{ community_id: string; role: string; communities: LinkedRow }>;
  const priceItems =
    typeof event.price === "object" && event.price && "items" in event.price && Array.isArray((event.price as { items?: unknown[] }).items)
      ? ((event.price as { items: Array<{ amount?: number | null; currency?: string; description?: string; valid_from?: string; valid_through?: string }> }).items ?? []).map((item) => ({
          amount: typeof item.amount === "number" ? String(item.amount / 100) : "",
          currency: item.currency ?? "EUR",
          description: item.description ?? "",
          validFrom: item.valid_from ?? "",
          validThrough: item.valid_through ?? "",
        }))
      : [];
  const linkItems =
    typeof event.links === "object" && event.links && "items" in event.links && Array.isArray((event.links as { items?: unknown[] }).items)
      ? ((event.links as { items: Array<{ type?: string; url?: string; label?: string }> }).items ?? []).map((item) => ({
          type: item.type ?? "website",
          url: item.url ?? "",
          ...(item.label ? { label: item.label } : {}),
        }))
      : [];

  const initialEvent: AdminEventFormData = {
    ...createEmptyEventFormData(),
    id: event.id,
    title: event.title,
    type: event.type,
    status: event.status,
    startDate: event.start_date,
    endDate: event.end_date,
    // Stored HH:MM:SS → HH:MM for <input type="time">.
    startTime: event.start_time?.slice(0, 5) ?? "",
    endTime: event.end_time?.slice(0, 5) ?? "",
    timezone: event.timezone,
    format: event.format ?? "in_person",
    listedUntil: event.listed_until ?? "",
    selfPaced: Boolean(event.self_paced),
    city: event.city ?? "",
    country: event.country ?? "",
    venueId: event.venue_id ?? null,
    venueLabel: venue ? `${venue.name} — ${venue.city}, ${venue.country}` : "",
    venueName: address?.venue_name ?? "",
    venueAddress: address?.full ?? address?.text ?? "",
    contactEmail: (await getEntityEmail("event", event.id)) ?? "",
    description: event.description ?? "",
    imageUrl: event.image_url ?? "",
    cancelled: event.cancelled,
    cancelledText: event.cancelled_text ?? "",
    availability: normalizeAvailability(event.availability) ?? "",
    hide: event.hide,
    priceItems,
    priceNotes: (() => {
      const p = event.price as { notes?: unknown; note?: unknown } | null;
      return typeof p?.notes === "string" ? p.notes : typeof p?.note === "string" ? p.note : "";
    })(),
    linkItems,
    phoneContacts: await getEntityPhoneContacts("event", event.id),
    teachers: teacherRows.map((r) => ({ profileId: r.teacher_id, role: r.role, ...describe(r.profiles) })),
    organizers: organizerRows.map((r) => ({ profileId: r.organizer_id, role: r.role, ...describe(r.profiles) })),
    communities: communityRows.map((r) => ({ communityId: r.community_id, role: r.role, ...describe(r.communities) })),
    discipline: event.discipline?.length ? event.discipline : [DEFAULT_PRACTICE],
    level: normalizeLevel(event.level) ?? "",
    languages: (event.language ?? []).filter((l: string) => KNOWN_LANGUAGES.has(l)),
    languagesOther: (event.language ?? []).filter((l: string) => !KNOWN_LANGUAGES.has(l)).join(", "),
    features: sanitizeFeatures(event.features, event.type) ?? [],
    accommodationType: sanitizeAccommodation(event.accommodation_type, event.features) ?? [],
    imageCredit: event.image_credit ?? "",
    adminNotes: event.admin_notes ?? "",
  };

  return <EventForm mode="edit" initialEvent={initialEvent} />;
}
