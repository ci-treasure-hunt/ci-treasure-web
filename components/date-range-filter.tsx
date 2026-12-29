"use client";

import { useState } from "react";
import { X } from "lucide-react";

import { parseDateParam } from "@/lib/event-date-range";

function DateField({ label, ariaLabel, value, min, onCommit }: {
  label: string;
  ariaLabel: string;
  value: string;
  min?: string;
  onCommit: (value: string) => void;
}) {
  // The URL holds the committed value. The field keeps its own draft, because writing half-typed
  // dates to the URL and back would reset the field in the middle of typing a year.
  const [draft, setDraft] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setDraft(value);
  }

  return (
    <label className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
      <span className="whitespace-nowrap text-slate-500">{label}</span>
      <input
        type="date"
        aria-label={ariaLabel}
        value={draft}
        min={min}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next === "" || parseDateParam(next)) onCommit(next);
        }}
        className="min-w-0 flex-1 bg-transparent text-xs text-slate-700 outline-none sm:w-28 sm:flex-none"
      />
    </label>
  );
}

export function DateRangeFilter({ from, to, fits, today, onChange }: {
  from: string;
  to: string;
  fits: boolean;
  today: string;
  onChange: (next: { from?: string; to?: string; fits?: boolean }) => void;
}) {
  return (
    <>
      <div
        role="group"
        aria-label="Filter by dates"
        className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs transition focus-within:border-violet-400 focus-within:ring-2 focus-within:ring-violet-100 sm:w-auto"
      >
        <DateField label="Dates from" ariaLabel="From date" value={from} min={today} onCommit={(v) => onChange({ from: v })} />
        <DateField label="to" ariaLabel="To date" value={to} min={from || today} onCommit={(v) => onChange({ to: v })} />
        {(from || to) && (
          <button
            type="button"
            aria-label="Clear dates"
            onClick={() => onChange({ from: "", to: "" })}
            className="shrink-0 text-slate-400 transition hover:text-slate-600"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {from && to && (
        <label className="flex cursor-pointer items-center gap-2 py-1 text-xs text-slate-600 select-none">
          <input
            type="checkbox"
            checked={fits}
            onChange={(e) => onChange({ fits: e.target.checked })}
            className="rounded border-slate-300 text-violet-600 outline-none transition focus:ring-violet-500/20"
          />
          <span>Only events that fit completely</span>
        </label>
      )}
    </>
  );
}
