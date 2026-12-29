import Link from "next/link";

import { CompactCommunityRow, CompactTeacherRow } from "@/components/compact-entity-row";
import { CountryCombinedMap } from "@/components/country-combined-map";
import { VenueCard } from "@/components/entity-cards";
import { EventCard } from "@/components/event-card";
import { ExpandableList } from "@/components/expandable-list";
import { PlaceWeek } from "@/components/place-week";
import { COMMUNITY_SUBMIT_URL, isPrivateGroupInvite, type Community } from "@/lib/communities";
import { getCountryPageLink } from "@/lib/country-pages";
import type { PlacePageData, RegularSession } from "@/lib/place-pages";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });
const formatDay = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`));

const LIST = "divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-white";
const CARDS = "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3";
const H2 = "mb-3 font-serif text-xl text-slate-900";
const ASK = "mt-3 text-sm text-slate-500";
const ASK_LINK = "font-medium text-(--color-pine) hover:underline";

const EVENTS_SHOWN = 6;

// I-133: place page, "what can I dance while I am there?". Same block order for every place; a block
// without content is left out (docs/issues/i-133-city-pages.md in the hub repo, "Page format").
export async function PlacePage({ data }: { data: PlacePageData }) {
  const { place, today, week, regular, events, mainCommunities, communities, venues, teachers, mapMarkers } = data;
  const country = await getCountryPageLink(place.countryIso);
  const hasNow = week.length > 0 || regular.length > 0;
  // What already began (a year training, for example) goes after what is still to come.
  const ordered = [...events.filter((e) => e.startDate >= today), ...events.filter((e) => e.startDate < today)];
  const firstEvents = ordered.length > EVENTS_SHOWN + 3 ? ordered.slice(0, EVENTS_SHOWN) : ordered;
  const moreEvents = ordered.slice(firstEvents.length);
  const jumps = [
    ["This week", "week", hasNow],
    ["Coming up", "events", events.length > 0],
    ["How to join", "join", mainCommunities.length > 0],
    ["Guide", "guide", place.guide.length > 0],
    ["Venues", "venues", venues.length > 0],
    ["Teachers", "teachers", teachers.length > 0],
    ["Groups", "communities", communities.length > 0],
  ] as const;
  // In a quiet week (holidays) the list of regular sessions says more than seven empty days.
  const weekEnd = new Date(Date.parse(`${today}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  const quietWeek = week.filter((e) => e.startDate <= weekEnd).length < 7;

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8">
          <h1 className="mb-3 font-serif text-3xl text-slate-900 md:text-5xl">Contact Improvisation in {place.name}</h1>
          <p className="text-lg leading-8 text-slate-700">{place.intro}</p>
          <p className="mt-1 text-sm text-slate-500">
            Regular jams and classes last checked on {fullDate.format(new Date(`${place.lastChecked}T00:00:00Z`))}
          </p>
          <nav aria-label="On this page" className="mt-4 flex flex-wrap gap-2">
            {jumps.map(
              ([label, id, show]) =>
                show && (
                  <a
                    key={id}
                    href={`#${id}`}
                    className="rounded-full border border-(--color-sand-strong) bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-(--color-pine) hover:text-(--color-pine)"
                  >
                    {label}
                  </a>
                ),
            )}
          </nav>
        </header>

        {hasNow && (
          <section id="week" className="mb-10 scroll-mt-6">
            <PlaceWeek entries={week} placeName={place.name} timeZone={place.timeZone} serverToday={today} />
            {regular.length > 0 && (
              <details open={quietWeek} className="group mt-4">
                <summary className="cursor-pointer rounded-xl border border-(--color-sand-strong) bg-white px-4 py-2.5 text-sm font-medium text-(--color-pine) hover:border-(--color-pine) group-open:mb-3">
                  All {regular.length} regular jams and classes, by weekday
                </summary>
                <ul className={LIST}>
                  {regular.map((s) => (
                    <RegularRow key={s.id} session={s} />
                  ))}
                </ul>
              </details>
            )}
            <p className={ASK}>
              Something missing or changed?{" "}
              <Link href="/feedback" className={ASK_LINK}>
                Tell us →
              </Link>
            </p>
          </section>
        )}

        {events.length > 0 && (
          <section id="events" className="mb-10 scroll-mt-6">
            <h2 className={H2}>Coming up: workshops and longer events</h2>
            <div className={CARDS}>
              {firstEvents.map((e) => (
                <EventCard key={e.id} event={e} />
              ))}
            </div>
            {/* <details>, so the links stay in the HTML for search engines (same as country pages). */}
            {moreEvents.length > 0 && (
              <details className="group mt-6">
                <summary className="cursor-pointer rounded-xl border border-(--color-sand-strong) bg-white px-4 py-2.5 text-center text-sm font-medium text-(--color-pine) hover:border-(--color-pine) group-open:mb-6">
                  Show {moreEvents.length} more
                </summary>
                <div className={CARDS}>
                  {moreEvents.map((e) => (
                    <EventCard key={e.id} event={e} />
                  ))}
                </div>
              </details>
            )}
            <p className={ASK}>
              Missing your event in {place.name}?{" "}
              <Link href="/events/new" className={ASK_LINK}>
                Add it →
              </Link>
            </p>
          </section>
        )}

        {mainCommunities.length > 0 && (
          <section id="join" className="mb-10 scroll-mt-6">
            <h2 className={H2}>How to join</h2>
            <p className="mb-4 leading-7 text-slate-700">
              Check the group before you go. Changes and cancelled dates are posted there first.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {mainCommunities.map((c) => (
                <JoinCard key={c.id} community={c} />
              ))}
            </div>
          </section>
        )}

        {place.guide.length > 0 && (
          <section id="guide" className="mb-10 scroll-mt-6">
            <h2 className={H2}>Dancing in {place.name}: a short guide</h2>
            <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
              {place.guide.map((g) => (
                <div key={g.title}>
                  <h3 className="mb-1 font-medium text-slate-900">{g.title}</h3>
                  <p className="leading-7 text-slate-700">{g.text}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {mapMarkers.length > 0 && (
          <section id="map" className="mb-10 scroll-mt-6">
            <h2 className={H2}>Map</h2>
            <div className="h-80 w-full overflow-hidden rounded-2xl border border-(--color-sand-strong) lg:h-[420px]">
              <CountryCombinedMap markers={mapMarkers} />
            </div>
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

        {communities.length > 0 && (
          <section id="communities" className="mb-10 scroll-mt-6">
            <h2 className={H2}>{mainCommunities.length > 0 ? "More groups" : "Groups and communities"}</h2>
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

        {country && (
          <p className="text-sm text-slate-600">
            Traveling on?{" "}
            <Link href={`/${country.slug}`} className={ASK_LINK}>
              Contact Improvisation in {country.label} →
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}

function JoinCard({ community: c }: { community: Community }) {
  const join = [
    ["Open in Telegram", c.telegramGroupUrl],
    ["Open on Facebook", c.facebookGroupUrl],
  ].filter((l): l is [string, string] => Boolean(l[1]) && !isPrivateGroupInvite(l[1]));
  return (
    <div className="rounded-xl border border-(--color-sand-strong) bg-white p-4">
      <Link href={`/communities/${c.slug}`} className="font-serif text-lg text-slate-900 hover:text-(--color-pine)">
        {c.name}
      </Link>
      {c.description && <p className="mt-1 text-sm leading-6 text-slate-600">{c.description}</p>}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {join.map(([label, url]) => (
          <a key={label} href={url} target="_blank" rel="noopener noreferrer" className={ASK_LINK}>
            {label} ↗
          </a>
        ))}
      </p>
    </div>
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
