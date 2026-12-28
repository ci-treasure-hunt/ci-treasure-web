import { unstable_cache } from "next/cache";

import { CACHE_TAGS, SNAPSHOT_REVALIDATE_SECONDS } from "@/lib/cache-tags";
import { getCommunities } from "@/lib/communities";
import { COUNTRY_POINTS } from "@/lib/country-points";
import { getAllCountrySummaries } from "@/lib/country-pages";
import { getContinent, type Continent } from "@/lib/entity-continents";
import { collapseRecurringSeries, getCountryLabel, isOnlineEvent } from "@/lib/event-display";
import { getUpcomingEvents, slugify } from "@/lib/events";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient as createStaticClient } from "@/lib/supabase/static";
import { getCountryFlag } from "@/lib/utils";
import { getVenues } from "@/lib/venues";

// I-132: every country with something listed, with or without a country page. Feeds the /countries
// map and sections and the homepage's short country list. Labels are resolved here, on the server:
// Intl.DisplayNames differs between Node and browsers for some codes (see ListedPerson).
export type CountryIndexEntry = {
  iso: string;
  label: string;
  flag: string;
  continent: Continent | null;
  /** Country page, or the filtered list that shows what we have when there is no page yet. */
  href: string;
  hasPage: boolean;
  /** First sentence of the summary; null without a page. */
  teaser: string | null;
  communities: number;
  teachers: number;
  /** Upcoming, a recurring series counted once. */
  events: number;
  venues: number;
  point: [number, number] | null;
};

// Same teacher filter as the country page itself (getCountryPageData).
const loadTeacherCountries = unstable_cache(
  async (): Promise<string[]> => {
    const supabase = createStaticClient();
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("profiles")
        .select("id, country")
        .eq("visibility", "public")
        .eq("is_teacher", true)
        .not("country", "is", null)
        .order("id")
        .range(from, to),
    );
    if (error) throw new Error(error.message);
    return data.map((row) => row.country as string);
  },
  ["country-index-teachers-v1"],
  { tags: [CACHE_TAGS.profiles], revalidate: SNAPSHOT_REVALIDATE_SECONDS },
);

function firstSentence(text: string) {
  const sentence = text.split(/(?<=[.!?])\s/)[0];
  return sentence.length > 200 ? `${sentence.slice(0, 197)}...` : sentence;
}

function countBy(values: (string | null | undefined)[]) {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return counts;
}

export async function getCountryIndex(today: string): Promise<CountryIndexEntry[]> {
  const [summaries, { communities }, { venues }, { events }, teacherCountries] = await Promise.all([
    getAllCountrySummaries(),
    getCommunities(),
    getVenues(),
    getUpcomingEvents(today),
    loadTeacherCountries().catch(() => [] as string[]),
  ]);

  // I-197: CI communities only, like the country pages and the default view of /communities.
  const communityCounts = countBy(
    communities.filter((c) => c.discipline.includes("contact_improvisation")).map((c) => c.countryIso),
  );
  const venueCounts = countBy(venues.map((v) => v.countryIso));
  const teacherCounts = countBy(teacherCountries);
  const eventCounts = countBy(collapseRecurringSeries(events.filter((e) => !isOnlineEvent(e))).map((e) => e.country));
  const pages = new Map(summaries.map((s) => [s.iso, s]));

  const isos = new Set([...pages.keys(), ...communityCounts.keys(), ...venueCounts.keys(), ...teacherCounts.keys(), ...eventCounts.keys()]);

  return [...isos]
    .filter((iso) => /^[A-Z]{2}$/.test(iso))
    .map((iso) => {
      const page = pages.get(iso);
      const label = getCountryLabel(iso);
      const listHref = communityCounts.has(iso)
        ? `/communities?country=${iso}`
        : eventCounts.has(iso)
          ? `/?country=${iso}`
          : `/teachers?country=${iso}`;
      return {
        iso,
        label,
        flag: getCountryFlag(iso),
        continent: getContinent(iso),
        href: page ? `/${slugify(label)}` : listHref,
        hasPage: Boolean(page),
        teaser: page ? firstSentence(page.summaryText) : null,
        communities: communityCounts.get(iso) ?? 0,
        teachers: teacherCounts.get(iso) ?? 0,
        events: eventCounts.get(iso) ?? 0,
        venues: venueCounts.get(iso) ?? 0,
        point: COUNTRY_POINTS[iso] ?? null,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}
