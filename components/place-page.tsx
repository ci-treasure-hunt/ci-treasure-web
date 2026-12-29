import Link from "next/link";

import { CompactCommunityRow, CompactTeacherRow } from "@/components/compact-entity-row";
import { CountryCombinedMap } from "@/components/country-combined-map";
import { VenueCard } from "@/components/entity-cards";
import { EventCard } from "@/components/event-card";
import { ExpandableList } from "@/components/expandable-list";
import { PlaceWeek } from "@/components/place-week";
import { COMMUNITY_SUBMIT_URL } from "@/lib/communities";
import type { PlacePageData, RegularSession } from "@/lib/place-pages";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const formatDay = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`));

const LIST = "divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-white";
const H2 = "mb-3 font-serif text-xl text-slate-900";
const ASK = "mt-3 text-sm text-slate-500";
const ASK_LINK = "font-medium text-(--color-pine) hover:underline";

// I-133: city page. The week view comes first: "where can I dance this week" is what someone
// searching for a city wants to know.
export function PlacePage({ data }: { data: PlacePageData }) {
  const { place, today, week, regular, events, communities, venues, teachers, mapMarkers } = data;
  const stats = [
    ["regular jams & classes", regular.length, "regular"],
    ["upcoming events", events.length, "events"],
    ["venues", venues.length, "venues"],
    ["teachers", teachers.length, "teachers"],
  ] as const;

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-4 font-serif text-3xl text-slate-900 md:text-5xl">Contact Improvisation in {place.name}</h1>
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map(([label, count, anchor]) => (
            <a
              key={label}
              href={`#${anchor}`}
              className="rounded-xl border border-(--color-sand-strong) bg-white px-4 py-2.5 text-center transition hover:border-(--color-pine) hover:shadow-sm"
            >
              <p className="font-serif text-xl text-slate-900">{count}</p>
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
            </a>
          ))}
        </div>

        {week.length > 0 && (
          <section id="week" className="mb-10 scroll-mt-6">
            <PlaceWeek entries={week} placeName={place.name} timeZone={place.timeZone} serverToday={today} />
            <p className={ASK}>
              Times can change around holidays, so check the event page before you go. Something missing or changed?{" "}
              <Link href="/feedback" className={ASK_LINK}>
                Tell us →
              </Link>
            </p>
          </section>
        )}

        {regular.length > 0 && (
          <section id="regular" className="mb-10 scroll-mt-6">
            <h2 className={H2}>Regular jams and classes</h2>
            <ul className={LIST}>
              {regular.map((s) => (
                <RegularRow key={s.id} session={s} />
              ))}
            </ul>
            <p className={ASK}>
              Is a regular jam missing?{" "}
              <Link href="/events/new" className={ASK_LINK}>
                Add it →
              </Link>
            </p>
          </section>
        )}

        <section className="mb-10 flow-root">
          {mapMarkers.length > 0 && (
            <div className="mb-6 h-80 w-full overflow-hidden rounded-2xl border border-(--color-sand-strong) lg:float-right lg:mb-4 lg:ml-8 lg:h-[420px] lg:w-[420px]">
              <CountryCombinedMap markers={mapMarkers} />
            </div>
          )}
          <h2 className="mb-2 font-serif text-xl text-slate-900">Overview</h2>
          <p className="text-lg leading-8 whitespace-pre-line text-slate-700">{place.summaryText}</p>
          <p className="mt-4 text-xs leading-5 text-slate-500">
            This overview covers what we have been able to verify. It is not a complete record of Contact Improvisation
            activity in {place.name}.
          </p>
        </section>

        {events.length > 0 && (
          <section id="events" className="mb-10 scroll-mt-6">
            <h2 className={H2}>Upcoming workshops, trainings and longer events</h2>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((e) => (
                <EventCard key={e.id} event={e} />
              ))}
            </div>
            <p className={ASK}>
              Missing your event in {place.name}?{" "}
              <Link href="/events/new" className={ASK_LINK}>
                Add it →
              </Link>
            </p>
          </section>
        )}

        {communities.length > 0 && (
          <section id="communities" className="mb-10 scroll-mt-6">
            <h2 className={H2}>Groups and communities</h2>
            <div className={LIST}>
              <ExpandableList
                itemLabel="communities"
                initialCount={7}
                items={communities.map((c) => (
                  <CompactCommunityRow key={c.id} community={c} />
                ))}
              />
            </div>
            <p className={ASK}>
              Know a group we&apos;re missing?{" "}
              <Link href={COMMUNITY_SUBMIT_URL} className={ASK_LINK}>
                Suggest it →
              </Link>
            </p>
          </section>
        )}

        {venues.length > 0 && (
          <section id="venues" className="mb-10 scroll-mt-6">
            <h2 className={H2}>Venues</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {venues.map((v) => (
                <VenueCard key={v.id} venue={v} />
              ))}
            </div>
          </section>
        )}

        {teachers.length > 0 && (
          <section id="teachers" className="mb-8 scroll-mt-6">
            <h2 className={H2}>Teachers based in {place.name}</h2>
            <div className={LIST}>
              <ExpandableList
                itemLabel="teachers"
                initialCount={7}
                items={teachers.map((t) => (
                  <CompactTeacherRow key={t.id} teacher={t} />
                ))}
              />
            </div>
            <p className={ASK}>
              Do you teach here?{" "}
              <Link href="/auth" className={ASK_LINK}>
                Create your profile →
              </Link>
            </p>
          </section>
        )}
      </div>
    </main>
  );
}

function RegularRow({ session: s }: { session: RegularSession }) {
  const day = WEEKDAYS[s.weekday];
  return (
    <li>
      <Link
        href={s.href}
        className="grid gap-x-5 gap-y-1 px-4 py-3 transition hover:bg-(--color-sand) sm:grid-cols-[10rem_1fr_auto] sm:items-center"
      >
        <span>
          <span className="block font-medium text-slate-900">{s.weekly ? `Every ${day}` : `${day}s`}</span>
          <span className="block text-sm text-slate-500">{s.time}</span>
        </span>
        <span className="min-w-0">
          <span className="block font-serif text-lg leading-snug text-slate-900">{s.title}</span>
          {s.venue && <span className="block text-sm text-slate-500">{s.venue}</span>}
        </span>
        <span className="text-sm text-(--color-pine) sm:text-right">
          {s.nextDates.length > 1 ? "Next: " : "Listed until "}
          {s.nextDates.map(formatDay).join(", ")}
        </span>
      </Link>
    </li>
  );
}
