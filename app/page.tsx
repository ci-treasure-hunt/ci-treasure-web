import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_PRACTICE } from "@/lib/practices";
import { Suspense } from "react";

import { EventsDashboard } from "@/components/events-dashboard";
import { getUpcomingEvents } from "@/lib/events";
import { getCountryLabel, isOnlineEvent } from "@/lib/event-display";
import { getVenueCountries } from "@/lib/venues";
import { getCommunityCountries } from "@/lib/communities";
import { getCountryIndex } from "@/lib/country-index";
import { SITE_URL } from "@/lib/site";
import { EntityIndex } from "@/components/entity-index";
import { HeroAddButton } from "@/components/hero-add-button";

// I-172: 24h, not 1h. This route is invalidated on write by the Supabase revalidate webhook
// (app/api/revalidate/route.ts), so the timer is only a backstop, not the freshness mechanism.
// At 1h every crawler sweep regenerated it; crawlers outnumber human pageviews here by roughly
// an order of magnitude, and that regeneration is what consumed the ISR Write quota.
export const revalidate = 86400;

const TITLE = "CI Treasure Hunt — Contact Improvisation Events Worldwide";
const DESCRIPTION =
  "A living map of Contact Improvisation events, communities, teachers & venues worldwide. Find jams, festivals, workshops and intensives near you.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  // EventsDashboard's filters live in the URL via router.replace, not real <a href> links, so
  // Googlebot won't discover ?country=/?type=... through normal crawling — but a filtered URL
  // copied from the address bar and shared externally could still get indexed on its own
  // without this, diluting the canonical homepage across filter-combination URLs.
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "CI Treasure Hunt",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    // app/opengraph-image.jpg (site-default, Next.js file convention) applies
    // automatically since this page doesn't set its own openGraph.images.
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

