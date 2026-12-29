"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { addDays, daysBetween } from "@/lib/date-list";
import { REPEAT_HORIZON_DAYS } from "@/lib/organizer-events";
import {
  addedProblems,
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
import {
  commonMonthly,
  describeRhythm,
  monthlyFrom,
  nextInRhythm,
  planRhythm,
  rhythmRule,
  type Rhythm,
} from "@/lib/series-rhythm";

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
  added: string[];
  // The rhythm the dates were filled from, and the first date after them.
  filled: { rhythm: Rhythm; next: string } | null;
};

function startEdit(rows: SeriesListRow[], move?: { id: string; to: string } | null): Edit {
  const draft = draftFrom(rows);
  const settled = Object.fromEntries(rows.map((r) => [r.id, r.startDate]));
  if (move && rows.some((r) => r.id === move.id && !r.locked)) draft[move.id] = { ...draft[move.id], date: move.to };
  return { draft, settled, rhythmDays: 0, added: [], filled: null };
}

// "Fill in the dates": starts again from the saved dates, so an earlier unsaved try is replaced.
function fillRhythm(rows: SeriesListRow[], rhythm: Rhythm, start: string, today: string, openEnded: boolean): Edit {
  const edit = startEdit(rows);
  const until = addDays(today, REPEAT_HORIZON_DAYS);
  const last = rows.filter((r) => !r.cancelled).reduce((max, r) => (r.startDate > max ? r.startDate : max), start);
  const plan = planRhythm(rows, rhythm, start, openEnded && until > last ? until : last, until);
  for (const [id, date] of Object.entries(plan.moved)) {
    edit.draft[id] = { ...edit.draft[id], date };
    edit.settled[id] = date;
  }
  for (const id of plan.removed) edit.draft[id] = { ...edit.draft[id], removed: true };
  return { ...edit, added: plan.added, filled: { rhythm, next: plan.next } };
}

const count = (n: number) => `${n} ${n === 1 ? "date" : "dates"}`;

