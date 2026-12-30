import Link from "next/link";

import { requireAdminUser } from "@/lib/admin-auth";

import { getPendingEvents, type AgentDetails, type PendingEvent, type PendingSubmission } from "./actions";
import { EventReviewActions } from "./review-actions";

// A single pending event, or (I-171) all pending dates of one series, reviewed together.
type QueueItem =
  | { kind: "event"; event: PendingEvent }
  | { kind: "series"; id: string; title: string; dates: PendingEvent[] };

function groupQueue(events: PendingEvent[]): QueueItem[] {
  const items: QueueItem[] = [];
  const bySeries = new Map<string, Extract<QueueItem, { kind: "series" }>>();
  // events arrive sorted by start date, so each series card sits where its first date would.
  for (const event of events) {
    if (!event.series) {
      items.push({ kind: "event", event });
      continue;
    }
    const existing = bySeries.get(event.series.id);
    if (existing) {
      existing.dates.push(event);
      continue;
    }
    const item = { kind: "series" as const, id: event.series.id, title: event.series.title, dates: [event] };
    bySeries.set(event.series.id, item);
    items.push(item);
  }
  // A series with a single pending date reviews like any other event.
  return items.map((item) =>
    item.kind === "series" && item.dates.length === 1 ? { kind: "event", event: item.dates[0] } : item,
  );
}

const smallButton = "rounded-full border border-(--color-sand-strong) px-3 py-2 text-xs font-semibold";

function place(event: PendingEvent) {
  return [event.city, event.country].filter(Boolean).join(", ");
}