function getTodayDateKey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export default async function Home() {
  const today = getTodayDateKey();
  const [{ events: allEvents, error }, venues, communities, countryIndex] = await Promise.all([
    getUpcomingEvents(today),
    getVenueCountries(),
    getCommunityCountries(),
    getCountryIndex(getTodayDateKey()),
  ]);

  // I-132: a short list instead of every country page (the full set lives on /countries): the
  // pages with the most upcoming events, so it follows the season by itself.
  const topCountries = countryIndex
    .filter((c) => c.hasPage)
    .sort((a, b) => b.events - a.events || a.label.localeCompare(b.label))
    .slice(0, 8);

  // I-191: the homepage is about places (map, country filter, city list). Online programs have
  // their own page; the snapshot keeps them for MCP search.
  const events = allEvents.filter((event) => !isOnlineEvent(event));
  const onlineCount = allEvents.length - events.length;

  // The headline names Contact Improvisation and the calendar opens on it, so its count does too (I-197).
  const ciEvents = events.filter((event) => event.discipline.includes(DEFAULT_PRACTICE));
  const relatedCount = events.length - ciEvents.length;
  const ciCountryCount = new Set(ciEvents.map((event) => event.country).filter(Boolean)).size;

  const countries = Array.from(new Set(events.map((event) => event.country).filter((c): c is string => Boolean(c)))).sort((a, b) =>
    getCountryLabel(a).localeCompare(getCountryLabel(b)),
  );

  // Union across all three entity types, not just events - venues/communities each cover a
  // different (and, for communities, much larger) set of countries than events alone.
  const allCountriesCount = new Set([...countries, ...venues.countries, ...communities.countries]).size;

  return (
    <main className="min-h-screen bg-(--color-mist) text-slate-900">
      <section className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-5 py-8 sm:px-8 lg:px-10">

        {/* Hero */}
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="border-l-4 border-(--color-pine) pl-5 py-1">
            <h1 className="font-serif text-4xl tracking-tight text-slate-950 sm:text-5xl">
              Contact Improvisation events,{" "}
              <Link href="/communities" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                communities
              </Link>
              ,{" "}
              <Link href="/teachers" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                teachers
              </Link>{" "}
              &amp;{" "}
              <Link href="/venues" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                venues
              </Link>
            </h1>
            <p className="mt-3 text-base text-slate-500 sm:text-lg">
              Browse {ciEvents.length} upcoming events across {ciCountryCount} countries
              {relatedCount > 0 ? (
                <>
                  , plus {relatedCount} in{" "}
                  <Link href="/formats#practices" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                    related practices
                  </Link>
                </>
              ) : null}
              {onlineCount > 0 ? (
                <>
                  {relatedCount > 0 ? " and " : ", plus "}
                  <Link href="/online" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                    {onlineCount} online {onlineCount === 1 ? "program" : "programs"}
                  </Link>
                </>
              ) : null}
              .
            </p>
            <div className="mt-5">
              <HeroAddButton href="/events/new" label="Add an event" />
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/ci-hero.jpg"
            alt="Contact improvisation dancers"
            // This is the page's LCP element (confirmed via PageSpeed Insights) —
            // fetchPriority tells the browser to fetch it ahead of lower-priority
            // requests instead of discovering it at normal priority mid-render.
            fetchPriority="high"
            className="w-full h-52 rounded-2xl object-cover shadow-lg lg:w-72 xl:w-96 lg:h-52 xl:h-64"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-950">
            {error}
          </div>
        )}

        {/* Suspense is required here because EventsDashboard calls useSearchParams(), not for
            data (events is already resolved above). Without a fallback matching the real
            dashboard's height, Next's streaming reveal pops the whole grid in at once — the
            content is parsed/styled ahead of time but sits height-0 until JS swaps it into
            place — which shoves everything below it (this section) down in one large layout
            shift. Confirmed via Playwright layout-shift trace against production. */}
        <Suspense fallback={<div className="h-[calc(100vh-270px)] min-h-[500px]" />}>
          <EventsDashboard events={events} today={today} />
        </Suspense>

        <EntityIndex
          basePath="/events"
          label="upcoming events"
          items={events.map((e) => ({
            slug: e.slug,
            name: e.title,
            country: getCountryLabel(e.country),
          }))}
        />

        <section className="mx-auto max-w-3xl border-t border-(--color-sand-strong) pt-8 text-slate-700">
          <h2 className="mb-4 font-serif text-2xl text-slate-950">What is Contact Improvisation?</h2>
          <div className="space-y-4 text-sm leading-7 sm:text-base">
            <p>
              Contact Improvisation (CI) is an improvised dance form. Two or more people move
              together through shared weight and momentum, rather than fixed steps or a set lead,
              staying connected through a rolling point of contact. Steve Paxton originated the
              form in 1972; Nancy Stark Smith became one of its most influential early developers,
              shaping much of what CI is today. It has since spread worldwide, practiced in
              studios, festivals, and open-air jams, as both a dance form and a somatic or
              movement research practice.
            </p>
            {/* I-148: this section asks the pillar guide's exact question and answered it in one
                paragraph with nothing to click. It is also the page most likely to outrank that
                guide for "what is contact improvisation", so linking consolidates the two instead
                of leaving them to compete. Highest-value inbound link the guide cluster has. */}
            <p>
              For the longer answer, see{" "}
              <Link
                href="/guides/what-is-contact-improvisation"
                className="text-violet-600 underline underline-offset-4 hover:text-violet-800"
              >
                what Contact Improvisation is
              </Link>
              , what a first jam is actually like, and whether you need any dance experience. The{" "}
              <Link
                href="/guides/glossary"
                className="text-violet-600 underline underline-offset-4 hover:text-violet-800"
              >
                glossary
              </Link>{" "}
              explains the vocabulary, and{" "}
              <Link
                href="/guides"
                className="text-violet-600 underline underline-offset-4 hover:text-violet-800"
              >
                Learn about CI
              </Link>{" "}
              has more: finding a jam, what to wear, festivals, and how CI differs from other practices.
            </p>
          </div>

          <h2 className="mt-8 mb-4 font-serif text-2xl text-slate-950">About CI Treasure Hunt</h2>
          <div className="space-y-4 text-sm leading-7 sm:text-base">
            <p>
              CI Treasure Hunt is a global directory of Contact Improvisation festivals, jams,
              workshops, intensives, and retreats, along with the{" "}
              <Link href="/communities" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                communities
              </Link>
              ,{" "}
              <Link href="/teachers" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                teachers
              </Link>
              , and{" "}
              <Link href="/venues" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                venues
              </Link>{" "}
              behind them. The directory currently lists {events.length} events,{" "}
              {venues.count} venues, and {communities.count} communities across{" "}
              {allCountriesCount} countries. That includes{" "}
              <Link href="/formats#practices" className="text-violet-600 underline underline-offset-4 hover:text-violet-800">
                related practices
              </Link>{" "}
              such as dance improvisation, Authentic Movement, butoh and water dance.
            </p>
            <p>
              Planning travel and want to find a jam or community wherever you go? Looking for
              your first jam, scouting the festival calendar for your next vacation or journey, or
              trying to find teachers and community near you? This is where to look.
            </p>
            {topCountries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {topCountries.map((c) => (
                  <Link
                    key={c.iso}
                    href={c.href}
                    className="flex items-center gap-1.5 rounded-full border border-(--color-sand-strong) bg-card px-3.5 py-1.5 text-sm font-medium text-slate-800 transition hover:border-(--color-pine) hover:text-(--color-pine)"
                  >
                    <span aria-hidden="true">{c.flag}</span>
                    {c.label}
                  </Link>
                ))}
                <Link href="/countries" className="px-2 text-sm font-medium text-violet-600 underline underline-offset-4 hover:text-violet-800">
                  See all countries
                </Link>
              </div>
            )}
          </div>
        </section>
      </section>
    </main>
  );
}
