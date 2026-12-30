import { Metadata } from "next";
import Link from "next/link";

import { collapseRecurringSeries, isOnlineEvent, mapAccent, type EventListItem } from "@/lib/event-display";
import { EVENT_TYPE_PAGES } from "@/lib/event-type-pages";
import { getUpcomingEvents, WATER_FEATURE } from "@/lib/events";
import { WATER_PRACTICES } from "@/lib/practice-family";
import { PRACTICE_PAGES, WATER_DANCE_ACCENT } from "@/lib/practice-pages";
import { SITE_URL, SITE_OG_IMAGE } from "@/lib/site";

// Start page for the format pages (/festivals, /jams, ...) and the practice pages (/water-dance,
// /axis-syllabus, /bmc, /contactango). Cards come from EVENT_TYPE_PAGES and PRACTICE_PAGES, so a new page shows
// up here by itself. /online gets a sentence, not a card, until it has about 8 listings.

const PATH = "/formats";
const TITLE = "Contact Improvisation Formats & Related Practices";
const DESCRIPTION =
  "Jam, workshop, festival, retreat or training? What each Contact Improvisation format is, how long it usually takes and what is coming up, plus related practices.";

export const metadata: Metadata = {
  title: `${TITLE} — CI Treasure Hunt`,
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

// Shortest commitment first. A type missing here goes to the end.
const FORMAT_ORDER = ["jam", "workshop", "long_jam", "retreat", "intensive", "festival", "training"];
const orderOf = (type: string) => (FORMAT_ORDER.indexOf(type) + 1 || FORMAT_ORDER.length + 1);
const FORMATS = [...EVENT_TYPE_PAGES].sort((a, b) => orderOf(a.type) - orderOf(b.type));

const LINK = "font-medium text-(--color-pine) hover:underline";

const SUGGESTIONS = [
  {
    need: "You have never danced Contact Improvisation",
    answer: (
      <>
        Start with a class or a beginner-friendly jam near you.{" "}
        <Link href="/communities" className={LINK}>Local communities</Link> know the regular ones, and many are not on
        our <Link href="/jams" className={LINK}>jams and classes page</Link>.
      </>
    ),
  },
  {
    need: "You have one free weekend",
    answer: (
      <>
        A <Link href="/workshops" className={LINK}>workshop</Link>: one teacher or team, one theme, usually one to
        four days.
      </>
    ),
  },
  {
    need: "You want to meet many dancers and teachers",
    answer: (
      <>
        A <Link href="/festivals" className={LINK}>festival</Link>. If it is your first,{" "}
        <Link href="/guides/first-ci-festival-prep" className={LINK}>our guide</Link> helps you prepare.
      </>
    ),
  },
  {
    need: "You mostly want to dance, not be taught",
    answer: (
      <>
        A <Link href="/long-jams" className={LINK}>long jam</Link>: several days of open dancing.
      </>
    ),
  },
  {
    need: "You want quiet, nature and time",
    answer: (
      <>
        A <Link href="/retreats" className={LINK}>retreat</Link>, most of them with accommodation.
      </>
    ),
  },
  {
    need: "You want to go deeper",
    answer: (
      <>
        An <Link href="/intensives" className={LINK}>intensive</Link> for days of focused study, or a{" "}
        <Link href="/trainings" className={LINK}>training</Link> for a longer path.
      </>
    ),
  },
];

function FormatCard(props: { href: string; name: string; accent: string; length?: string; summary: string; count: number }) {
  return (
    <Link
      href={props.href}
      className="group flex flex-col overflow-hidden rounded-2xl border border-(--color-sand-strong) bg-card transition hover:shadow-lg"
    >
      <div className={`flex min-h-24 items-end px-5 py-4 ${props.accent}`}>
        <h3 className="font-serif text-2xl text-white">{props.name}</h3>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        {props.length && <p className="text-sm font-medium text-slate-900">{props.length}</p>}
        <p className="text-sm leading-6 text-slate-600">{props.summary}</p>
        <p className="mt-auto text-sm font-medium text-(--color-pine) group-hover:underline">
          {props.count > 0 ? `${props.count} upcoming` : "See the page"} →
        </p>
      </div>
    </Link>
  );
}

export default async function FormatsPage() {
  const { events } = await getUpcomingEvents(
    // Berlin date, like the linked pages
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date()),
  );
  // Same rules as the queries behind the linked pages (getEventsByType, getWaterEvents,
  // getPracticeEvents), so a count here matches the number on the page it leads to.
  const inPerson = events.filter((e) => !isOnlineEvent(e));
  const count = (matches: (e: EventListItem) => boolean) => collapseRecurringSeries(inPerson.filter(matches)).length;

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Formats & Practices", item: `${SITE_URL}${PATH}` },
    ],
  };

  return (
    <main className="min-h-screen bg-(--color-mist) text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }}
      />
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-12 px-5 py-8 sm:px-8 lg:px-10">
        <div className="border-l-4 border-(--color-pine) py-1 pl-5">
          <h1 className="font-serif text-4xl tracking-tight text-slate-950 sm:text-5xl">Formats &amp; Practices</h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
            Contact Improvisation happens in many forms, from a two-hour jam to a training that runs for months. Here is
            what each one is, how long it usually takes, and what is coming up.
          </p>
        </div>

        <section aria-labelledby="formats">
          <h2 id="formats" className="mb-5 font-serif text-2xl text-slate-950 sm:text-3xl">
            Contact Improvisation formats
          </h2>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FORMATS.map((f) => (
              <FormatCard
                key={f.path}
                href={f.path}
                name={f.name}
                accent={mapAccent(f.type)}
                length={f.length}
                summary={f.summary}
                count={count(
                  (e) =>
                    (e.type === f.type || !!f.alsoTypes?.includes(e.type)) &&
                    e.discipline.includes("contact_improvisation"),
                )}
              />
            ))}
          </div>
        </section>

        <section
          aria-labelledby="which-one"
          className="rounded-2xl border border-(--color-sand-strong) border-l-4 border-l-(--color-pine) bg-(--color-sand) p-6 sm:p-8"
        >
          <h2 id="which-one" className="mb-5 font-serif text-2xl text-slate-950 sm:text-3xl">
            Which one is for me?
          </h2>
          <dl className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
            {SUGGESTIONS.map((s) => (
              <div key={s.need}>
                <dt className="font-medium text-slate-950">{s.need}</dt>
                <dd className="mt-1 text-sm leading-6 text-slate-700">{s.answer}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="practices">
          <h2 id="practices" className="font-serif text-2xl text-slate-950 sm:text-3xl">
            Related practices
          </h2>
          <p className="mt-2 mb-5 text-sm leading-6 text-slate-600">
            Many Contact Improvisation dancers also explore these. They are practices of their own, so each has its own page.
          </p>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <FormatCard
              href="/water-dance"
              name="Water Dance"
              accent={WATER_DANCE_ACCENT}
              summary="Dancing, floating and being moved in warm water, including aquatic bodywork and Contact Improvisation in water."
              count={count(
                (e) =>
                  WATER_PRACTICES.some((p) => e.discipline.includes(p)) || e.features.includes(WATER_FEATURE),
              )}
            />
            {PRACTICE_PAGES.map((p) => (
              <FormatCard
                key={p.path}
                href={p.path}
                name={p.label}
                accent={p.accent}
                summary={p.summary}
                count={count((e) => e.discipline.includes(p.practice))}
              />
            ))}
          </div>
          <p className="mt-6 text-sm text-slate-600">
            Cannot travel right now?{" "}
            <Link href="/online" className={LINK}>
              See online programs you can join from anywhere →
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