export default async function AdminPendingEventsPage() {
  await requireAdminUser();
  const { events, inPublishQueue } = await getPendingEvents();
  const queue = groupQueue(events);

  return (
    <section className="rounded-[1.75rem] border border-card-edge bg-card/90 p-6 shadow-[0_18px_55px_rgba(106,75,25,0.08)]">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl text-slate-950">New events</h2>
          <p className="mt-1 text-sm text-slate-600">
            Organizer-submitted events awaiting review. Approving publishes and announces them. Trusting an
            organizer auto-publishes their future submissions. A repeating event shows as one card for all
            its pending dates.
          </p>
          {inPublishQueue ? (
            <p className="mt-2 text-sm text-slate-600">
              {inPublishQueue} more {inPublishQueue === 1 ? "is" : "are"} approved and waiting in the{" "}
              <Link href="/admin/events/queue" className="font-semibold text-(--color-pine) underline">
                publish queue
              </Link>
              .
            </p>
          ) : null}
        </div>
        <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-800">
          {queue.length} to review
        </span>
      </div>

      {queue.length === 0 ? (
        <p className="mt-6 text-base text-slate-600">No pending events.</p>
      ) : (
        <ul className="mt-6 divide-y divide-(--color-sand-strong)">
          {queue.map((item) =>
            item.kind === "event" ? (
              <li key={item.event.id} className="flex flex-col gap-3 py-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="lg:pr-6">
                  <p className="font-semibold text-slate-950">{item.event.title}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {[item.event.startDate, place(item.event)].filter(Boolean).join(" · ")}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Organizer: {item.event.organizer ? item.event.organizer.name : "— unlinked —"}
                  </p>
                  <SubmissionInfo submission={item.event.submission} />
                  <p className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/admin/events/pending/${item.event.id}/preview`} className={smallButton}>
                      Preview
                    </Link>
                    <Link href={`/admin/events/${item.event.id}/edit`} className={smallButton}>
                      Edit
                    </Link>
                  </p>
                </div>
                <EventReviewActions eventId={item.event.id} organizer={item.event.organizer} canQueue={item.event.canQueue} />
              </li>
            ) : (
              <li key={item.id} className="flex flex-col gap-3 py-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="lg:pr-6">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-950">
                    {item.title}
                    <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-700">
                      Series · {item.dates.length} dates
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-slate-600">{place(item.dates[0])}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Organizer: {item.dates[0].organizer ? item.dates[0].organizer.name : "— unlinked —"}
                  </p>
                  <SubmissionInfo submission={item.dates.find((d) => d.submission)?.submission ?? null} />
                  <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                    {item.dates.map((d) => (
                      <Link
                        key={d.id}
                        href={`/admin/events/pending/${d.id}/preview`}
                        className="font-medium text-(--color-pine) underline"
                        title={d.title}
                      >
                        {d.startDate}
                      </Link>
                    ))}
                  </p>
                  <Link
                    href={`/admin/series/${item.id}`}
                    className="mt-2 inline-block text-sm font-semibold text-(--color-pine) underline"
                  >
                    Open series →
                  </Link>
                </div>
                <EventReviewActions
                  eventId={item.dates[0].id}
                  organizer={item.dates[0].organizer}
                  series={{ id: item.id, count: item.dates.length }}
                />
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

// I-192 stage 3: who sent it in and what they gave us to go on. Internal (event_submissions).
function SubmissionInfo({ submission }: { submission: PendingSubmission | null }) {
  if (!submission) return null;
  const who = submission.roles.length
    ? submission.roles.map((r) => (r === "organizer" ? "organizer" : "teacher")).join(" + ")
    : "shared by someone else";
  return (
    <div className="mt-2 space-y-1 text-sm text-slate-600">
      <p>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{who}</span>{" "}
        {submission.viaAssistant ? (
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">via AI assistant</span>
        ) : null}{" "}
        {submission.viaIntake ? (
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">read from a post</span>
        ) : submission.signedIn ? (
          "signed in"
        ) : (
          "signed out"
        )}
        {submission.email ? ` · ${submission.email}` : ""}
      </p>
      {submission.sourceUrl ? (
        <p className="truncate">
          Source:{" "}
          <a href={submission.sourceUrl} target="_blank" rel="noreferrer" className="text-(--color-pine) underline">
            {submission.sourceUrl}
          </a>
        </p>
      ) : null}
      {submission.agentDetails ? <AgentDetailsInfo details={submission.agentDetails} /> : null}
      {submission.pastedText ? (
        <details>
          <summary className="cursor-pointer text-(--color-pine)">{submission.viaAssistant ? "Assistant's notes" : submission.viaIntake ? "Notes and original post" : "Pasted text"}</summary>
          <p className="mt-1 whitespace-pre-wrap rounded-lg bg-(--color-mist) p-2 text-xs text-slate-700">{submission.pastedText}</p>
        </details>
      ) : null}
    </div>
  );
}

// I-141 B0: the parts an assistant could not link itself. /reviewagent creates these profiles and
// the venue through the normal rules; shown here so a review in the browser sees them too.
function AgentDetailsInfo({ details }: { details: AgentDetails }) {
  const people = details.unlistedPeople ?? [];
  return (
    <div className="space-y-1">
      {details.imageSource === "page_preview" ? <p>Image: taken from the page&apos;s preview image, check it.</p> : null}
      {details.imageSource === "none" ? <p>Image: none found{details.noImageReason ? ` (${details.noImageReason})` : ""}.</p> : null}
      {details.noRegistrationReason ? <p>No registration link: {details.noRegistrationReason}</p> : null}
      {details.unlistedVenue ? (
        <p>
          Venue not listed: {details.unlistedVenue.name}
          {details.unlistedVenue.address ? `, ${details.unlistedVenue.address}` : ""}
          {details.unlistedVenue.website ? ` (${details.unlistedVenue.website})` : ""}
        </p>
      ) : null}
      {people.length ? (
        <details>
          <summary className="cursor-pointer text-(--color-pine)">Not listed yet: {people.map((p) => `${p.name} (${p.role})`).join(", ")}</summary>
          <ul className="mt-1 space-y-2 rounded-lg bg-(--color-mist) p-2 text-xs text-slate-700">
            {people.map((p) => (
              <li key={p.name}>
                <strong>{p.name}</strong>, {p.role}
                {p.website ? ` · ${p.website}` : ""}
                {p.bio ? <p className="mt-1 whitespace-pre-wrap">{p.bio}</p> : <p className="mt-1 italic">No bio on the event page.</p>}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
