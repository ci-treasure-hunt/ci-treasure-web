"use client";

import dynamic from "next/dynamic";

import type { CountryIndexEntry } from "@/lib/country-index";

// Leaflet touches `window` at import time, same reason as country-combined-map.tsx.
const Inner = dynamic(() => import("./countries-map-inner"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-slate-100" />,
});

export function CountriesMap({ countries }: { countries: CountryIndexEntry[] }) {
  return (
    <div className="h-72 overflow-hidden rounded-2xl border border-(--color-sand-strong) bg-slate-100 sm:h-[26rem]">
      <Inner countries={countries} />
    </div>
  );
}
