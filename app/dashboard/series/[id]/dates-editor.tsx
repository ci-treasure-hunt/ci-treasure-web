"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { daysBetween } from "@/lib/date-list";
import {
  changedRows,
  dateProblems,
  describeShift,
  draftFrom,
  formatSeriesDay,
  isIsoDate,
  laterRows,
  moveLater,
  rhythmShiftFor,
  staleWeekday,
  type DateDraft,
  type SeriesDateRow,
} from "@/lib/series-dates";

import { saveSeriesDates } from "./actions";

export type SeriesListRow = SeriesDateRow & { slug: string; status: string; teachers: string[] };

const STATUS_STYLES: Record<string, string> = {
  published: "bg-emerald-100 text-emerald-800",
  pending: "bg-amber-100 text-amber-800",
  archived: "bg-slate-100 text-slate-500",
  rejected: "bg-rose-100 text-rose-800",
  cancelled: "bg-rose-100 text-rose-800",
};

type Edit = {
  draft: DateDraft;
  // The date each row had when "move the later dates too?" was last answered for it.
  settled: Record<string, string>;
  // Days the accepted moves add up to: these move the series' rhythm, single exceptions don't.
  rhythmDays: number;
};

function startEdit(rows: SeriesListRow[], move?: { id: string; to: string } | null): Edit {
  const draft = draftFrom(rows);
  const settled = Object.fromEntries(rows.map((r) => [r.id, r.startDate]));
  if (move && rows.some((r) => r.id === move.id && !r.locked)) draft[move.id] = { ...draft[move.id], date: move.to };
  return { draft, settled, rhythmDays: 0 };
}

const count = (n: number) => `${n} ${n === 1 ? "date" : "dates"}`;

