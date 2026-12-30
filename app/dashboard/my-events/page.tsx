import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { EventCard } from "@/components/event-card";
import { COUNTRIES } from "@/lib/countries";
import { collapseRecurringSeries, getCountryLabel, isOnlineEvent } from "@/lib/event-display";
import { getUpcomingEvents, mapEventRow, type SupabaseEventRow } from "@/lib/events";
import { cityKey, isMine, mineRules, NO_PREFERENCES } from "@/lib/my-events";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";

import { unfollow } from "./actions";
import { PreferencesForm } from "./preferences-form";

export const metadata: Metadata = { title: "My events", robots: { index: false, follow: false } };

const cardClass = "rounded-[1.75rem] border border-card-edge bg-card/90 p-6 shadow-[0_18px_55px_rgba(106,75,25,0.08)]";
const EVENT_COLUMNS =
  "id, short_id, title, description, type, start_date, end_date, start_time, end_time, city, country, format, self_paced, image_url, lat, lng, discipline, features, language, level, cancelled, availability, segments, series_id, event_series(series_type)";

type FollowRow = {
  id: number;
  profile_id: string | null;
  community_id: string | null;
  profiles: { name: string; slug: string } | null;
  communities: { name: string; slug: string | null } | null;
};

function berlinToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
}

