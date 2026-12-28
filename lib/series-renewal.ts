// I-171 Stage 5, DEC-3b (2026-11-12): extending an open-ended series by six months. Server-only
// (admin client), no "use server": called from the renewal page, the organizer dashboard and admin.
//
// An open-ended series ("It keeps going, no end date") carries event_series.recurrence_rule. Nothing
// extends it automatically. The owner confirms (email link, dashboard button) or an admin does, and
// only then do the next six months of dates get created. Unconfirmed, the dates run out and the
// nightly archive job ends the listing like any one-off event. The reminder emails are sent by the
// edge function series-renewal-reminders; its state lives in event_series_renewals (deny-all,
// because event_series itself is publicly readable).

import { revalidatePath } from "next/cache";

import { addDays } from "@/lib/date-list";
import { REPEAT_HORIZON_DAYS, REPEAT_MAX_DATES } from "@/lib/organizer-events";
import { addSeriesDates } from "@/lib/series";
import { commonMonthly, firstRenewalDate, nextInRhythm, parseRhythm, rhythmRule, type Rhythm } from "@/lib/series-rhythm";
import { createAdminClient } from "@/lib/supabase/admin";

export type SeriesRenewalInfo = {
  seriesId: string;
  title: string;
  rhythm: Rhythm;
  // Start date of the series' last date (not rejected). Null if every date was rejected.
  lastDate: string | null;
  // I-200: next regular date when the last one may be an exception. Null: last date plus one step.
  rhythmNext: string | null;
};

export type ExtendSeriesResult =
  | { ok: true; created: number; published: boolean; firstNew: string | null; lastNew: string | null }
  | { ok: false; error: string };

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// Null when the series has no rule we can generate from (a finite series, or an admin-made one).
export async function getSeriesRenewalInfo(seriesId: string): Promise<SeriesRenewalInfo | null> {
  const supabase = createAdminClient();
  const { data: series } = await supabase
    .from("event_series")
    .select("id, title, recurrence_rule, rhythm_next")
    .eq("id", seriesId)
    .maybeSingle();
  const rhythm = parseRhythm(series?.recurrence_rule);
  if (!series || !rhythm) return null;

  const { data: last } = await supabase
    .from("events")
    .select("start_date")
    .eq("series_id", seriesId)
    .neq("status", "rejected")
    .eq("hide", false)
    .order("start_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  return { seriesId: series.id, title: series.title, rhythm, lastDate: last?.start_date ?? null, rhythmNext: series.rhythm_next ?? null };
}

// The dates a renewal adds: continuing the pattern after the last date, from today on (a series
// that already lapsed picks up again on the next date in its rhythm), up to the six-month horizon.
export function nextRenewalDates(
  info: Pick<SeriesRenewalInfo, "lastDate" | "rhythm" | "rhythmNext">,
  today = todayIso(),
): string[] {
  if (!info.lastDate) return [];
  const horizon = addDays(today, REPEAT_HORIZON_DAYS);
  let next = firstRenewalDate(info.lastDate, info.rhythm, info.rhythmNext, today);
  const dates: string[] = [];
  while (next <= horizon && dates.length < REPEAT_MAX_DATES) {
    dates.push(next);
    next = nextInRhythm(info.rhythm, next);
  }
  return dates;
}

// I-200: call before dates of the series change. Stores where the rhythm continues, moved by
// shiftDays when the organizer moved the rhythm itself (0 for exceptions). No-op without a rule.
export async function storeSeriesRhythm(
  info: SeriesRenewalInfo | null,
  shiftDays: number,
  // The upcoming dates after the change: a monthly series that moved gets its new weekday from them.
  datesAfter: string[] = [],
): Promise<void> {
  if (!info?.lastDate) return;
  let rhythm = info.rhythm;
  let next = addDays(firstRenewalDate(info.lastDate, rhythm, info.rhythmNext, ""), shiftDays);
  if (rhythm.unit === "month" && shiftDays && datesAfter.length) {
    rhythm = commonMonthly(datesAfter) ?? rhythm;
    next = nextInRhythm(rhythm, [...datesAfter].sort()[datesAfter.length - 1]);
  }
  const { error } = await createAdminClient()
    .from("event_series")
    .update({ rhythm_next: next, recurrence_rule: rhythmRule(rhythm) })
    .eq("id", info.seriesId);
  if (error) console.error("series rhythm not stored:", info.seriesId, error.message);
}

// I-200: one date edited on its own (edit form). Moving the last date away from an otherwise regular
// rhythm is an exception, so remember the rhythm first. If the date before it is already off the
// rhythm, the organizer is moving the dates one by one, and renewals should follow the new ones.
export async function keepRhythmBeforeSingleMove(seriesId: string, eventId: string, oldStart: string): Promise<void> {
  const info = await getSeriesRenewalInfo(seriesId);
  if (!info || info.lastDate !== oldStart) return;
  const { data: before } = await createAdminClient()
    .from("events")
    .select("start_date")
    .eq("series_id", seriesId)
    .neq("id", eventId)
    .neq("status", "rejected")
    .eq("hide", false)
    .order("start_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (before && nextInRhythm(info.rhythm, before.start_date) === oldStart) await storeSeriesRhythm(info, 0);
}

// Adds the next six months. New dates copy the latest date (teachers, organizers, contacts) and go
// live at once when the series was already reviewed (any date published or archived); a series
// that never got past review keeps them pending. Resets the reminder state either way.
export async function extendSeries(opts: { seriesId: string; updatedBy: string | null }): Promise<ExtendSeriesResult> {
  const info = await getSeriesRenewalInfo(opts.seriesId);
  if (!info) return { ok: false, error: "This series has no repeating pattern to continue." };
  if (!info.lastDate) return { ok: false, error: "This series has no date to continue from." };

  const dates = nextRenewalDates(info);
  if (!dates.length) return { ok: false, error: "This series already has dates for the next six months." };

  const supabase = createAdminClient();
  const result = await addSeriesDates({
    seriesId: info.seriesId,
    dates,
    copyTeachers: true,
    updatedBy: opts.updatedBy,
    source: "series_renewal",
  });
  const createdIds = result.created.map((c) => c.id);

  const { count: reviewed } = await supabase
    .from("events")
    .select("id", { count: "exact", head: true })
    .eq("series_id", info.seriesId)
    .in("status", ["published", "archived"]);
  const published = Boolean(reviewed) && createdIds.length > 0;
  if (published) {
    // One update for all dates: the announce series guard posts nothing for dates identical to
    // what was already announced (_shared/series-guard.ts).
    await supabase.from("events").update({ status: "published" }).in("id", createdIds);
  }

  await supabase.from("event_series_renewals").upsert({
    series_id: info.seriesId,
    token: null,
    reminder_count: 0,
    reminded_at: null,
    last_date: null,
    updated_at: new Date().toISOString(),
  });

  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/series/${info.seriesId}`);
  revalidatePath(`/admin/series/${info.seriesId}`);

  const created = result.created.map((c) => c.startDate).sort();
  return {
    ok: true,
    created: created.length,
    published,
    firstNew: created[0] ?? null,
    lastNew: created[created.length - 1] ?? null,
  };
}

// The series a reminder link points at, or null for an unknown or already-used token.
export async function findSeriesByRenewalToken(token: string): Promise<SeriesRenewalInfo | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const { data } = await createAdminClient()
    .from("event_series_renewals")
    .select("series_id")
    .eq("token", token)
    .maybeSingle();
  return data ? getSeriesRenewalInfo(data.series_id) : null;
}
