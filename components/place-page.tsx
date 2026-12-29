import Link from "next/link";
import type { ReactNode } from "react";

import { CompactCommunityRow, CompactTeacherRow } from "@/components/compact-entity-row";
import { VenueCard } from "@/components/entity-cards";
import { EventCard } from "@/components/event-card";
import { PlaceWeek } from "@/components/place-week";
import { isPrivateGroupInvite } from "@/lib/communities";
import { getCountryPageLink } from "@/lib/country-pages";
import type { PlaceGroup, PlacePageData, RegularSession } from "@/lib/place-pages";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const formatDay = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`));

const LIST = "divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-white";
const CARDS = "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3";
const H2 = "mb-3 font-serif text-2xl text-slate-900";
const SMALL_LINK = "font-medium text-(--color-pine) hover:underline";
const EVENTS_SHOWN = 6;
const PLATFORM: Record<string, string> = { telegram: "Telegram", whatsapp: "WhatsApp", signal: "Signal", line: "LINE" };

// I-133: a landing page that points people the right way: the group to join, the main jams, what is
// coming up. Everything else stays folded (docs/issues/i-133-city-pages.md in the hub repo).
export async function PlacePage({ data }: { data: PlacePageData }) {
  const { place, today, week, regular, main, events, groups, communities, venues, teachers } = data;
  const country = await getCountryPageLink(place.countryIso);
  const elsewhere = place.mainElsewhere ?? [];
  // A year training that began months ago is not what is on now, so it goes last.
  const isOld = (start: string) => Date.parse(today) - Date.parse(start) > 30 * 86_400_000;
  const ordered = [...events.filter((e) => !isOld(e.startDate)), ...events.filter((e) => isOld(e.startDate))];
  const firstEvents = ordered.length > EVENTS_SHOWN + 3 ? ordered.slice(0, EVENTS_SHOWN) : ordered;
  const moreEvents = ordered.slice(firstEvents.length);

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8">
          <h1 className="mb-3 font-serif text-3xl text-slate-900 md:text-5xl">Contact Improvisation in {place.name}</h1>
          <p className="text-lg leading-8 text-slate-700">{place.intro}</p>
          {place.season && (
            <p className="mt-1 text-slate-700">
              <span className="font-medium">Season:</span> {place.season}
            </p>
          )}
        </header>

        <section id="groups" className="mb-10 scroll-mt-6">
          <h2 className={H2}>Start here: join the group</h2>
          <div className={`grid gap-4 ${groups.length > 1 ? "sm:grid-cols-2" : ""}`}>
            {groups.map((g, i) => (
              <GroupCard key={g.id} group={g} first={i === 0} wide={i === 0 && groups.length === 3} />
            ))}
          </div>
        </section>

        <section id="jams" className="mb-10 scroll-mt-6">
          <h2 className={H2}>{main.length + elsewhere.length > 0 ? "The main jams" : "Weekly jams and classes"}</h2>
          {main.length + elsewhere.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {main.map((s) => (
                <JamCard
                  key={s.id}
                  title={s.title}
                  when={`${WEEKDAYS[s.weekday]}, ${s.time.replace("–", " to ")}`}
                  where={s.venue}
                  note={`Next: ${formatDay(s.nextDates[0])}`}
                  href={s.href}
                />
              ))}
              {elsewhere.map((s) => (
                <JamCard key={s.url} {...s} note="Details on the local website ↗" href={s.url} external />
              ))}
            </div>
          ) : (
            <p className="leading-7 text-slate-700">
              We do not list the weekly sessions here yet, so ask in the group. Do you know one?{" "}
              <Link href="/feedback" className={SMALL_LINK}>
                Tell us →
              </Link>
            </p>
          )}
          {regular.length > main.length && (
            <div className="mt-4 space-y-3">
              <Fold label={`All ${regular.length} regular jams and classes, by weekday`}>
                <ul className={LIST}>
                  {regular.map((s) => (
                    <RegularRow key={s.id} session={s} />
                  ))}
                </ul>
              </Fold>
              <Fold label="What is on, day by day">
                <PlaceWeek entries={week} placeName={place.name} timeZone={place.timeZone} serverToday={today} />
              </Fold>
            </div>
          )}
        </section>

        {events.length > 0 && (
          <section id="events" className="mb-10 scroll-mt-6">
            <h2 className={H2}>Workshops and longer events</h2>
            <div className={CARDS}>
              {firstEvents.map((e) => (
                <EventCard key={e.id} event={e} />
              ))}
            </div>
            {moreEvents.length > 0 && (
              <div className="mt-6">
                <Fold label={`Show ${moreEvents.length} more`}>
                  <div className={CARDS}>
                    {moreEvents.map((e) => (
                      <EventCard key={e.id} event={e} />
                    ))}
                  </div>
                </Fold>
              </div>
            )}
          </section>
        )}

        {venues.length + teachers.length + communities.length > 0 && (
          <section id="more" className="mb-8 scroll-mt-6">
            <h2 className={H2}>More in {place.name}</h2>
            <div className="space-y-3">
              {venues.length > 0 && (
                <Fold label={`Venues (${venues.length})`}>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {venues.map((v) => (
                      <VenueCard key={v.id} venue={v} />
                    ))}
                  </div>
                </Fold>
              )}
              {teachers.length > 0 && (
                <Fold label={`Teachers (${teachers.length})`}>
                  <div className={LIST}>
                    {teachers.map((t) => (
                      <CompactTeacherRow key={t.id} teacher={t} />
                    ))}
                  </div>
                </Fold>
              )}
              {communities.length > 0 && (
                <Fold label={`Other groups (${communities.length})`}>
                  <div className={LIST}>
                    {communities.map((c) => (
                      <CompactCommunityRow key={c.id} community={c} />
                    ))}
                  </div>
                </Fold>
              )}
            </div>
          </section>
        )}

        <p className="text-sm text-slate-600">
          Something missing or changed?{" "}
          <Link href="/feedback" className={SMALL_LINK}>
            Tell us →
          </Link>{" "}
          <Link href="/events/new" className={`ml-3 ${SMALL_LINK}`}>
            Add an event →
          </Link>
          {country && (
            <Link href={`/${country.slug}`} className={`ml-3 ${SMALL_LINK}`}>
              Contact Improvisation in {country.label} →
            </Link>
          )}
        </p>
      </div>
    </main>
  );
}

// <details>, so the links inside stay in the HTML for search engines (same as country pages).
function Fold({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="cursor-pointer rounded-xl border border-(--color-sand-strong) bg-white px-4 py-2.5 text-sm font-medium text-(--color-pine) hover:border-(--color-pine) group-open:mb-3">
        {label}
      </summary>
      {children}
    </details>
  );
}

function GroupCard({ group: g, first, wide }: { group: PlaceGroup; first: boolean; wide: boolean }) {
  const publicLink = (url: string | null) => (url && !isPrivateGroupInvite(url) ? url : null);
  const links = [
    ["Telegram group", publicLink(g.telegramGroupUrl)],
    ["Website", g.websiteUrl],
    ["Facebook group", publicLink(g.facebookGroupUrl)],
  ].filter((l): l is [string, string] => Boolean(l[1]));
  const button = first
    ? "rounded-full bg-(--color-pine) px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
    : "rounded-full border border-(--color-pine) px-4 py-2 text-sm font-medium text-(--color-pine) transition hover:bg-(--color-sand)";
  return (
    <div
      className={`flex flex-col rounded-2xl border bg-white p-5 ${first ? "border-(--color-pine)" : "border-(--color-sand-strong)"} ${wide ? "sm:col-span-2" : ""}`}
    >
      <Link href={`/communities/${g.slug}`} className="font-serif text-xl text-slate-900 hover:text-(--color-pine)">
        {g.name}
      </Link>
      {g.description && <p className="mt-1 mb-4 line-clamp-3 text-sm leading-6 text-slate-600">{g.description}</p>}
      <div className="mt-auto flex flex-wrap gap-2">
        {/* Private invite links sit behind the check on the community page. */}
        {g.invites.map((p) => (
          <Link key={p} href={`/communities/${g.slug}#invite`} className={button}>
            Join on {PLATFORM[p] ?? p}
          </Link>
        ))}
        {links.map(([label, url]) => (
          <a key={label} href={url} target="_blank" rel="noopener noreferrer" className={button}>
            {label} ↗
          </a>
        ))}
        {g.invites.length + links.length === 0 && (
          <p className="text-sm text-slate-600">
            We do not have a working invite link right now. Can you help?{" "}
            <Link href="/feedback" className={SMALL_LINK}>
              Tell us →
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

function JamCard(p: { title: string; when: string; where: string | null; note: string; href: string; external?: boolean }) {
  return (
    <a
      href={p.href}
      {...(p.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="rounded-2xl border border-(--color-sand-strong) bg-white p-5 transition hover:border-(--color-pine) hover:shadow-sm"
    >
      <span className="block font-medium text-(--color-pine)">{p.when}</span>
      <span className="mt-1 block font-serif text-xl text-slate-900">{p.title}</span>
      {p.where && <span className="block text-slate-600">{p.where}</span>}
      <span className="mt-2 block text-sm text-slate-500">{p.note}</span>
    </a>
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
