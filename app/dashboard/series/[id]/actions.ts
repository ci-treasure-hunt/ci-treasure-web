"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { TEACHER_ROLE_OPTIONS } from "@/lib/admin-events";
import { ISO_DATE, addDays, daysBetween } from "@/lib/date-list";
import { buildEventSlug } from "@/lib/events";
import { notifyAdminSeriesDatesAdded, notifyAdminSeriesDatesMoved } from "@/lib/notify";
import { REPEAT_HORIZON_DAYS, REPEAT_MAX_DATES } from "@/lib/organizer-events";
import { adaptSegments, addSeriesDates } from "@/lib/series";
import { canManageSeries } from "@/lib/series-access";
import { dateProblems, endDateFor, type SeriesDateRow } from "@/lib/series-dates";
import { extendSeries, getSeriesRenewalInfo, storeSeriesRhythm } from "@/lib/series-renewal";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type OrganizerAddDatesInput = {
  seriesId: string;
  dates: string[];
  // "same": copy the teachers of the latest date. "pick": the teachers listed here (may be empty).
  teacherMode: "same" | "pick";
  teachers: Array<{ profileId: string; role: string }>;
  title: string;
};

export type OrganizerAddDatesResult = {
  success: boolean;
  error?: string;
  published?: boolean;
  created?: Array<{ slug: string; startDate: string }>;
  skipped?: Array<{ date: string; reason: string }>;
};

