"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MapPin, Search, X, Filter } from "lucide-react";

import type { VenueListItem } from "@/lib/venues";
import type { CountryMapMarker } from "@/lib/country-pages";
import { CountryCombinedMap } from "@/components/country-combined-map";
import { VenueCard } from "@/components/entity-cards";
import { Button } from "@/components/ui/button";
import { CONTINENT_COUNTRIES, CONTINENT_LABELS } from "@/lib/continents";
import { CONTINENT_SECTIONS, getContinent } from "@/lib/entity-continents";
import { getCountryLabelWithArticle } from "@/lib/event-display";
import { getCountryFlag } from "@/lib/utils";

// Countries with more venues than this start shortened, so Germany does not push the rest away.
const VENUES_PER_COUNTRY = 6;

type VenuesClientProps = {
  initialVenues: VenueListItem[];
  initialCountries: Array<{ value: string; label: string }>;
  /** ISO code -> slug, only for countries that have a page. */
  countryPageSlugs: Record<string, string>;
  /** Venue id -> "3 upcoming events"; venues without upcoming events are missing. */
  upcomingLabels: Record<string, string>;
  initialError: string | null;
};

export function VenuesClient({
  initialVenues,
  initialCountries,
  countryPageSlugs,
  upcomingLabels,
  initialError,
}: VenuesClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const selectedCountry = searchParams.get("country") ?? "";

  function setParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    const qs = params.toString();
    router.replace(qs ? `/venues?${qs}` : "/venues", { scroll: false });
  }

  const setSelectedCountry = (v: string) => setParam("country", v);

  const activeFilterCount = [selectedCountry].filter(Boolean).length;

  const resetFilters = () => {
    router.replace("/venues", { scroll: false });
    setSearchQuery("");
  };

  const groupedCountryOptions = useMemo(() => {
    const groups = (["americas", "emea", "apac"] as const).map((key) => ({
      key,
      label: CONTINENT_LABELS[key],
      value: `__continent_${key}`,
      countries: initialCountries.filter((o) => CONTINENT_COUNTRIES[key].includes(o.value)),
    }));
    return groups.filter((g) => g.countries.length > 0);
  }, [initialCountries]);

  const filteredVenues = useMemo(() => {
    return initialVenues.filter((venue) => {
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const nameMatch = venue.name?.toLowerCase().includes(query);
        const cityMatch = venue.city?.toLowerCase().includes(query);
        const countryMatch = venue.country?.toLowerCase().includes(query);
        if (!nameMatch && !cityMatch && !countryMatch) return false;
      }

      if (selectedCountry) {
        if (selectedCountry.startsWith("__continent_")) {
          const key = selectedCountry.slice("__continent_".length);
          if (!CONTINENT_COUNTRIES[key]?.includes(venue.countryIso)) return false;
        } else if (venue.countryIso !== selectedCountry) {
          return false;
        }
      }

      return true;
    });
  }, [initialVenues, searchQuery, selectedCountry]);

  const mapMarkers = useMemo<CountryMapMarker[]>(
    () =>
      filteredVenues.flatMap((v) =>
        v.lat === null || v.lng === null
          ? []
          : [{
              id: v.id,
              type: "venue" as const,
              title: v.name,
              subtitle: [v.city, v.country].filter(Boolean).join(", "),
              href: `/venues/${v.slug}`,
              lat: v.lat,
              lng: v.lng,
            }],
      ),
    [filteredVenues],
  );

  // initialCountries is already sorted by label.
  const countryGroups = useMemo(
    () =>
      initialCountries
        .map(({ value, label }) => ({ iso: value, label, venues: filteredVenues.filter((v) => v.countryIso === value) }))
        .filter((group) => group.venues.length > 0),
    [initialCountries, filteredVenues],
  );
  // Same sections and order as /countries; "Other" only catches a country missing from that list.
  const continentGroups = useMemo(
    () =>
      [...CONTINENT_SECTIONS, { key: null, label: "Other" }]
        .map(({ key, label }) => ({ label, countries: countryGroups.filter((g) => getContinent(g.iso) === key) }))
        .filter((c) => c.countries.length > 0),
    [countryGroups],
  );
  const isFiltered = Boolean(searchQuery.trim() || selectedCountry);

  if (initialError) {
    return (
      <div className="mx-auto max-w-4xl text-center">
        <div className="mb-6 rounded-2xl border-2 border-amber-200 bg-amber-50 p-6">
          <p className="mb-2 font-serif text-2xl text-amber-900">Unable to load venues</p>
          <p className="text-amber-800">{initialError}</p>
        </div>
        <p className="text-sm text-slate-500">
          Please try again later or contact us if the problem persists.
        </p>
      </div>
    );
  }

  return (
    <>
        {/* Search & Filter Toolbar */}
        <div className="mb-8 flex flex-col gap-4 rounded-xl border border-(--color-sand-strong) bg-card p-4 shadow-sm md:p-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by name, city, or country..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 py-3 pr-4 pl-11 text-sm outline-none transition focus:border-violet-400 focus:bg-card focus:ring-2 focus:ring-violet-100"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 right-4 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>

            <div className="flex gap-2 border-t border-slate-100 pt-3 sm:border-none sm:pt-0 lg:hidden">
              <button
                onClick={() => setFiltersOpen((o) => !o)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                  filtersOpen || activeFilterCount > 0
                    ? "bg-violet-100 text-violet-700"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Filter className="size-4" />
                Filters
                {activeFilterCount > 0 && !filtersOpen && (
                  <span className="rounded-full bg-btn px-1.5 py-0.5 text-[10px] font-bold leading-none text-btn-ink">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className={`flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 md:pt-4 ${filtersOpen ? "flex" : "hidden"} lg:flex`}>
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              <select
                aria-label="Filter by country"
                value={selectedCountry}
                onChange={(e) => setSelectedCountry(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-card px-3 py-2 text-xs text-slate-700 outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100 sm:w-44"
              >
                <option value="">All Countries</option>
                {groupedCountryOptions.map((group) => (
                  <optgroup key={group.key} label={group.label}>
                    <option value={group.value}>All {group.label}</option>
                    {group.countries.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-4 text-xs font-semibold text-slate-500 w-full justify-between sm:w-auto sm:justify-end border-t border-slate-50 pt-2 sm:border-none sm:pt-0">
              <span>
                {filteredVenues.length} of {initialVenues.length} venues
              </span>
              {(searchQuery || selectedCountry) && (
                <button onClick={resetFilters} className="text-violet-600 hover:text-violet-800 transition">
                  Clear all filters
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mb-10">
          <div className="h-72 w-full sm:h-96 lg:h-[460px]">
            <CountryCombinedMap markers={mapMarkers} letPageScroll />
          </div>
          <p className="mt-2 hidden text-xs text-slate-500 pointer-coarse:block">Use two fingers to move the map.</p>
        </div>

        {countryGroups.length > 0 ? (
          <div className="flex flex-col gap-14">
            {continentGroups.map((continent) => (
              <section key={continent.label}>
                <h2 className="mb-6 border-b border-(--color-sand-strong) pb-2 font-serif text-3xl text-slate-950">
                  {continent.label}
                </h2>
                <div className="flex flex-col gap-10">
                  {continent.countries.map((group) => (
                    <CountrySection
                      key={group.iso}
                      iso={group.iso}
                      label={group.label}
                      venues={group.venues}
                      pageSlug={countryPageSlugs[group.iso]}
                      upcomingLabels={upcomingLabels}
                      showAll={isFiltered}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-card/75 px-6 py-16 text-center">
            <p className="font-serif text-xl font-medium text-slate-900">No venues found.</p>
            <p className="mt-2 text-sm text-slate-500">
              Try widening your parameters or clearing the search box.
            </p>
            <Button
              onClick={resetFilters}
              variant="outline"
              size="sm"
              className="mt-4 border-violet-200 text-violet-600 hover:bg-violet-50"
            >
              Reset Filters
            </Button>
          </div>
        )}

        <section className="mt-12 rounded-2xl border border-(--color-sand-strong) bg-(--color-sand) p-8 text-center text-slate-900">
          <h2 className="mb-2 font-serif text-2xl">Is your venue missing?</h2>
          <p className="mx-auto mb-6 max-w-2xl text-sm leading-6 text-slate-700">
            Add it, and organizers can pick it for their events right away. This list stays curated: we look at
            every venue by hand before it gets its own page here.
          </p>
          <Link
            href="/venues/new"
            className="inline-flex items-center gap-2 rounded-full bg-tint px-6 py-3 text-sm font-semibold text-tint-ink transition hover:opacity-90"
          >
            <MapPin className="size-4" />
            Add a venue
          </Link>
        </section>
    </>
  );
}

function CountrySection({
  iso,
  label,
  venues,
  pageSlug,
  upcomingLabels,
  showAll,
}: {
  iso: string;
  label: string;
  venues: VenueListItem[];
  pageSlug: string | undefined;
  upcomingLabels: Record<string, string>;
  showAll: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = showAll || expanded ? venues : venues.slice(0, VENUES_PER_COUNTRY);

  return (
    <section aria-labelledby={`venues-${iso}`}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={`venues-${iso}`} className="font-serif text-xl text-slate-950">
          <span className="mr-2.5" aria-hidden="true">{getCountryFlag(iso)}</span>
          {label}
          <span className="ml-2.5 font-sans text-sm font-normal text-slate-500">
            {venues.length} {venues.length === 1 ? "venue" : "venues"}
          </span>
        </h3>
        {pageSlug && (
          <Link href={`/${pageSlug}`} className="text-sm font-medium text-(--color-pine) hover:underline">
            Contact Improvisation in {getCountryLabelWithArticle(iso)} &rarr;
          </Link>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((venue) => (
          <VenueCard key={venue.id} venue={venue} upcomingLabel={upcomingLabels[venue.id]} headingLevel="h4" />
        ))}
      </div>
      {visible.length < venues.length && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-4 rounded-full border border-(--color-sand-strong) bg-card px-5 py-2 text-sm font-semibold text-slate-700 transition hover:border-(--color-pine) hover:text-(--color-pine)"
        >
          Show all {venues.length} venues in {getCountryLabelWithArticle(iso)}
        </button>
      )}
    </section>
  );
}
