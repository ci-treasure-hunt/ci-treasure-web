import { isEditionsSeries } from "@/lib/event-display";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { OrganizerEventForm } from "@/components/organizer/event-form";
import { TeacherManager } from "@/components/organizer/teacher-manager";
import { OrganizerManager } from "@/components/organizer/organizer-manager";
import { getKnownDisciplines, parseEventSlug } from "@/lib/events";
import { eventRowToFormData } from "@/lib/organizer-events";
import { isTitleCard } from "@/lib/title-card";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

import { getEntityEmail } from "@/lib/entity-email";
import { getEntityPhoneContacts } from "@/lib/entity-phone-contacts";
type SegmentDisplay = { title?: string; teachers?: Array<string | { name?: string }> };

export default async function EditEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventSlug: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { eventSlug } = await params;
  // I-192 stage 3: step 3 of adding an event. The essentials were just saved in step 1.
  const justAdded = (await searchParams).step === "details";
  const parsed = parseEventSlug(eventSlug);
  if (!parsed) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/auth?next=/events/${eventSlug}/edit`);
  }

  const { data: event } = await supabase
    .from("events")
    .select(
      "id, short_id, title, type, start_date, end_date, start_time, end_time, timezone, format, city, country, address, venue_id, venues(id, name, city, country), description, image_url, level, language, features, accommodation_type, discipline, cancelled, cancelled_text, availability, price, links, segments, status, user_id, series_id",
    )
    .ilike("short_id", parsed.shortId)
    .maybeSingle();
  if (!event) {
    notFound();
  }

  // Published events are readable by anyone (events_select_public), so explicitly
  // authorize edit access: owner, or linked as an organizer via an owned profile.
  let authorized = event.user_id === user.id;
  if (!authorized) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (profile) {
      const { data: link } = await supabase
        .from("event_organizers")
        .select("event_id")
        .eq("event_id", event.id)
        .eq("organizer_id", profile.id)
        .maybeSingle();
      authorized = Boolean(link);
    }
  }
  if (!authorized) {
    redirect("/dashboard");
  }

  // I-165 F3: read the address only after the authorization block above has passed, and fold it
  // back under its old key so eventRowToFormData keeps working unchanged.
  const [contactEmail, phoneContacts] = await Promise.all([
    getEntityEmail("event", event.id),
    // Same rule as the address: only after the authorization block above.
    getEntityPhoneContacts("event", event.id),
  ]);

  const initial = {
    ...eventRowToFormData({
      ...event,
      contact_email: contactEmail,
      address: typeof event.address === "object" ? (event.address as { venue_name?: string; full?: string } | null) : null,
      venues: Array.isArray(event.venues) ? event.venues[0] ?? null : event.venues,
    }),
    phoneContacts,
  };
  const availablePractices = await getKnownDisciplines();

  // Admin client: PostgREST applies RLS to embedded resources too, so with the caller's client
  // a shadow profile (an organizer_submitted stub awaiting review) came back as profiles: null
  // and the t.profiles.id access below threw, crashing this whole page for an organizer who had
  // just suggested a teacher (2026-09-19). Edit access for this event is already authorized
  // above, and the embed exposes only name/city/country for people credited on it.
  const { data: teachers } = await createAdminClient()
    .from("event_teachers")
    .select("role, profiles(id, name, city, country)")
    .eq("event_id", event.id);

  type EventTeacherRow = {
    role: string;
    profiles: { id: string; name: string; city: string | null; country: string | null } | null;
  };
  // profiles(...) is a to-one join, but the untyped Supabase client infers it as an array —
  // same friction lib/geocode.ts documents. Runtime shape is a single object, so cast rather
  // than fight the generic client's inferred type. Still filtered for null defensively: a
  // dangling teacher_id must never take the page down, whatever the reason.
  const initialTeachers = ((teachers ?? []) as unknown as EventTeacherRow[])
    .filter((t) => t.profiles)
    .map((t) => ({
      id: t.profiles!.id,
      name: t.profiles!.name,
      role: t.role,
      city: t.profiles!.city,
      country: t.profiles!.country,
    }));

  // Same admin-client + null-filter reasoning as the teachers query above. The null filter also
  // does real work here beyond shadow profiles: an I-153 community-credited row has
  // organizer_id NULL by design (organizer_id XOR community_id), so it has no profile to show.
  const { data: organizerRows } = await createAdminClient()
    .from("event_organizers")
    .select("profiles(id, name, city, country)")
    .eq("event_id", event.id);

  type EventOrganizerRow = {
    profiles: { id: string; name: string; city: string | null; country: string | null } | null;
  };
  const initialOrganizers = ((organizerRows ?? []) as unknown as EventOrganizerRow[])
    .filter((o) => o.profiles)
    .map((o) => ({
      id: o.profiles!.id,
      name: o.profiles!.name,
      city: o.profiles!.city,
      country: o.profiles!.country,
    }));

  const segments = (event.segments?.items ?? event.segments ?? []) as SegmentDisplay[];
  const hasSegments = Array.isArray(segments) && segments.length > 0;

  // The other upcoming dates a series-wide save would reach (same filter as updateEvent's copy).
  let otherSeriesDates = 0;
  // Editions are separate listings, so the page knows no series for them.
  let datesSeriesId: string | null = event.series_id;
  if (datesSeriesId) {
    const { data: series } = await createAdminClient()
      .from("event_series")
      .select("series_type")
      .eq("id", datesSeriesId)
      .maybeSingle();
    if (isEditionsSeries(series?.series_type)) datesSeriesId = null;
  }
  if (datesSeriesId) {
    const { count } = await createAdminClient()
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("series_id", datesSeriesId)
      .eq("hide", false)
      .neq("id", event.id)
      .gte("end_date", new Date().toISOString().slice(0, 10))
      .in("status", ["published", "pending"]);
    otherSeriesDates = count ?? 0;
  }

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 text-slate-900 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-3xl">
        <Link href="/dashboard" className="text-sm font-medium text-(--color-pine) hover:underline">
          ← Back to dashboard
        </Link>
        <div className="mt-4">
          <p className="text-sm font-semibold uppercase tracking-[0.28em] text-(--color-pine)">Edit event</p>
          <h1 className="mt-2 font-serif text-4xl text-slate-950">{event.title}</h1>
          {justAdded ? (
            <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-slate-700">
              {event.status === "published"
                ? "Saved and published. "
                : "Saved. We check every new event by hand before it appears. "}
              Add the details now: description, prices, teachers, photo. Or{" "}
              {/* The dashboard's thank-you note (Facebook groups, support nudge, I-173 F) used to follow
                  the long form's create mode; it follows the new flow from here. */}
              <Link
                href={
                  event.status === "published"
                    ? `/dashboard?submitted=live&event=${encodeURIComponent(eventSlug)}`
                    : "/dashboard?submitted=review"
                }
                className="font-semibold text-(--color-pine) underline"
              >
                finish later
              </Link>{" "}
              from your dashboard.
              {isTitleCard(event.image_url) ? (
                <>
                  {" "}
                  Your event had no flyer or photo, so we made a simple picture for it. You can{" "}
                  <a href="#picture" className="font-semibold text-(--color-pine) underline">
                    see it and replace it here
                  </a>
                  .
                </>
              ) : null}
            </p>
          ) : null}
          <p className="mt-3 text-base leading-7 text-slate-700">
            Changes save immediately. Editing a published event keeps it published — it won&apos;t need
            re-approval.
          </p>
          {datesSeriesId ? (
            <p className="mt-3 rounded-2xl border border-(--color-sand-strong) bg-card/80 px-4 py-3 text-sm text-slate-700">
              This is one date of a repeating event. Changes here apply to this date only
              {otherSeriesDates > 0 ? ", unless you tick “Also apply my changes” next to Save" : ""}.{" "}
              <Link href={`/dashboard/series/${datesSeriesId}`} className="font-semibold text-(--color-pine) underline">
                See all dates or add more
              </Link>
            </p>
          ) : null}
        </div>

        <div className="mt-8">
          <OrganizerEventForm
            eventId={event.id}
            initial={initial}
            availablePractices={availablePractices}
            otherSeriesDates={otherSeriesDates}
            seriesId={datesSeriesId}
            extraSections={
              <>
                <TeacherManager eventId={event.id} initialTeachers={initialTeachers} />
                <OrganizerManager eventId={event.id} initialOrganizers={initialOrganizers} />
              </>
            }
          />
        </div>

        {hasSegments ? (
          <section className="mt-6 rounded-[1.75rem] border border-card-edge bg-card/70 p-5 shadow-[0_18px_55px_rgba(106,75,25,0.08)]">
            <h3 className="font-serif text-2xl text-slate-950">Session schedule</h3>
            <p className="mt-1 text-sm text-slate-600">
              Read-only here. Contact an admin to update the schedule.
            </p>
            <ul className="mt-4 space-y-2">
              {segments.map((segment, i) => (
                <li key={i} className="rounded-2xl border border-(--color-sand-strong) bg-(--color-mist) p-3 text-sm">
                  <p className="font-semibold text-slate-900">{segment.title ?? `Segment ${i + 1}`}</p>
                  {segment.teachers?.length ? (
                    <p className="mt-1 text-slate-600">
                      {segment.teachers
                        .map((t) => (typeof t === "string" ? t : t?.name ?? ""))
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}
