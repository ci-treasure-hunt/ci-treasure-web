import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ExternalLink } from "lucide-react";

import { CompactTeacherRow } from "@/components/compact-entity-row";
import { EventCard } from "@/components/event-card";
import { PracticeCommunities } from "@/components/practice-communities";
import { PracticeGuideLink } from "@/components/practice-guide-link";
import { ExpandableGrid } from "@/components/expandable-grid";
import { ExpandableList } from "@/components/expandable-list";
import { getPracticeCommunities } from "@/lib/communities";
import { getPracticeEvents, getUpcomingEvents } from "@/lib/events";
import type { PracticePageConfig } from "@/lib/practice-pages";
import { SITE_URL, SITE_OG_IMAGE } from "@/lib/site";
import { getPracticeTeachers } from "@/lib/teachers";

export function practicePageMetadata({ title, description, path }: PracticePageConfig): Metadata {
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}${path}` },
    // Explicit block, same reason as the type pages: Next does not deep-merge openGraph.
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${path}`,
      siteName: "CI Treasure Hunt",
      type: "website",
      images: [{ url: SITE_OG_IMAGE, width: 1280, height: 1024, type: "image/jpeg" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [SITE_OG_IMAGE] },
  };
}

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

export async function PracticePage({ config }: { config: PracticePageConfig }) {
  const { practice, label, title, intro, accent, teachersNote, resources } = config;
  const today = getTodayDateKey();
  const [{ events, error }, teachers, communities, allUpcoming] = await Promise.all([
    getPracticeEvents(practice, today),
    getPracticeTeachers(practice, today),
    getPracticeCommunities([practice]),
    // For the "See events" links below: the same list, over all practices, that the link opens.
    resources.some((r) => r.feature) ? getUpcomingEvents(today) : null,
  ]);
  const listedFeatures = new Set(allUpcoming?.events.flatMap((e) => e.features) ?? []);
  const countryCount = new Set(events.map((e) => e.country)).size;
  // On a page with method cards the last section is about the methods, elsewhere it is general reading.
  const resourcesTitle = resources.some((r) => r.feature) ? "Methods" : "Learn more";
  const sections = [
    { id: "events", label: "Events", show: events.length > 0 },
    { id: "communities", label: "Communities", show: communities.length > 0 },
    { id: "teachers", label: "Teachers", show: teachers.length > 0 },
    { id: "learn-more", label: resourcesTitle, show: resources.length > 0 },
  ].filter((s) => s.show);

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 overflow-hidden rounded-[2rem] border border-card-edge shadow-[0_25px_90px_rgba(105,73,22,0.12)]">
          <div className={`flex min-h-52 flex-col justify-end px-6 py-8 sm:px-8 ${accent}`}>
            <div className="max-w-3xl space-y-3">
              <h1 className="font-serif text-4xl leading-tight tracking-tight text-white sm:text-5xl">{title}</h1>
              <p className="max-w-2xl text-white/90">{intro}</p>
            </div>
          </div>
          {events.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 bg-card px-6 py-4 text-sm font-medium text-slate-700 sm:px-8">
              <span className="flex items-center gap-2">
                <CalendarDays className="size-4 text-(--color-pine)" />
                {events.length} upcoming {events.length === 1 ? "event" : "events"}
              </span>
              <span className="text-slate-500">
                in {countryCount} {countryCount === 1 ? "country" : "countries"}
              </span>
              <nav aria-label="On this page" className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
                {sections.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className="rounded-full border border-(--color-sand-strong) px-3 py-1.5 text-(--color-pine) hover:bg-(--color-mist)"
                  >
                    {s.label}
                  </a>
                ))}
              </nav>
            </div>
          )}
        </header>

        <section id="events" className="mb-12 scroll-mt-24">
          <h2 className="mb-4 font-serif text-2xl text-slate-950">Upcoming events</h2>
          {error && <p className="mb-6 text-sm text-rose-600">{error}</p>}
          {!error && events.length === 0 && (
            <p className="text-slate-600">
              No upcoming {label} events listed right now. Check back soon, or{" "}
              <Link href="/newsletter" className="underline hover:text-slate-800">
                subscribe to the newsletter
              </Link>{" "}
              to hear about new ones.
            </p>
          )}
          <ExpandableGrid initialCount={9} itemLabel="events">
            {events.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </ExpandableGrid>
          <p className="mt-6 text-sm text-slate-600">
            Organizing {/^[aeiou]/i.test(label) ? "an" : "a"} {label} event of two days or more?{" "}
            <Link href="/events/new" className="font-medium text-(--color-pine) hover:underline">
              Add it to the calendar →
            </Link>
          </p>
        </section>

        <div id="communities" className="scroll-mt-24">
          <PracticeCommunities practices={[practice]} className="mb-12" />
        </div>

        {teachers.length > 0 && (
          <section id="teachers" className="mb-12 scroll-mt-24">
            <h2 className="mb-2 font-serif text-2xl text-slate-950">Teachers</h2>
            <p className="mb-4 text-sm text-slate-600">{teachersNote}</p>
            <div className="divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-card">
              <ExpandableList
                itemLabel="teachers"
                initialCount={12}
                items={teachers.map((t) => (
                  <CompactTeacherRow key={t.slug} teacher={t} />
                ))}
              />
            </div>
          </section>
        )}

        {resources.length > 0 && (
          <section id="learn-more" className="scroll-mt-24">
            <h2 className="mb-4 font-serif text-2xl text-slate-950">{resourcesTitle}</h2>
            <ul className="grid gap-4 md:grid-cols-3">
              {resources.map((r) => (
                <li key={r.href} className="flex flex-col rounded-xl border border-(--color-sand-strong) bg-card p-5">
                  <a
                    href={r.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 self-start font-serif text-lg text-slate-900 hover:underline"
                  >
                    {r.name}
                    <ExternalLink className="size-4 text-slate-400" aria-hidden="true" />
                  </a>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{r.description}</p>
                  {r.feature && listedFeatures.has(r.feature) && (
                    <Link
                      href={`/?discipline=all&features=${r.feature}`}
                      aria-label={`See ${r.name} events`}
                      className="mt-auto self-start pt-3 text-sm font-medium text-(--color-pine) hover:underline"
                    >
                      See events →
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <PracticeGuideLink className="mt-8" />
      </div>
    </main>
  );
}
