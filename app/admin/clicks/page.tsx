import Link from "next/link";

import { requireAdminUser } from "@/lib/admin-auth";
import { summarizeClicks, type ClickRow } from "@/lib/link-clicks";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

type EventRow = { id: string; short_id: string; title: string; start_date: string; city: string | null };

// I-173: how many people went on from an event page to the organizer. For us only; organizers do not
// see these numbers (Jan, 2026-12-30: whether and how to show them is a later decision).
export default async function AdminClicksPage() {
  await requireAdminUser();
  const db = createAdminClient();
  const { data: rows, error } = await fetchAllRows<ClickRow>((from, to) =>
    db.from("event_link_clicks").select("event_id, link_type, source, created_at").order("id").range(from, to),
  );
  // eslint-disable-next-line react-hooks/purity -- rendered per request, on the server
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const all = summarizeClicks(rows, since30);
  const shown = all.slice(0, 200);

  const events = new Map<string, EventRow>();
  // In slices: a few hundred ids in one request make the address too long.
  for (let i = 0; i < shown.length; i += 100) {
    const { data } = await db
      .from("events")
      .select("id, short_id, title, start_date, city")
      .in("id", shown.slice(i, i + 100).map((c) => c.eventId));
    for (const e of (data ?? []) as EventRow[]) events.set(e.id, e);
  }

  const sum = (key: "total" | "registration" | "last30") => all.reduce((n, c) => n + c[key], 0);

  return (
    <section>
      <h1 className="font-serif text-3xl text-slate-950">Link clicks</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">
        How often people went on from an event page, or from a post with a /go link, to the organizer. Ad blockers hide
        some clicks and one person can click twice, so compare events rather than count people. Only admins see this page.
      </p>
      {error ? <p className="mt-4 text-sm text-rose-600">Could not load the clicks: {error.message}</p> : null}
      <dl className="mt-6 flex flex-wrap gap-6 text-sm">
        {[
          ["Registration clicks", sum("registration")],
          ["All clicks", sum("total")],
          ["All clicks, last 30 days", sum("last30")],
          ["Events with clicks", all.length],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-serif text-2xl text-slate-950">{value}</dd>
          </div>
        ))}
      </dl>
      {shown.length ? (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-160 text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.18em] text-slate-500">
              <tr>
                <th className="py-2 pr-4">Event</th>
                <th className="py-2 pr-4">Registration</th>
                <th className="py-2 pr-4">All</th>
                <th className="py-2 pr-4">30 days</th>
                <th className="py-2">From</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => {
                const event = events.get(c.eventId);
                return (
                  <tr key={c.eventId} className="border-t border-(--color-sand-strong) align-top">
                    <td className="py-2 pr-4">
                      <Link href={`/admin/events/${c.eventId}/edit`} className="font-medium hover:underline">
                        {event?.title ?? c.eventId}
                      </Link>
                      {event ? (
                        <span className="block text-xs text-slate-500">
                          {[event.start_date, event.city, event.short_id].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-4 font-semibold">{c.registration}</td>
                    <td className="py-2 pr-4">{c.total}</td>
                    <td className="py-2 pr-4">{c.last30}</td>
                    <td className="py-2 text-slate-600">
                      {Object.entries(c.bySource)
                        .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                        .map(([source, n]) => `${source} ${n}`)
                        .join(", ")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-6 text-sm text-slate-600">No clicks yet.</p>
      )}
    </section>
  );
}
