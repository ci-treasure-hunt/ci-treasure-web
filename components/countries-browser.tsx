"use client";

import { useState } from "react";
import Link from "next/link";

import { countryCounts } from "@/lib/country-counts";
import type { CountryIndexEntry } from "@/lib/country-index";
import { CONTINENT_SECTIONS } from "@/lib/entity-continents";

// "Cote" finds "Côte", "turkiye" finds "Türkiye".
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function CountriesBrowser({ countries, canRequest }: { countries: CountryIndexEntry[]; canRequest: boolean }) {
  const [query, setQuery] = useState("");
  const q = fold(query.trim());
  const shown = q ? countries.filter((c) => fold(c.label).includes(q) || c.iso.toLowerCase() === q) : countries;

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col items-start gap-3">
        <label className="flex w-full max-w-md flex-col gap-2 text-sm font-medium text-slate-700">
          Find a country
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a country name"
            className="w-full rounded-2xl border border-(--color-sand-strong) bg-white px-4 py-3 text-base text-slate-950 outline-none transition focus:border-(--color-pine)"
          />
        </label>
        {canRequest && (
          <a href="#missing-country" className="text-sm text-(--color-pine) underline underline-offset-4">
            Your country is missing?
          </a>
        )}
      </div>

      {shown.length === 0 && (
        <p className="text-base text-slate-600" role="status">
          We have nothing listed for &ldquo;{query.trim()}&rdquo; yet. If you know of a jam, a teacher, or a group
          there, please write to{" "}
          <a href="mailto:hello@citreasurehunt.com" className="text-(--color-pine) underline underline-offset-4">
            hello@citreasurehunt.com
          </a>
          .
        </p>
      )}

      {CONTINENT_SECTIONS.map(({ key, label }) => {
        const inSection = shown.filter((c) => c.continent === key);
        if (inSection.length === 0) return null;
        const pages = inSection.filter((c) => c.hasPage);
        const others = inSection.filter((c) => !c.hasPage);
        return (
          <section key={key} aria-labelledby={`countries-${key}`}>
            <h2 id={`countries-${key}`} className="mb-4 font-serif text-2xl text-slate-950">
              {label}
            </h2>
            {pages.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                {pages.map((c) => (
                  <Link
                    key={c.iso}
                    href={c.href}
                    className="group flex flex-col rounded-2xl border border-(--color-sand-strong) bg-white p-4 shadow-sm sm:p-5 transition hover:-translate-y-0.5 hover:border-(--color-pine) hover:shadow-md"
                  >
                    <h3 className="flex items-center gap-2.5 font-serif text-xl text-slate-950 group-hover:text-(--color-pine)">
                      <span className="text-2xl leading-none" aria-hidden="true">
                        {c.flag}
                      </span>
                      {c.label}
                    </h3>
                    <p className="mt-1.5 text-xs font-medium text-slate-500">{countryCounts(c)}</p>
                    <p className="mt-3 hidden text-sm leading-6 text-slate-600 sm:line-clamp-3">{c.teaser}</p>
                  </Link>
                ))}
              </div>
            )}
            {others.length > 0 && (
              <>
                {pages.length > 0 && <h3 className="mt-6 mb-3 text-sm font-medium text-slate-600">Also listed, no country page yet</h3>}
                <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                  {others.map((c) => (
                    <li key={c.iso} className="border-b border-(--color-sand-strong)">
                      <Link href={c.href} className="group flex items-baseline gap-2.5 py-2.5 text-sm">
                        <span aria-hidden="true">{c.flag}</span>
                        <span className="font-medium text-slate-900 group-hover:text-(--color-pine) group-hover:underline">{c.label}</span>
                        <span className="ml-auto text-right text-xs text-slate-500">{countryCounts(c)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
