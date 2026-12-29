import Link from "next/link";

import { ConfirmSubmit } from "@/components/admin/confirm-submit";
import { requireAdminUser } from "@/lib/admin-auth";
import { buildEventSlug } from "@/lib/events";
import { DEFAULT_PRACTICE } from "@/lib/practices";
import { expectedOrder, paceLabel, type QueuedEvent } from "@/lib/publish-queue";
import { createAdminClient } from "@/lib/supabase/admin";

import { moveToFront, putBack, removeFromQueue, restoreAutomaticOrder } from "./actions";

type Row = {
  position: number | null;
  queued_at: string;
  published_at: string | null;
  skipped_at: string | null;
  skip_reason: string | null;
  events: {
    id: string;
    short_id: string;
    title: string;
    type: string;
    start_date: string;
    city: string | null;
    country: string | null;
    discipline: string[] | null;
  };
};

function toQueued({ events: e, position, queued_at }: Row): QueuedEvent {
  return {
    id: e.id,
    title: e.title,
    type: e.type,
    startDate: e.start_date,
    city: e.city,
    country: e.country,
    isCi: (e.discipline ?? []).includes(DEFAULT_PRACTICE),
    position,
    queuedAt: queued_at,
  };
}

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Berlin",
  });

const cardClass = "rounded-[1.75rem] border border-white/80 bg-white/90 p-5 shadow-[0_18px_55px_rgba(106,75,25,0.08)]";

export default async function AdminPublishQueuePage() {
  await requireAdminUser();

  const { data, error } = await createAdminClient()
    .from("event_publish_queue")
    .select(
      "position, queued_at, published_at, skipped_at, skip_reason, events!inner(id, short_id, title, type, start_date, city, country, discipline)",
    )
    .order("queued_at", { ascending: false })
    .returns<Row[]>();
  if (error) throw new Error(error.message);

  const released = (data ?? [])
    .filter((r) => r.published_at)
    .sort((a, b) => b.published_at!.localeCompare(a.published_at!));
  const skipped = (data ?? []).filter((r) => !r.published_at && r.skipped_at);
  const lastRelease = released[0] ? toQueued(released[0]) : null;
  const today = new Date().toISOString().slice(0, 10);
  const waiting = expectedOrder((data ?? []).filter((r) => !r.published_at && !r.skipped_at).map(toQueued), lastRelease, today);
  const daysToNext = waiting.length
    ? Math.round((Date.parse(waiting.map((e) => e.startDate).sort()[0]) - Date.parse(today)) / 86_400_000)
    : null;

  return (
    <div className="space-y-6">
      <section className={cardClass}>
        <h2 className="font-serif text-3xl text-slate-950">Publish queue</h2>
        <p className="mt-1 text-sm text-slate-600">
          Approved events that go live and are announced one by one.{" "}
          {waiting.length
            ? `${waiting.length} waiting, ${paceLabel(waiting.length, daysToNext)}.`
            : "Nothing is waiting."}{" "}
          Without your hand on it, events that start soon go first and the same city never comes twice in a row if it
          can be avoided.
        </p>

        {skipped.length ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <h3 className="text-sm font-semibold text-amber-900">Skipped, needs a look</h3>
            <ul className="mt-2 divide-y divide-amber-200">
              {skipped.map((r) => (
                <li key={r.events.id} className="py-3 text-sm">
                  <p className="font-medium text-slate-950">{r.events.title}</p>
                  <p className="mt-0.5 text-amber-900">Reason: {r.skip_reason ?? "unknown"}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <EditLink id={r.events.id} />
                    <ActionButton action={putBack} id={r.events.id}>
                      Put back
                    </ActionButton>
                    <ActionButton action={removeFromQueue} id={r.events.id} confirm={`Take "${r.events.title}" out of the queue?`}>
                      Remove
                    </ActionButton>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <ol className="mt-5 space-y-3">
          {waiting.map((e, index) => (
            <li key={e.id} className="flex gap-3 rounded-2xl bg-(--color-mist) p-4 text-sm">
              <span className="w-6 shrink-0 pt-0.5 text-right font-semibold text-slate-400">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-950">{e.title}</p>
                <p className="mt-0.5 text-slate-600">
                  {[e.startDate, e.type, [e.city, e.country].filter(Boolean).join(", ") || "online"].join(" · ")}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <EditLink id={e.id} />
                  <Link href={`/admin/events/pending/${e.id}/preview`} className={smallButton}>
                    Preview
                  </Link>
                  {index > 0 ? (
                    <ActionButton action={moveToFront} id={e.id}>
                      Move to front
                    </ActionButton>
                  ) : null}
                  {e.position !== null ? (
                    <ActionButton action={restoreAutomaticOrder} id={e.id}>
                      Automatic order
                    </ActionButton>
                  ) : null}
                  <ActionButton
                    action={removeFromQueue}
                    id={e.id}
                    confirm={`Take "${e.title}" out of the queue? It stays unpublished and shows up under New events.`}
                  >
                    Remove
                  </ActionButton>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {released.length ? (
        <section className={cardClass}>
          <h3 className="font-serif text-2xl text-slate-950">Released lately</h3>
          <ul className="mt-3 divide-y divide-(--color-sand-strong) text-sm">
            {released.slice(0, 10).map((r) => (
              <li key={r.events.id} className="py-3">
                <Link
                  href={`/events/${buildEventSlug(r.events.short_id, r.events.title)}`}
                  target="_blank"
                  className="font-medium text-slate-950 hover:underline"
                >
                  {r.events.title}
                </Link>
                <p className="mt-0.5 text-slate-600">{time(r.published_at!)}, Berlin time</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

const smallButton = "rounded-full border border-(--color-sand-strong) bg-white px-3 py-2 text-xs font-semibold";

function EditLink({ id }: { id: string }) {
  return (
    <Link href={`/admin/events/${id}/edit`} className={smallButton}>
      Edit
    </Link>
  );
}

function ActionButton({
  action,
  id,
  confirm,
  children,
}: {
  action: (formData: FormData) => Promise<void>;
  id: string;
  confirm?: string;
  children: React.ReactNode;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="eventId" value={id} />
      <ConfirmSubmit confirm={confirm} className={smallButton}>
        {children}
      </ConfirmSubmit>
    </form>
  );
}
