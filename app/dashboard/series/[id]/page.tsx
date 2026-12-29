import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { buildEventSlug } from "@/lib/events";
import { getSeriesDetail } from "@/lib/series";
import { canManageSeries, getEditableDateIds } from "@/lib/series-access";
import { isIsoDate } from "@/lib/series-dates";
import { getSeriesRenewalInfo, nextRenewalDates } from "@/lib/series-renewal";
import { createClient } from "@/lib/supabase/server";

import { extendOrganizerSeries } from "./actions";
import { SeriesAddDatesForm } from "./add-dates-form";
import { SeriesDatesEditor, type SeriesListRow } from "./dates-editor";

// I-171: an organizer's view of one of their series, with every date and a form to add more.
export default async function DashboardSeriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ extended?: string; until?: string; live?: string; extendError?: string; move?: string; to?: string }>;
}) {
  const { id } = await params;
  const { extended, until, live, extendError, move, to } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/auth?next=/dashboard/series/${id}`);

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, is_trusted")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!(await canManageSeries(supabase, user.id, profile?.id ?? null, id))) redirect("/dashboard");

  const series = await getSeriesDetail(id);
  if (!series) notFound();

  const latest = series.instances[series.instances.length - 1];
  const today = new Date().toISOString().slice(0, 10);
  const editable = await getEditableDateIds(supabase, user.id, profile?.id ?? null, id);
  const rows: SeriesListRow[] = series.instances.map((i) => ({
    ...i,
    slug: buildEventSlug(i.shortId, i.title),
    locked: i.startDate < today || !["published", "pending"].includes(i.status) || !editable.has(i.id),
  }));
  // I-171 DEC-3b: only an open-ended series (recurrence rule) gets the one-click extension.
  const renewal = await getSeriesRenewalInfo(id);
  const renewalDates = renewal ? nextRenewalDates(renewal) : [];

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-6 text-slate-900 sm:px-8 lg:px-10">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <Link href="/dashboard" className="text-sm font-medium text-(--color-pine) hover:underline">
          ← Back to your dashboard
        </Link>

        <section className="rounded-[1.75rem] border border-card-edge bg-card/90 p-6 shadow-[0_18px_55px_rgba(106,75,25,0.08)]">
          <p className="text-sm font-semibold uppercase tracking-[0.28em] text-(--color-pine)">Your series</p>
          <h1 className="mt-2 font-serif text-3xl text-slate-950">{series.title}</h1>
          <p className="mt-2 text-sm text-slate-600">
            Every date is its own event, so you can still change the time, teachers or text of one date with
            Edit. To move dates or call some off, or change
            the rhythm, use “Change dates”. To change the text, price or links of all upcoming dates at once, edit any one of them and
            tick “Also apply my changes” next to Save. Past dates stay listed for the record.
          </p>

          <SeriesDatesEditor
            seriesId={series.id}
            rows={rows}
            today={today}
            trusted={Boolean(profile?.is_trusted)}
            // Numbered parts (a course in modules) have no rhythm to change.
            rhythm={series.seriesType === "recurring" ? { current: renewal?.rhythm ?? null, openEnded: Boolean(renewal) } : null}
            initialMove={move && to && isIsoDate(to) ? { id: move, to } : null}
          />
        </section>

        {renewal ? (
          <section className="rounded-[1.75rem] border border-card-edge bg-card/90 p-6 shadow-[0_18px_55px_rgba(106,75,25,0.08)]">
            <h2 className="font-serif text-2xl text-slate-950">Keeps going</h2>
            {extended ? (
              <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                Added {extended} {extended === "1" ? "date" : "dates"}
                {until ? `, until ${until}` : ""}.{" "}
                {live === "1" ? "They are live." : "They go live once we have checked them."}
              </p>
            ) : null}
            {extendError ? (
              <p className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{extendError}</p>
            ) : null}
            <p className="mt-2 text-sm text-slate-600">
              This series has no end date. We list about six months ahead
              {renewal.lastDate ? `, currently until ${renewal.lastDate}` : ""}, and email you before the last date to
              ask if it is still running. You can also extend it now.
            </p>
            {renewalDates.length ? (
              <form action={extendOrganizerSeries} className="mt-4">
                <input type="hidden" name="seriesId" value={series.id} />
                <button
                  type="submit"
                  className="rounded-full bg-(--color-pine-solid) px-5 py-3 text-sm font-semibold text-white hover:opacity-90"
                >
                  Extend 6 months (until {renewalDates[renewalDates.length - 1]})
                </button>
              </form>
            ) : (
              <p className="mt-3 text-sm text-slate-600">It already has dates for the next six months.</p>
            )}
          </section>
        ) : null}

        <SeriesAddDatesForm
          seriesId={series.id}
          seriesTitle={series.title}
          latest={latest ? { date: latest.startDate, title: latest.title, teachers: latest.teachers } : null}
          trusted={Boolean(profile?.is_trusted)}
        />
      </div>
    </main>
  );
}