// I-171: an organizer extends their own series. Same limits as "Does this repeat?" on the event
// form (REPEAT_MAX_DATES per submission, REPEAT_HORIZON_DAYS ahead), and the same publish rule as
// createEvent: trusted organizers publish at once, everyone else lands in the pending queue as one
// series card.
export async function addOrganizerSeriesDates(input: OrganizerAddDatesInput): Promise<OrganizerAddDatesResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "You are not signed in." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, is_trusted")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!(await canManageSeries(supabase, user.id, profile?.id ?? null, input.seriesId))) {
    return { success: false, error: "You can only add dates to a series you organize." };
  }

  const today = new Date().toISOString().slice(0, 10);
  const horizon = addDays(today, REPEAT_HORIZON_DAYS);
  const dates = [...new Set(input.dates.map((d) => d.trim()).filter(Boolean))].sort();
  if (!dates.length) return { success: false, error: "Add at least one date." };
  if (dates.length > REPEAT_MAX_DATES) {
    return { success: false, error: `Add up to ${REPEAT_MAX_DATES} dates at a time.` };
  }
  for (const date of dates) {
    if (!ISO_DATE.test(date)) return { success: false, error: `${date} is not a date.` };
    if (date < today) return { success: false, error: `${date} is in the past.` };
    if (date > horizon) {
      return { success: false, error: `${date} is more than six months ahead. Add it closer to the time.` };
    }
  }

  // Explicit teachers go in with the admin client below, so check they are real profiles and
  // real roles here rather than trusting the browser's ids.
  let teachers: Array<{ teacher_id: string; role: string }> | undefined;
  if (input.teacherMode === "pick") {
    const picked = input.teachers.filter(
      (t, i, all) => all.findIndex((o) => o.profileId === t.profileId) === i,
    );
    if (picked.some((t) => !(TEACHER_ROLE_OPTIONS as readonly string[]).includes(t.role))) {
      return { success: false, error: "Unknown teacher role." };
    }
    if (picked.length) {
      const { data: found } = await createAdminClient()
        .from("profiles")
        .select("id")
        .in("id", picked.map((t) => t.profileId));
      if ((found ?? []).length !== picked.length) return { success: false, error: "A picked teacher was not found." };
    }
    teachers = picked.map((t) => ({ teacher_id: t.profileId, role: t.role }));
  }

  let result;
  try {
    result = await addSeriesDates({
      seriesId: input.seriesId,
      dates,
      copyTeachers: input.teacherMode === "same",
      teachers,
      title: input.title.trim().slice(0, 200) || undefined,
      updatedBy: user.id,
      source: "self_submitted",
    });
  } catch (error) {
    console.error("organizer add series dates failed:", error instanceof Error ? error.message : error);
    return { success: false, error: "The dates could not be added. Email hello@citreasurehunt.com and we will add them." };
  }

  const admin = createAdminClient();
  const createdIds = result.created.map((c) => c.id);
  const published = Boolean(profile?.is_trusted) && createdIds.length > 0;
  if (published) {
    // One update for all dates, same as createEvent: the announce series guard then posts only
    // dates whose title or teachers differ from what was already announced.
    await admin.from("events").update({ status: "published" }).in("id", createdIds);
    revalidatePath("/");
  } else if (createdIds.length) {
    const { data: series } = await admin.from("event_series").select("title").eq("id", input.seriesId).maybeSingle();
    notifyAdminSeriesDatesAdded(series?.title ?? "series", createdIds.length).catch(() => {});
  }

  const { data: rows } = createdIds.length
    ? await admin.from("events").select("short_id, title, start_date").in("id", createdIds).order("start_date")
    : { data: [] };

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/series/${input.seriesId}`);
  revalidatePath("/admin/events/pending");
  return {
    success: true,
    published,
    created: (rows ?? []).map((r) => ({ slug: buildEventSlug(r.short_id, r.title), startDate: r.start_date })),
    skipped: result.skipped,
  };
}

export type SaveSeriesDatesInput = {
  seriesId: string;
  changes: Array<{ id: string; updatedAt: string; date: string; cancelled: boolean }>;
  // How far the rhythm itself moved (lib/series-dates.ts rhythmShiftFor), 0 for exceptions.
  rhythmDays: number;
};

const STALE_DATES = "Some of these dates were changed elsewhere in the meantime. Reload the page and try again.";

// I-200: "Change dates" on the series page. All changes or none, in one database call that runs with
// the organizer's own rights. Live at once, like editing a single date. Moving a date posts nothing;
// calling off an announced one triggers the usual cancellation post.
export async function saveSeriesDates(
  input: SaveSeriesDatesInput,
): Promise<{ success: boolean; error?: string; nextDate?: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "You are not signed in." };

  const { data: profile } = await supabase.from("profiles").select("id").eq("user_id", user.id).maybeSingle();
  if (!(await canManageSeries(supabase, user.id, profile?.id ?? null, input.seriesId))) {
    return { success: false, error: "You can only change dates of a series you organize." };
  }

  const admin = createAdminClient();
  const { data: events, error } = await admin
    .from("events")
    .select("id, short_id, title, start_date, end_date, start_time, cancelled, updated_at, status, segments")
    .eq("series_id", input.seriesId)
    .order("start_date");
  if (error || !events) return { success: false, error: "The dates could not be loaded. Please try again." };

  const changes = new Map(input.changes.map((c) => [c.id, c]));
  if (!changes.size) return { success: false, error: "Nothing was changed." };
  if ([...changes.keys()].some((id) => !events.some((e) => e.id === id))) return { success: false, error: STALE_DATES };

  const today = new Date().toISOString().slice(0, 10);
  const rows: SeriesDateRow[] = events.map((e) => ({
    id: e.id,
    title: e.title,
    startDate: e.start_date,
    endDate: e.end_date,
    startTime: e.start_time,
    cancelled: e.cancelled,
    updatedAt: e.updated_at,
    locked: !changes.has(e.id),
  }));
  const draft = Object.fromEntries(
    rows.map((r) => {
      const c = changes.get(r.id);
      return [r.id, { date: c ? String(c.date) : r.startDate, cancelled: c ? Boolean(c.cancelled) : r.cancelled }];
    }),
  );
  const problem = Object.values(dateProblems(rows, draft, today))[0];
  if (problem) return { success: false, error: problem };

  const renewal = await getSeriesRenewalInfo(input.seriesId);
  const { error: saveError } = await supabase.rpc("change_series_dates", {
    p_series_id: input.seriesId,
    p_changes: events
      .filter((e) => changes.has(e.id))
      .map((e) => {
        const { date, cancelled } = draft[e.id];
        return {
          id: e.id,
          updated_at: changes.get(e.id)!.updatedAt,
          start_date: date,
          end_date: endDateFor({ startDate: e.start_date, endDate: e.end_date }, date),
          segments: adaptSegments(e.segments, daysBetween(e.start_date, date), true),
          cancelled,
        };
      }),
  });
  if (saveError) {
    if (saveError.message.includes("series_dates_stale")) return { success: false, error: STALE_DATES };
    console.error("change series dates failed:", saveError.message);
    return { success: false, error: "The dates could not be saved. Nothing was changed. Please try again." };
  }

  const moved = events.filter((e) => changes.has(e.id) && draft[e.id].date !== e.start_date);
  if (moved.length) {
    const days = Number.isInteger(input.rhythmDays) && Math.abs(input.rhythmDays) <= 366 ? input.rhythmDays : 0;
    await storeSeriesRhythm(renewal, days);
  }

  const published = moved.filter((e) => e.status === "published");
  if (published.length) {
    const [{ data: series }, { data: posts }] = await Promise.all([
      admin.from("event_series").select("title").eq("id", input.seriesId).maybeSingle(),
      admin.from("tg_announcements").select("entity_id").in("entity_id", published.map((e) => e.id)).is("deleted_at", null),
    ]);
    const posted = new Set((posts ?? []).map((p) => p.entity_id));
    await notifyAdminSeriesDatesMoved(
      series?.title ?? "series",
      published.length,
      published.filter((e) => posted.has(e.id)).map((e) => e.short_id),
    );
  }

  for (const e of events) if (changes.has(e.id)) revalidatePath(`/events/${buildEventSlug(e.short_id, e.title)}`);
  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/series/${input.seriesId}`);

  const nextDate = events
    .filter((e) => ["published", "pending"].includes(e.status) && !draft[e.id].cancelled && draft[e.id].date >= today)
    .map((e) => draft[e.id].date)
    .sort()[0];
  return { success: true, nextDate: nextDate ?? null };
}

// I-171 DEC-3b: "Extend 6 months" for an open-ended series (one with a recurrence rule), the same
// renewal the reminder email offers. Plain form action: the page re-renders with the result.
export async function extendOrganizerSeries(formData: FormData) {
  const seriesId = String(formData.get("seriesId") ?? "");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/auth?next=/dashboard/series/${seriesId}`);

  const { data: profile } = await supabase.from("profiles").select("id").eq("user_id", user.id).maybeSingle();
  if (!(await canManageSeries(supabase, user.id, profile?.id ?? null, seriesId))) redirect("/dashboard");

  const result = await extendSeries({ seriesId, updatedBy: user.id });
  const params = result.ok
    ? new URLSearchParams({ extended: String(result.created), until: result.lastNew ?? "", live: result.published ? "1" : "0" })
    : new URLSearchParams({ extendError: result.error });
  redirect(`/dashboard/series/${seriesId}?${params.toString()}`);
}
