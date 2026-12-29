import Link from "next/link";

import { requireAdminUser } from "@/lib/admin-auth";
import { getAdminCounts } from "@/lib/admin-counts";
import { matchesSearch, type LinkedEntity } from "@/lib/admin-links";
import { searchLinkTargets } from "@/lib/admin-links-store";
import { addDays } from "@/lib/date-list";
import { listSeries } from "@/lib/series";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

const cardClass = "rounded-[1.75rem] border border-white/80 bg-white/90 p-5 shadow-[0_18px_55px_rgba(106,75,25,0.08)]";

type EventHit = { id: string; short_id: string; title: string; city: string | null; country: string | null; start_date: string; status: string };

async function searchEvents(query: string): Promise<EventHit[]> {
  const db = createAdminClient();
  const { data, error } = await fetchAllRows<EventHit>((from, to) =>
    db.from("events").select("id, short_id, title, city, country, start_date, status").order("id").range(from, to),
  );
  if (error) throw new Error(error.message);
  // Upcoming first, soonest on top, then past ones, latest on top.
  const today = new Date().toISOString().slice(0, 10);
  const past = (e: EventHit) => (e.start_date < today ? 1 : 0);
  return data
    .filter((e) => matchesSearch(`${e.title} ${e.city ?? ""} ${e.short_id}`, query))
    .sort((a, b) =>
      past(a) - past(b) || (past(a) ? b.start_date.localeCompare(a.start_date) : a.start_date.localeCompare(b.start_date)),
    )
    .slice(0, 8);
}

async function queueState() {
  const db = createAdminClient();
  const [{ count: waiting, error }, { count: skipped, error: skippedError }] = await Promise.all([
    db.from("event_publish_queue").select("event_id", { count: "exact", head: true }).is("published_at", null).is("skipped_at", null),
    db.from("event_publish_queue").select("event_id", { count: "exact", head: true }).is("published_at", null).not("skipped_at", "is", null),
  ]);
  if (error || skippedError) throw new Error((error ?? skippedError)!.message);
  return { waiting: waiting ?? 0, skipped: skipped ?? 0 };
}

async function seriesEndingSoon(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const soon = addDays(today, 28);
  return (await listSeries()).filter((s) => s.seriesType === "recurring" && s.lastDate && s.lastDate >= today && s.lastDate <= soon).length;
}

export default async function AdminHomePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdminUser();
  const query = String((await searchParams).q ?? "").trim().slice(0, 100);
  const searching = query.length >= 2;

  const [{ queues }, queue, ending, hits] = await Promise.all([
    getAdminCounts(),
    queueState(),
    seriesEndingSoon(),
    searching
      ? Promise.all([
          searchEvents(query),
          searchLinkTargets("people", query, 8),
          searchLinkTargets("communities", query, 8),
          searchLinkTargets("venues", query, 8),
        ])
      : null,
  ]);

  const todo = [
    ...queues.map((q) => ({ ...q, urgent: true })),
    { href: "/admin/events/queue", label: "Skipped in the publish queue", count: queue.skipped, urgent: true },
    { href: "/admin/series", label: "Series ending within four weeks", count: ending, urgent: false },
  ].filter((t) => t.count !== 0);

  return (
    <div className="space-y-6">
      <section className={cardClass}>
        <form method="get" className="flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Find an event, person, community or venue"
            aria-label="Search everything"
            className="min-w-0 flex-1 rounded-full border border-(--color-sand-strong) bg-white px-4 py-3 text-sm"
          />
          <button type="submit" className="shrink-0 rounded-full bg-(--color-ink) px-5 py-3 text-sm font-semibold text-(--color-mist)">
            Search
          </button>
        </form>
        {hits ? (
          <div className="mt-5 space-y-5">
            <Hits
              title="Events"
              rows={hits[0].map((e) => ({
                href: `/admin/events/${e.id}/edit`,
                name: e.title,
                detail: [e.start_date, [e.city, e.country].filter(Boolean).join(", "), e.status].filter(Boolean).join(" · "),
              }))}
            />
            <Hits title="People" rows={hits[1].map(entityHit("/admin/profiles"))} />
            <Hits title="Communities" rows={hits[2].map(entityHit("/admin/communities"))} />
            <Hits title="Venues" rows={hits[3].map(entityHit("/admin/venues"))} />
            {hits.every((h) => !h.length) ? <p className="text-sm text-slate-500">Nothing found for “{query}”.</p> : null}
          </div>
        ) : null}
      </section>

      <section className={cardClass}>
        <h2 className="font-serif text-3xl text-slate-950">To do</h2>
        {todo.length ? (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {todo.map((t) => (
              <li key={t.label}>
                <Link
                  href={t.href}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-4 font-medium transition ${
                    t.urgent
                      ? "border-amber-300 bg-amber-50 text-amber-950 hover:border-amber-500"
                      : "border-(--color-sand-strong) bg-(--color-mist) text-slate-900 hover:border-(--color-pine)"
                  }`}
                >
                  {t.label}
                  <span className="text-2xl font-semibold" title={t.count === null ? "Could not be counted" : undefined}>
                    {t.count ?? "?"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-base text-slate-600">Nothing is waiting for you.</p>
        )}
        <p className="mt-4 text-sm text-slate-600">
          <Link href="/admin/events/queue" className="font-semibold text-(--color-pine) underline">
            Publish queue
          </Link>
          : {queue.waiting === 0 ? "empty" : `${queue.waiting} approved ${queue.waiting === 1 ? "event" : "events"} waiting`}.
        </p>
      </section>

      <section className={cardClass}>
        <h2 className="font-serif text-2xl text-slate-950">Add</h2>
        <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
          {[
            ["/admin/events/new", "Event"],
            ["/admin/profiles/new", "Profile"],
            ["/admin/communities/new", "Community"],
            ["/admin/venues/new", "Venue"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="rounded-full border border-(--color-sand-strong) px-5 py-2.5 hover:border-(--color-pine)">
              {label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

const entityHit = (path: string) => (e: LinkedEntity) => ({
  href: `${path}/${e.id}/edit`,
  name: e.name,
  detail: [e.detail, e.hidden ? "not public" : ""].filter(Boolean).join(" · "),
});

function Hits({ title, rows }: { title: string; rows: Array<{ href: string; name: string; detail: string }> }) {
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{title}</h3>
      <ul className="mt-2 space-y-2">
        {rows.map((r) => (
          <li key={r.href}>
            <Link href={r.href} className="block rounded-2xl bg-(--color-mist) px-4 py-3 text-sm hover:ring-1 hover:ring-(--color-pine)">
              <span className="font-medium text-slate-950">{r.name}</span>
              {r.detail ? <span className="mt-0.5 block text-slate-600">{r.detail}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