// I-200: the list of dates, and "Change dates", which turns it into date fields saved in one go.
export function SeriesDatesEditor({
  seriesId,
  rows,
  today,
  initialMove,
}: {
  seriesId: string;
  rows: SeriesListRow[];
  today: string;
  // From the edit form of one date: "Move the later dates too".
  initialMove: { id: string; to: string } | null;
}) {
  const [edit, setEdit] = useState<Edit | null>(() => (initialMove ? startEdit(rows, initialMove) : null));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  // True until the page shows the saved dates: editing again before that would start from old ones.
  const [refreshing, startRefresh] = useTransition();
  const router = useRouter();

  const canChange = rows.some((r) => !r.locked);

  if (!edit) {
    return (
      <>
        {message ? (
          <p
            role="status"
            className={`mt-5 rounded-2xl px-4 py-3 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}
          >
            {message.text}
          </p>
        ) : null}
        {canChange ? (
          <button
            type="button"
            disabled={pending || refreshing}
            onClick={() => {
              setMessage(null);
              setEdit(startEdit(rows));
            }}
            className="mt-5 rounded-full bg-(--color-ink) px-5 py-3 text-sm font-semibold text-(--color-mist) disabled:opacity-50"
          >
            Change dates
          </button>
        ) : null}
        <ul className="mt-5 divide-y divide-(--color-sand-strong)">
          {rows.map((r) => {
            const status = r.cancelled ? "cancelled" : r.endDate < today && r.status === "published" ? "archived" : r.status;
            return (
              <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className={`font-semibold text-slate-950 ${r.cancelled ? "line-through" : ""}`}>
                    {formatSeriesDay(r.startDate, today)}
                    {r.endDate !== r.startDate ? ` – ${formatSeriesDay(r.endDate, today)}` : ""}
                  </p>
                  <p className="text-sm text-slate-600">
                    {r.title}
                    {r.teachers.length ? ` · ${r.teachers.join(", ")}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${STATUS_STYLES[status] ?? "bg-slate-100 text-slate-700"}`}
                  >
                    {status}
                  </span>
                  <Link
                    href={`/events/${r.slug}/edit`}
                    className="rounded-full border border-(--color-sand-strong) px-4 py-2 text-sm font-medium text-slate-700 hover:border-(--color-pine) hover:text-(--color-pine)"
                  >
                    Edit
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  const { draft, settled, rhythmDays } = edit;
  const changed = changedRows(rows, draft);
  const problems = dateProblems(rows, draft, today);
  const weekday = staleWeekday(rows, draft);
  const newlyCancelled = changed.filter((r) => draft[r.id].cancelled && !r.cancelled).length;

  // The open question for a row: how far it moved since last answered, and what would come along.
  function question(r: SeriesListRow) {
    const { date, cancelled } = draft[r.id];
    if (r.locked || cancelled || !isIsoDate(date) || date < today || date === settled[r.id]) return null;
    const later = laterRows(rows, draft, r.id).length;
    return later ? { later, days: daysBetween(settled[r.id], date) } : null;
  }
  const openQuestion = rows.some((r) => question(r));

  function answer(r: SeriesListRow, days: number, moveAll: boolean) {
    setEdit((e) => {
      if (!e) return e;
      const nextSettled = { ...e.settled, [r.id]: e.draft[r.id].date };
      if (!moveAll) return { ...e, settled: nextSettled };
      const next = moveLater(rows, e.draft, r.id, days);
      // Dates moved along have been answered by this one.
      for (const l of laterRows(rows, e.draft, r.id)) nextSettled[l.id] = next[l.id].date;
      return { draft: next, settled: nextSettled, rhythmDays: e.rhythmDays + days };
    });
  }

  function update(id: string, patch: Partial<DateDraft[string]>) {
    setMessage(null);
    setEdit((e) => (e ? { ...e, draft: { ...e.draft, [id]: { ...e.draft[id], ...patch } } } : e));
  }

  function save() {
    setMessage(null);
    startTransition(async () => {
      const result = await saveSeriesDates({
        seriesId,
        changes: changed.map((r) => ({
          id: r.id,
          updatedAt: r.updatedAt,
          date: draft[r.id].date,
          cancelled: draft[r.id].cancelled,
        })),
        rhythmDays: rhythmShiftFor(rows, draft, rhythmDays),
      });
      if (!result.success) {
        setMessage({ ok: false, text: result.error ?? "The dates could not be saved." });
        return;
      }
      const next = result.nextDate ? ` The next one is ${formatSeriesDay(result.nextDate, today)}.` : "";
      setMessage({ ok: true, text: `Saved: ${count(changed.length)} changed.${next}` });
      setEdit(null);
      startRefresh(() => {
        router.replace(`/dashboard/series/${seriesId}`, { scroll: false });
        router.refresh();
      });
    });
  }

  return (
    <div className="mt-5">
      <p className="rounded-2xl bg-(--color-mist) px-4 py-3 text-sm text-slate-700">
        Change any date below. Nothing changes on the site until you save. Teachers, text and links stay with
        each date.
      </p>
      <ul className="mt-3 divide-y divide-(--color-sand-strong)">
        {rows
          .filter((r) => r.endDate >= today)
          .map((r) => {
            const d = draft[r.id];
            const was = formatSeriesDay(r.startDate, today);
            if (r.locked) {
              return (
                <li key={r.id} className="py-3 text-sm text-slate-500">
                  {was} · can&apos;t be changed here
                </li>
              );
            }
            const moved = d.date !== r.startDate;
            const q = question(r);
            return (
              <li key={r.id} className={`py-3 ${moved || d.cancelled !== r.cancelled ? "bg-amber-50/60 px-3" : ""}`}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    {moved ? (
                      <p className="font-semibold text-slate-950">
                        <span className="font-normal text-slate-500 line-through">{was}</span>{" "}
                        <span aria-hidden="true">→</span> {isIsoDate(d.date) ? formatSeriesDay(d.date, today) : "?"}
                      </p>
                    ) : (
                      <p className={`font-semibold text-slate-950 ${d.cancelled ? "line-through" : ""}`}>{was}</p>
                    )}
                    <p className="text-sm text-slate-600">{r.title}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="date"
                      aria-label={`New date for ${was}`}
                      min={today}
                      value={d.date}
                      disabled={d.cancelled || pending}
                      onChange={(e) => update(r.id, { date: e.target.value })}
                      className="rounded-2xl border border-(--color-sand-strong) bg-white px-4 py-2 text-sm text-slate-950 outline-none focus:border-(--color-pine) disabled:opacity-50"
                    />
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={d.cancelled}
                        disabled={pending}
                        onChange={(e) => update(r.id, { cancelled: e.target.checked })}
                        className="h-4 w-4"
                      />
                      Not happening
                    </label>
                  </div>
                </div>
                {q ? (
                  <div className="mt-3 rounded-2xl border border-(--color-pine)/40 bg-white px-4 py-3 text-sm">
                    <p className="font-semibold text-slate-900">
                      Move the {q.later === 1 ? "later date" : `${q.later} later dates`} too, {describeShift(q.days)}?
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => answer(r, q.days, true)}
                        className="rounded-full bg-(--color-pine) px-4 py-2 font-semibold text-white hover:opacity-90"
                      >
                        Yes, move them all
                      </button>
                      <button
                        type="button"
                        onClick={() => answer(r, q.days, false)}
                        className="rounded-full border border-(--color-sand-strong) px-4 py-2 font-medium text-slate-700 hover:border-(--color-pine)"
                      >
                        No, only this one
                      </button>
                    </div>
                  </div>
                ) : null}
                {/* While the question is open, moving the rest usually clears a clash. */}
                {problems[r.id] && !q ? <p className="mt-2 text-sm text-rose-700">{problems[r.id]}</p> : null}
              </li>
            );
          })}
      </ul>

      <div className="mt-5 space-y-3 text-sm">
        {weekday ? (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-amber-900">
            The title says {weekday}. After saving, check the title and description of these dates.
          </p>
        ) : null}
        {newlyCancelled ? (
          <p className="text-slate-600">
            {newlyCancelled === 1 ? "The date" : `The ${newlyCancelled} dates`} marked “Not happening” will be shown
            as cancelled.
          </p>
        ) : null}
        {openQuestion ? (
          <p className="text-slate-700">Please answer the question above first: should the later dates move too?</p>
        ) : null}
        {message ? <p role="alert" className="text-rose-700">{message.text}</p> : null}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={save}
            disabled={pending || !changed.length || openQuestion || Object.keys(problems).length > 0}
            className="rounded-full bg-(--color-ink) px-5 py-3 font-semibold text-(--color-mist) disabled:opacity-50"
          >
            {pending ? "Saving…" : changed.length ? `Save ${changed.length} changed ${changed.length === 1 ? "date" : "dates"}` : "Save"}
          </button>
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              setEdit(null);
            }}
            disabled={pending}
            className="rounded-full border border-(--color-sand-strong) px-5 py-3 font-medium text-slate-700 hover:border-(--color-pine)"
          >
            Undo changes
          </button>
        </div>
      </div>
    </div>
  );
}
