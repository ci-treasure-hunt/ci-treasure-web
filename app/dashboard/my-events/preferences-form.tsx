"use client";

import { X } from "lucide-react";
import { useState, useTransition } from "react";

import { cityKeyLabel, type DancerPreferences } from "@/lib/my-events";

import { savePreferences } from "./actions";

type Option = { value: string; label: string };

function Picker({
  label,
  hint,
  options,
  chosen,
  labelOf,
  onChange,
}: {
  label: string;
  hint: string;
  options: Option[];
  chosen: string[];
  labelOf: (value: string) => string;
  onChange: (next: string[]) => void;
}) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-800">
        {label}
        <select
          value=""
          onChange={(e) => e.target.value && onChange([...chosen, e.target.value])}
          className="mt-2 block w-full rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-3 text-base font-normal text-slate-900 sm:text-sm"
        >
          <option value="">{hint}</option>
          {options
            .filter((o) => !chosen.includes(o.value))
            .map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
        </select>
      </label>
      {chosen.length ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {chosen.map((value) => (
            <li key={value}>
              <button
                type="button"
                aria-label={`Remove ${labelOf(value)}`}
                onClick={() => onChange(chosen.filter((c) => c !== value))}
                className="inline-flex items-center gap-1.5 rounded-full border border-violet-300 bg-violet-100 px-3 py-1.5 text-sm font-medium text-violet-700"
              >
                {labelOf(value)}
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function PreferencesForm({ initial, countries, cities }: { initial: DancerPreferences; countries: Option[]; cities: Option[] }) {
  const [prefs, setPrefs] = useState(initial);
  const [result, setResult] = useState<"saved" | "failed" | null>(null);
  const [pending, startTransition] = useTransition();
  const update = (change: Partial<DancerPreferences>) => {
    setPrefs((p) => ({ ...p, ...change }));
    setResult(null);
  };

  return (
    <form
      className="mt-5 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const { ok } = await savePreferences(prefs).catch(() => ({ ok: false }));
          setResult(ok ? "saved" : "failed");
        });
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Picker
          label="Countries"
          hint="Add a country"
          options={countries}
          chosen={prefs.countries}
          labelOf={(v) => countries.find((c) => c.value === v)?.label ?? v}
          onChange={(next) => update({ countries: next })}
        />
        <Picker
          label="Cities"
          hint="Add a city"
          options={cities}
          chosen={prefs.cities}
          labelOf={(v) => cities.find((c) => c.value === v)?.label ?? cityKeyLabel(v)}
          onChange={(next) => update({ cities: next })}
        />
      </div>
      <label className="flex items-start gap-3 text-sm leading-6 text-slate-700">
        <input
          type="checkbox"
          checked={prefs.startWithMine}
          onChange={(e) => update({ startWithMine: e.target.checked })}
          className="mt-1 rounded border-slate-300 text-violet-600"
        />
        Start the events page with my events. One tap there shows all events again.
      </label>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className="rounded-full bg-tint px-5 py-3 text-sm font-semibold text-tint-ink disabled:opacity-60">
          {pending ? "Saving…" : "Save my places"}
        </button>
        <span role="status" className={`text-sm ${result === "failed" ? "text-rose-600" : "text-slate-600"}`}>
          {result === "saved" ? "Saved." : result === "failed" ? "Could not save. Please try again." : ""}
        </span>
      </div>
    </form>
  );
}
