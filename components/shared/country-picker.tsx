"use client";

import { useState } from "react";

import { COUNTRIES } from "@/lib/countries";
import { ONLINE_COUNTRY } from "@/lib/event-display";

/**
 * Search-and-select a country by name, mirroring VenuePicker's interaction (search-as-you-type,
 * selected chip with a "Change" button) so the two location fields feel consistent. Unlike
 * VenuePicker there's no free-text fallback and no create option — the list is fixed and small
 * enough to always contain a match, and that constraint is the point: it's what makes a typo
 * like "UK" (not a real ISO code — "GB" is) impossible to enter (found live 2026-07-22).
 */
// These pickers usually sit inside a form's <label> wrapper. Safari/WebKit (every iPhone browser)
// then forwards a click on one of their buttons to the label's first control, which after the
// re-render is the "Change" button, so a pick was undone the moment it was made (reproduced
// 2026-10-07: Denmark could not be selected). preventDefault cancels the label's forwarding; it does
// nothing else on a type="button".
// I-191: event forms pass allowOnline. "Online" then sits first, shown before anything is typed,
// and picking it calls onChange(ONLINE_COUNTRY); the form turns that into format = online.
const ONLINE_ENTRY = { code: ONLINE_COUNTRY, name: "Online" };

export function CountryPicker({
  value,
  onChange,
  inputClassName,
  allowOnline = false,
}: {
  value: string;
  onChange: (code: string) => void;
  inputClassName: string;
  allowOnline?: boolean;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const selected = allowOnline && value === ONLINE_COUNTRY ? ONLINE_ENTRY : COUNTRIES.find((c) => c.code === value);
  const countryMatches = q.length ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 8) : [];
  const showOnline = allowOnline && (!q.length || "online".includes(q) || q.includes("online"));
  const matches = showOnline ? [ONLINE_ENTRY, ...countryMatches] : countryMatches;

  if (selected) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-(--color-sand-strong) bg-(--color-mist) px-4 py-3">
        <span className="text-sm font-medium text-slate-900">{selected.name}</span>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onChange("");
          }}
          className="ml-auto text-sm font-semibold text-(--color-pine) hover:underline"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* autoComplete="off" + a name that avoids the literal word "country": browsers'
          built-in address autofill targets exactly this shape (a search field right after a
          City field) by heuristic, not just the autocomplete attribute — it can insert text
          directly into the DOM without firing React's onChange, so the controlled `value={query}`
          snaps back to stale state on the next render and the just-typed text visibly vanishes.
          Reported live 2026-08-04 (organizer typing "Poland" watched it disappear mid-type).
          The 2026-08-04 fix documented this rule but didn't apply it — `name` still contained
          "country" — so the field kept being autofill-hijacked in Safari specifically (WebKit
          is known to ignore autocomplete="off" on heuristically-detected address fields; Chrome/
          Firefox respect it). Reported live 2026-08-18: an organizer on Safari couldn't fill the
          country field at all, had to redo the whole submission in Firefox. Renamed to something
          with no semantic connection to "country" or "location" so the heuristic has nothing to
          match on. */}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className={inputClassName}
        placeholder="Search countries…"
        autoComplete="off"
        name="ci-th-field-b2"
      />
      {matches.length ? (
        <div className="flex flex-col gap-2">
          {matches.map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onChange(c.code);
                setQuery("");
              }}
              className="rounded-2xl border border-(--color-sand-strong) bg-white px-4 py-2 text-left text-sm font-medium text-slate-900 hover:border-(--color-pine)"
            >
              {c.code === ONLINE_COUNTRY ? (
                <>
                  Online <span className="font-normal text-slate-500">(a live course, mentorship or video course)</span>
                </>
              ) : (
                c.name
              )}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
