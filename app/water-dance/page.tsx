import { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { EventCard } from "@/components/event-card";
import { CompactTeacherRow } from "@/components/compact-entity-row";
import { ExpandableGrid } from "@/components/expandable-grid";
import { ExpandableList } from "@/components/expandable-list";
import { FbGroupLinks } from "@/components/fb-group-links";
import { PracticeCommunities } from "@/components/practice-communities";
import { PracticeGuideLink } from "@/components/practice-guide-link";
import { SectionNav } from "@/components/section-nav";
import { getPracticeCommunities } from "@/lib/communities";
import { FB_WATER_GROUP } from "@/lib/fb-groups";
import { getWaterEvents, WATER_FEATURE } from "@/lib/events";
import type { EventListItem } from "@/lib/event-display";
import { WATER_PRACTICES } from "@/lib/practice-family";
import { WATER_DANCE_ACCENT } from "@/lib/practice-pages";
import { SITE_URL, SITE_OG_IMAGE } from "@/lib/site";
import { getPracticeTeachers } from "@/lib/teachers";

// I-162 follow-up (2026-11-27): one page for everything that happens in water, on the I-167
// listing-page pattern. Three strands in one chronological list, each card labelled, rather than
// sections: with 3-10 upcoming events per strand, sections would look empty. Split into filters
// or separate pages only once a strand outgrows that.

const PATH = "/water-dance";
const TITLE = "Water Dance & Aquatic Movement Events Worldwide";
const DESCRIPTION =
  "Water dance, aquatic bodywork and Contact Improvisation in water: retreats, festivals and workshops worldwide, in lakes, lagoons, pools and the sea.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}${PATH}` },
  // Explicit block, same reason as the type pages: Next does not deep-merge openGraph.
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}${PATH}`,
    siteName: "CI Treasure Hunt",
    type: "website",
    images: [{ url: SITE_OG_IMAGE, width: 1280, height: 1024, type: "image/jpeg" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [SITE_OG_IMAGE] },
};

// Same backstop as the type pages; the revalidate webhook refreshes it on every events write.
export const revalidate = 86400;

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

function waterStrands(event: EventListItem) {
  const strands: string[] = [];
  if (event.discipline.includes("water_dance")) strands.push("Water dance");
  if (event.discipline.includes("aquatic_bodywork")) strands.push("Aquatic bodywork");
  if (event.features.includes(WATER_FEATURE) && event.discipline.includes("contact_improvisation")) {
    strands.push("CI in water");
  }
  return strands;
}

export default async function WaterDancePage() {
  const today = getTodayDateKey();
  const [{ events, error }, teachers, communities] = await Promise.all([
    getWaterEvents(today),
    getPracticeTeachers(WATER_PRACTICES, today),
    getPracticeCommunities(WATER_PRACTICES),
  ]);
  const countryCount = new Set(events.map((e) => e.country)).size;

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 overflow-hidden rounded-[2rem] border border-card-edge shadow-[0_25px_90px_rgba(105,73,22,0.12)]">
          <div className={`flex min-h-52 flex-col justify-end px-6 py-8 sm:px-8 ${WATER_DANCE_ACCENT}`}>
            <div className="max-w-3xl space-y-3">
              <h1 className="font-serif text-4xl leading-tight tracking-tight text-white sm:text-5xl">{TITLE}</h1>
              <p className="max-w-2xl text-white/90">
                Moving in water changes everything: weight, balance, breath and touch. Here you&apos;ll find water
                dance, where dancing in or under water is the practice itself; aquatic bodywork, where one person
                floats and moves another; and Contact Improvisation events that take the dance into a lake, a
                lagoon or the sea.
              </p>
            </div>
          </div>
          {events.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 bg-card px-6 py-4 text-sm font-medium text-slate-700 sm:px-8">
              <span className="flex items-center gap-2">
                <CalendarDays className="size-4 text-(--color-pine)" />
                {events.length} upcoming {events.length === 1 ? "event" : "events"}
              </span>
              {countryCount > 0 && (
                <span className="text-slate-500">
                  in {countryCount} {countryCount === 1 ? "country" : "countries"}
                </span>
              )}
              <SectionNav
                sections={[
                  { id: "events", label: "Events", show: true },
                  { id: "communities", label: "Communities", show: communities.length > 0 },
                  { id: "teachers", label: "Teachers", show: teachers.length > 0 },
                ]}
              />
            </div>
          )}
        </header>

        {error && <p className="mb-6 text-sm text-rose-600">{error}</p>}

        <FbGroupLinks
          lead="Water events of 2 days or more are also shared in our Facebook group:"
          groups={[FB_WATER_GROUP]}
          className="mb-6"
        />

        {!error && events.length === 0 && (
          <p className="text-slate-600">
            No upcoming water events listed right now. Check back soon, or{" "}
            <Link href="/newsletter" className="underline hover:text-slate-800">
              subscribe to the newsletter
            </Link>{" "}
            to hear about new ones.
          </p>
        )}

        <section id="events" className="scroll-mt-24">
          <h2 className="mb-4 font-serif text-2xl text-slate-950">Upcoming events</h2>
          <ExpandableGrid initialCount={9} itemLabel="events">
          {events.map((event) => {
            const strands = waterStrands(event);
            return (
              <div key={event.id} className="flex flex-col gap-2">
                {strands.length > 0 && (
                  <p className="text-xs font-medium uppercase tracking-wide text-[#1f6f8b] dark:text-[#7cc4dd]">{strands.join(" · ")}</p>
                )}
                <EventCard event={event} />
              </div>
            );
          })}
          </ExpandableGrid>
        </section>

        <div id="communities" className="scroll-mt-24">
          <PracticeCommunities practices={WATER_PRACTICES} className="mt-12" />
        </div>

        {teachers.length > 0 && (
          <section id="teachers" className="mt-12 scroll-mt-24">
            <h2 className="mb-2 font-serif text-2xl text-slate-950">Teachers</h2>
            <p className="mb-4 text-sm text-slate-600">
              Teachers in our directory whose work includes water dance or aquatic bodywork.
            </p>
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

        <PracticeGuideLink className="mt-8" />
      </div>
    </main>
  );
}
