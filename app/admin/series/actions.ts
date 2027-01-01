"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdminUser } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { recurrenceRuleFor, type RepeatMode } from "@/lib/organizer-events";
import { addSeriesDates, createSeriesFromEvent, parseDateList, type SeriesType } from "@/lib/series";
import { extendSeries } from "@/lib/series-renewal";
import { ensureTitleCards } from "@/lib/title-card-store";

// requireAdminUser() only carries the email; the series/event rows record the auth user id.
async function requireAdminUserId(): Promise<string> {
  await requireAdminUser();
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user) throw new Error("Not signed in.");
  return user.id;
}

export type AddDatesState = {
  message: string;
  created: Array<{ shortId: string; startDate: string }>;
  problems: string[];
} | null;

export async function addDatesAction(_prev: AddDatesState, formData: FormData): Promise<AddDatesState> {
  const userId = await requireAdminUserId();
  const seriesId = String(formData.get("seriesId") ?? "");
  const { dates, invalid } = parseDateList(String(formData.get("dates") ?? ""));
  if (!dates.length) {
    return { message: "No valid dates found.", created: [], problems: invalid.map((d) => `${d}: not a date`) };
  }

  const result = await addSeriesDates({
    seriesId,
    dates,
    templateEventId: String(formData.get("templateEventId") ?? "") || null,
    copyTeachers: formData.get("copyTeachers") === "on",
    updatedBy: userId,
  });

  revalidatePath(`/admin/series/${seriesId}`);
  revalidatePath("/admin/series");
  revalidatePath("/admin/events/pending");

  return {
    message: `${result.created.length} ${result.created.length === 1 ? "date" : "dates"} added as pending.`,
    created: result.created.map(({ shortId, startDate }) => ({ shortId, startDate })),
    problems: [
      ...invalid.map((d) => `${d}: not a date`),
      ...result.skipped.map((s) => `${s.date}: ${s.reason}`),
    ],
  };
}

export async function createSeriesAction(formData: FormData) {
  const userId = await requireAdminUserId();
  const shortId = String(formData.get("shortId") ?? "").trim();
  const seriesType = String(formData.get("seriesType") ?? "recurring") as SeriesType;
  if (!shortId) throw new Error("Enter the short ID of an existing event.");

  const { data: event, error } = await createAdminClient()
    .from("events")
    .select("id")
    .eq("short_id", shortId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!event) throw new Error(`No event with short ID ${shortId}.`);

  const seriesId = await createSeriesFromEvent({
    eventId: event.id,
    title: String(formData.get("title") ?? ""),
    seriesType: seriesType === "sequential" || seriesType === "editions" ? seriesType : "recurring",
    createdBy: userId,
  });

  revalidatePath("/admin/series");
  redirect(`/admin/series/${seriesId}`);
}

// One statement on purpose: every date flips together, and the announce series guard
// (_shared/series-guard.ts) posts only the earliest of a batch of identical dates.
export async function publishPendingDatesAction(formData: FormData) {
  await requireAdminUser();
  const seriesId = String(formData.get("seriesId") ?? "");
  if (!seriesId) throw new Error("Missing series id.");
  const admin = createAdminClient();
  const { data: pending } = await admin.from("events").select("id").eq("series_id", seriesId).eq("status", "pending");
  await ensureTitleCards((pending ?? []).map((e) => e.id));
  const { error } = await admin
    .from("events")
    .update({ status: "published" })
    .eq("series_id", seriesId)
    .eq("status", "pending");
  if (error) throw new Error(error.message);
  revalidatePath(`/admin/series/${seriesId}`);
  revalidatePath("/admin/events/pending");
  revalidatePath("/");
}

// I-171 DEC-3b: admin side of the renewal. An ownerless series (most of the ones we added by hand)
// never gets a reminder email, so the series list shows what ends within four weeks and these two
// actions keep it going: set the pattern once, then extend by six months like the email link does.
export async function setSeriesRecurrenceAction(formData: FormData) {
  await requireAdminUser();
  const seriesId = String(formData.get("seriesId") ?? "");
  const repeat = String(formData.get("repeat") ?? "");
  // The pattern an organizer picked on their own series page (monthly, every 3 weeks): unchanged.
  if (repeat === "other") return;
  const rule = repeat === "" ? null : recurrenceRuleFor(repeat as RepeatMode);
  if (repeat !== "" && !rule) throw new Error("Unknown pattern.");
  const { error } = await createAdminClient().from("event_series").update({ recurrence_rule: rule, rhythm_next: null }).eq("id", seriesId);
  if (error) throw new Error(error.message);
  revalidatePath(`/admin/series/${seriesId}`);
  revalidatePath("/admin/series");
}

export async function extendSeriesAction(formData: FormData) {
  const userId = await requireAdminUserId();
  const seriesId = String(formData.get("seriesId") ?? "");
  const result = await extendSeries({ seriesId, updatedBy: userId });
  const params = result.ok
    ? new URLSearchParams({ extended: String(result.created), until: result.lastNew ?? "" })
    : new URLSearchParams({ extendError: result.error });
  redirect(`/admin/series/${seriesId}?${params.toString()}`);
}