// I-195, first version: saved events, the places and people someone picked, and what is coming up there.
export default async function MyEventsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?next=/dashboard/my-events");

  const today = berlinToday();
  const [savedRows, followRows, prefsRow, { events: upcoming }] = await Promise.all([
    fetchAllRows<{ event_id: string; events: SupabaseEventRow | null }>((from, to) =>
      supabase
        .from("saved_events")
        .select(`event_id, events(${EVENT_COLUMNS})`)
        .order("event_id")
        .range(from, to)
        .overrideTypes<{ event_id: string; events: SupabaseEventRow | null }[], { merge: false }>(),
    ),
    fetchAllRows<FollowRow>((from, to) =>
      supabase
        .from("follows")
        .select("id, profile_id, community_id, profiles(name, slug), communities(name, slug)")
        .order("id")
        .range(from, to)
        .overrideTypes<FollowRow[], { merge: false }>(),
    ),
    supabase.from("dancer_preferences").select("countries, cities, start_with_mine").maybeSingle(),
    getUpcomingEvents(today),
  ]);
  const loadError = savedRows.error ?? followRows.error ?? prefsRow.error;
  if (loadError) console.error("my events: loading failed:", loadError.message);

  // An event taken offline comes back empty; it reappears if it is published again.
  const saved = savedRows.data
    .flatMap((r) => (r.events ? [mapEventRow(r.events)] : []))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const savedUpcoming = saved.filter((e) => e.endDate >= today);
  const savedPast = saved.filter((e) => e.endDate < today).reverse();

  const prefs = prefsRow.data
    ? { countries: prefsRow.data.countries ?? [], cities: prefsRow.data.cities ?? [], startWithMine: prefsRow.data.start_with_mine }
    : NO_PREFERENCES;

  const follows = followRows.data.filter((f) => f.profiles || f.communities);
  const profileIds = follows.flatMap((f) => (f.profile_id ? [f.profile_id] : []));
  const communityIds = follows.flatMap((f) => (f.community_id ? [f.community_id] : []));
  const credits = async (table: "event_teachers" | "event_organizers", column: string, ids: string[]) => {
    const found: string[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const { data } = await fetchAllRows<{ event_id: string }>((from, to) =>
        supabase.from(table).select("event_id").in(column, ids.slice(i, i + 50)).order("id").range(from, to),
      );
      found.push(...data.map((r) => r.event_id));
    }
    return found;
  };
  const followedEventIds = (
    await Promise.all([
      credits("event_teachers", "teacher_id", profileIds),
      credits("event_organizers", "organizer_id", profileIds),
      credits("event_organizers", "community_id", communityIds),
    ])
  ).flat();

  const hasChoices = prefs.countries.length + prefs.cities.length + follows.length > 0;
  const rules = mineRules(prefs, followedEventIds);
  const mine = collapseRecurringSeries(upcoming.filter((e) => isMine(e, rules)));

  const cityOptions = new Map<string, string>();
  for (const e of upcoming) {
    if (e.city && e.country && !isOnlineEvent(e)) cityOptions.set(cityKey(e.country, e.city), `${e.city}, ${getCountryLabel(e.country)}`);
  }

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-6 text-slate-900 sm:px-8 lg:px-10">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl text-slate-950">My events</h1>
            <p className="mt-1 text-sm text-slate-600">Only you can see what you save and whom you follow.</p>
          </div>
          <Link href="/dashboard" className="text-sm font-medium text-(--color-pine) hover:underline">
            Dashboard →
          </Link>
        </header>

        {loadError ? (
          <p className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800">
            Something went wrong while loading your list. Please reload the page.
          </p>
        ) : null}

        <section className={cardClass}>
          <h2 className="font-serif text-2xl text-slate-950">Saved</h2>
          {savedUpcoming.length ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {savedUpcoming.map((e) => (
                <EventCard key={e.id} event={e} compact />
              ))}
            </div>
          ) : (
            <p className="mt-3 text-base leading-7 text-slate-600">
              Nothing saved yet. Tap the heart on any{" "}
              <Link href="/?view=all" className="font-semibold text-(--color-pine) underline">
                event
              </Link>{" "}
              to keep it here.
            </p>
          )}
          {savedPast.length ? (
            <details className="mt-5">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">Past events ({savedPast.length})</summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {savedPast.map((e) => (
                  <EventCard key={e.id} event={e} compact />
                ))}
              </div>
            </details>
          ) : null}
        </section>

        <section className={cardClass}>
          <h2 className="font-serif text-2xl text-slate-950">My places</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Where do you dance, or want to go? The events page can start with these places.
          </p>
          <PreferencesForm
            initial={prefs}
            countries={COUNTRIES.map((c) => ({ value: c.code, label: c.name }))}
            cities={[...cityOptions].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))}
          />
        </section>

        <section className={cardClass}>
          <h2 className="font-serif text-2xl text-slate-950">Following</h2>
          {follows.length ? (
            <ul className="mt-4 divide-y divide-(--color-sand-strong)">
              {follows.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-4 py-3">
                  <Link
                    href={f.profiles ? `/teachers/${f.profiles.slug}` : `/communities/${f.communities!.slug}`}
                    className="font-medium text-slate-900 hover:underline"
                  >
                    {(f.profiles ?? f.communities)!.name}
                  </Link>
                  <form action={unfollow.bind(null, f.id)}>
                    <button type="submit" className="rounded-full border border-(--color-sand-strong) px-4 py-1.5 text-sm text-slate-700 hover:border-(--color-pine)">
                      Unfollow
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-base leading-7 text-slate-600">
              Follow{" "}
              <Link href="/teachers" className="font-semibold text-(--color-pine) underline">
                teachers
              </Link>{" "}
              and{" "}
              <Link href="/communities" className="font-semibold text-(--color-pine) underline">
                communities
              </Link>{" "}
              on their pages, and their events appear below.
            </p>
          )}
        </section>

        {hasChoices ? (
          <section className={cardClass}>
            <h2 className="font-serif text-2xl text-slate-950">Coming up for you</h2>
            {mine.length ? (
              <>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {mine.slice(0, 12).map((e) => (
                    <EventCard key={e.id} event={e} compact />
                  ))}
                </div>
                <Link href="/?view=mine&discipline=all" className="mt-5 inline-block text-sm font-semibold text-(--color-pine) underline">
                  See {mine.length > 12 ? `all ${mine.length}` : "them"} on the map
                </Link>
              </>
            ) : (
              <p className="mt-3 text-base leading-7 text-slate-600">Nothing is listed there right now.</p>
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
}
