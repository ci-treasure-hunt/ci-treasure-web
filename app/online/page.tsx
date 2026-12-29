import { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { EventCard } from "@/components/event-card";
import { getOnlineEvents } from "@/lib/events";
import { ONLINE_FREE_UNTIL_LABEL, disciplineLabel } from "@/lib/event-display";
import { SITE_URL, SITE_OG_IMAGE } from "@/lib/site";

// I-191 (2026-12-08): online programs, with dates (live courses, cohorts, mentorships) or
// self-paced (start anytime). They have no place, so they stay off the map, the country pages and
// the homepage list and live here instead; the homepage links here with a count. Same listing-page
// pattern as /water-dance. Not in the Explore menu or footer until there are about 8 listings
// (decided 2026-12-08). Free to list until the launch cutoff (ONLINE_FREE_UNTIL); spec:
// ci-treasure-hunt/docs/issues/i-191-online-listings.md.

const PATH = "/online";
// "& Movement" because the page also lists related practices (somatics, Open Floor), the way
// /water-dance is "Water Dance & Aquatic Movement". "Online dance courses" would compete for
// ballet/salsa searches we cannot win (decided 2026-12-08).
const TITLE = "Online Contact Improvisation & Movement Courses";
const DESCRIPTION =
  "Online courses in Contact Improvisation and related practices such as somatic movement, dance improvisation and conscious dance: live courses, mentorships and self-paced courses you can join from anywhere. Reviewed by hand.";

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

const ONLINE_ACCENT =
  "bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.3),transparent_22%),linear-gradient(135deg,#1d2340_0%,#4b4f8c_50%,#c9b8e8_100%)]";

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

export default async function OnlinePage() {
  const { events, error } = await getOnlineEvents(getTodayDateKey());

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 overflow-hidden rounded-[2rem] border border-card-edge shadow-[0_25px_90px_rgba(105,73,22,0.12)]">
          <div className={`flex min-h-52 flex-col justify-end px-6 py-8 sm:px-8 ${ONLINE_ACCENT}`}>
            <div className="max-w-3xl space-y-3">
              <h1 className="font-serif text-4xl leading-tight tracking-tight text-white sm:text-5xl">{TITLE}</h1>
              <p className="max-w-2xl text-white/90">
                Contact Improvisation lives in the room, between bodies. Some of its study travels well, though:
                anatomy, solo practice, teaching, reflection, and the conversations around the dance. Here are
                online courses and mentorships, live or self-paced, in CI and in related practices such as
                somatic movement, dance improvisation and conscious dance. Each program shows its practice above
                the listing.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 bg-card px-6 py-4 text-sm font-medium text-slate-700 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-8">
            {events.length > 0 ? (
              <span className="flex items-center gap-2">
                <CalendarDays className="size-4 text-(--color-pine)" />
                {events.length} upcoming {events.length === 1 ? "program" : "programs"}
              </span>
            ) : (
              <span />
            )}
            <Link href="/events/new" className="font-normal text-(--color-pine) hover:underline">
              Teaching online? Listing is free until {ONLINE_FREE_UNTIL_LABEL} →
            </Link>
          </div>
        </header>

        {error && <p className="mb-6 text-sm text-rose-600">{error}</p>}

        {!error && events.length === 0 && (
          <p className="text-slate-600">
            No online programs listed right now. Check back soon, or{" "}
            <Link href="/newsletter" className="underline hover:text-slate-800">
              subscribe to the newsletter
            </Link>{" "}
            to hear about new ones.
          </p>
        )}

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <div key={event.id} className="flex flex-col gap-2">
              {event.discipline.length > 0 && (
                <p className="text-xs font-medium uppercase tracking-wide text-[#4b4f8c] dark:text-[#b3b6ee]">
                  {event.discipline.map(disciplineLabel).join(" · ")}
                </p>
              )}
              <EventCard event={event} />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