// I-200: the list of dates, and "Change dates", which turns it into date fields saved in one go.
export function SeriesDatesEditor({
  seriesId,
  rows,
  today,
  trusted,
  rhythm,
  initialMove,
}: {
  seriesId: string;
  rows: SeriesListRow[];
  today: string;
  trusted: boolean;
  // Null: no rhythm to offer.
  rhythm: { current: Rhythm | null; openEnded: boolean } | null;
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

  const { draft, settled, rhythmDays, added, filled } = edit;
  const changed = changedRows(rows, draft);
  const problems = dateProblems(rows, draft, today);
  const newProblems = addedProblems(rows, draft, added, today, addDays(today, REPEAT_HORIZON_DAYS));
  const removedCount = changed.filter((r) => draft[r.id].removed).length;
  const template = [...rows].reverse().find((r) => r.status !== "rejected");
  const weekday = staleWeekday(rows, draft);
  const newlyCancelled = changed.filter((r) => draft[r.id].cancelled && !r.cancelled && !draft[r.id].removed).length;

  // The open question for a row: how far it moved since last answered, and what would come along.
  function question(r: SeriesListRow) {
    const { date, cancelled, removed } = draft[r.id];
    if (r.locked || cancelled || removed || !isIsoDate(date) || date < today || date === settled[r.id]) return null;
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
      return {
        ...e,
        draft: next,
        settled: nextSettled,
        rhythmDays: e.rhythmDays + days,
        added: e.added.map((d) => (isIsoDate(d) && d > e.settled[r.id] ? addDays(d, days) : d)),
      };
    });
  }

  function update(id: string, patch: Partial<DateDraft[string]>) {
    setMessage(null);
    setEdit((e) => (e ? { ...e, draft: { ...e.draft, [id]: { ...e.draft[id], ...patch } } } : e));
  }

  // Where renewals continue after a fill, including a "move them all" made on top of it.
  function rhythmToStore() {
    if (!filled) return null;
    if (!rhythmDays) return { rule: rhythmRule(filled.rhythm), next: filled.next };
    if (filled.rhythm.unit === "weeks") return { rule: rhythmRule(filled.rhythm), next: addDays(filled.next, rhythmDays) };
    const after = rows
      .filter((r) => !r.locked && !draft[r.id].cancelled && !draft[r.id].removed)
      .map((r) => draft[r.id].date)
      .concat(added)
      .sort();
    const moved = commonMonthly(after) ?? filled.rhythm;
    return { rule: rhythmRule(moved), next: nextInRhythm(moved, after[after.length - 1] ?? today) };
  }

  const setAdded = (next: string[]) => {
    setMessage(null);
    setEdit((e) => (e ? { ...e, added: next } : e));
  };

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
          removed: Boolean(draft[r.id].removed),
        })),
        added,
        rhythm: rhythmToStore(),
        rhythmDays: rhythmShiftFor(rows, draft, rhythmDays),
      });
      if (!result.success) {
        setMessage({ ok: false, text: result.error ?? "The dates could not be saved." });
        return;
      }
      const next = result.nextDate ? ` The next one is ${formatSeriesDay(result.nextDate, today)}.` : "";
      const parts = [
        changed.length - removedCount ? `${count(changed.length - removedCount)} changed` : "",
        removedCount ? `${count(removedCount)} removed` : "",
        added.length ? `${count(added.length)} added${result.addedLive ? "" : " (live once we have checked them)"}` : "",
      ].filter(Boolean);
      setMessage({ ok: !result.warning, text: `Saved: ${parts.join(", ")}.${next}${result.warning ? ` ${result.warning}` : ""}` });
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
      {rhythm ? (
        <RhythmPicker
          rows={rows}
          today={today}
          current={rhythm.current}
          disabled={pending}
          onFill={(r, start) => {
            setMessage(null);
            setEdit(fillRhythm(rows, r, start, today, rhythm.openEnded));
          }}
        />
      ) : null}
      {filled ? (
        <p role="status" className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {changed.length || added.length
            ? `Filled in: ${describeRhythm(filled.rhythm)}. Check the list, adjust single dates if you like, then save.`
            : `The dates already run ${describeRhythm(filled.rhythm)}. Nothing to change.`}
        </p>
      ) : null}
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
            if (d.removed) {
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 bg-rose-50/60 px-3 py-3">
                  <div>
                    <p className="font-semibold text-slate-500 line-through">{was}</p>
                    <p className="text-sm text-rose-700">Removed: not in the new rhythm</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => update(r.id, { removed: false })}
                    disabled={pending}
                    aria-label={`Keep ${was}`}
                    className="rounded-full border border-(--color-sand-strong) bg-card px-4 py-2 text-sm font-medium text-slate-700 hover:border-(--color-pine)"
                  >
                    Keep
                  </button>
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
                      className="rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-2 text-sm text-slate-950 outline-none focus:border-(--color-pine) disabled:opacity-50"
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
                  <div className="mt-3 rounded-2xl border border-(--color-pine)/40 bg-card px-4 py-3 text-sm">
                    <p className="font-semibold text-slate-900">
                      Move the {q.later === 1 ? "later date" : `${q.later} later dates`} too, {describeShift(q.days)}?
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => answer(r, q.days, true)}
                        className="rounded-full bg-(--color-pine-solid) px-4 py-2 font-semibold text-white hover:opacity-90"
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

      <div className="mt-4">
        {added.length ? <p className="text-sm font-semibold text-slate-900">New dates</p> : null}
        <ul className="mt-1 space-y-2">
          {added.map((d, i) => (
            <li key={i} className="rounded-2xl bg-emerald-50/70 px-3 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-36 font-semibold text-slate-950">{isIsoDate(d) ? formatSeriesDay(d, today) : "New date"}</span>
                <input
                  type="date"
                  aria-label={`Added date ${i + 1}`}
                  min={today}
                  value={d}
                  disabled={pending}
                  onChange={(e) => setAdded(added.map((x, j) => (j === i ? e.target.value : x)))}
                  className="rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-2 text-sm text-slate-950 outline-none focus:border-(--color-pine)"
                />
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setAdded(added.filter((_, j) => j !== i))}
                  className="text-sm font-semibold text-rose-700"
                >
                  Remove
                </button>
              </div>
              {newProblems[i] ? <p className="mt-2 text-sm text-rose-700">{newProblems[i]}</p> : null}
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={pending}
          onClick={() => setAdded([...added, ""])}
          className="mt-3 text-sm font-semibold text-(--color-pine) hover:underline"
        >
          + Add a date
        </button>
        {added.length && template ? (
          <p className="mt-2 text-sm text-slate-600">
            New dates copy everything from the last one, “{template.title}”. For a guest teacher, use “Add dates”
            below instead. {trusted ? "They go live straight away." : "We check them before they go live."}
          </p>
        ) : null}
      </div>

      <div className="mt-5 space-y-3 text-sm">
        {removedCount ? (
          <p className="text-slate-600">
            {count(removedCount)} will disappear from the site. Old links lead to your next date.
          </p>
        ) : null}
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
            disabled={
              pending ||
              (!changed.length && !added.length) ||
              openQuestion ||
              Object.keys(problems).length > 0 ||
              Object.keys(newProblems).length > 0
            }
            className="rounded-full bg-(--color-ink) px-5 py-3 font-semibold text-(--color-mist) disabled:opacity-50"
          >
            {pending
              ? "Saving…"
              : removedCount || added.length
                ? "Save all changes"
                : changed.length
                  ? `Save ${changed.length} changed ${changed.length === 1 ? "date" : "dates"}`
                  : "Save"}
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

// "Repeats: every 2 weeks, starting from ...", which fills the list below.
function RhythmPicker({
  rows,
  today,
  current,
  disabled,
  onFill,
}: {
  rows: SeriesListRow[];
  today: string;
  current: Rhythm | null;
  disabled: boolean;
  onFill: (rhythm: Rhythm, start: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(current?.unit === "month" ? "month" : String(current?.every ?? 1));
  const [start, setStart] = useState(() => rows.find((r) => !r.locked && !r.cancelled)?.startDate ?? today);
  const validStart = isIsoDate(start) && start >= today;
  const fieldClass =
    "rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-2 text-sm text-slate-950 outline-none focus:border-(--color-pine)";

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 text-sm font-semibold text-(--color-pine) hover:underline"
      >
        Change the rhythm, for example to every 2 weeks
      </button>
    );
  }
  return (
    <div className="mt-3 rounded-2xl border border-(--color-sand-strong) px-4 py-4 text-sm">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 max-w-full flex-col gap-1 font-semibold text-slate-800">
          Repeats
          <select value={choice} onChange={(e) => setChoice(e.target.value)} className={`${fieldClass} w-full`}>
            <option value="1">Every week</option>
            <option value="2">Every 2 weeks</option>
            <option value="3">Every 3 weeks</option>
            <option value="4">Every 4 weeks</option>
            <option value="month">
              {validStart ? describeRhythm(monthlyFrom(start)).replace("every", "Every") : "Monthly"}
            </option>
          </select>
        </label>
        <label className="flex flex-col gap-1 font-semibold text-slate-800">
          Starting from
          <input type="date" min={today} value={start} onChange={(e) => setStart(e.target.value)} className={fieldClass} />
        </label>
        <button
          type="button"
          disabled={disabled || !validStart}
          onClick={() =>
            onFill(choice === "month" ? monthlyFrom(start) : { unit: "weeks", every: Number(choice) as 1 | 2 | 3 | 4 }, start)
          }
          className="rounded-full bg-(--color-pine-solid) px-5 py-2.5 font-semibold text-white disabled:opacity-50"
        >
          Fill in the dates
        </button>
      </div>
      <p className="mt-3 text-slate-600">
        This fills in the list below from the start date on, and replaces changes you haven&apos;t saved. Earlier
        dates and cancelled ones stay.
      </p>
    </div>
  );
}
