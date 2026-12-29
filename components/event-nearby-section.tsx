import Link from "next/link";

import { CompactCommunityRingRow } from "@/components/compact-entity-row";
import { UpcomingOnly } from "@/components/upcoming-only";
import type { EventNearby } from "@/lib/event-nearby";
import { getCountryLabelWithArticle } from "@/lib/event-display";
import type { EventDetail } from "@/lib/events";

export function EventNearbySection({
  event,
  nearby,
  countryLink,
}: {
  event: EventDetail;
  nearby: EventNearby;
  countryLink: { slug: string; label: string } | null;
}) {
  const { sameTeachers, events, communities } = nearby;

  const country = event.country ? getCountryLabelWithArticle(event.country) : null;
  const eventsHeading =
    nearby.scope === "city" ? `More in ${event.city}` : nearby.scope === "country" && country ? `More in ${country}` : "More nearby";
  const teachers = event.teachers.filter((t) => t.slug);
  const teacherHeading = teachers.length === 1 ? `Upcoming with ${teachers[0].name}` : "Upcoming with these teachers";
  return (
    <section id="nearby" className="scroll-mt-6 space-y-8 rounded-[2rem] border border-(--color-sand-strong) bg-white/70 p-6 sm:p-8">
      {sameTeachers.length > 0 && <UpcomingOnly heading={teacherHeading} events={sameTeachers} />}
      {events.length > 0 && (
        <UpcomingOnly heading={eventsHeading} events={events} />
      )}
      {communities.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-serif text-2xl text-slate-950">Contact Improvisation in {event.city}</h2>
          <div className="divide-y divide-(--color-sand-strong) rounded-2xl border border-(--color-sand-strong) bg-white">
            {communities.map((c) => (
              <CompactCommunityRingRow key={c.slug} community={c} />
            ))}
          </div>
        </div>
      )}
      {countryLink && (
        <p className="text-sm">
          <Link href={`/${countryLink.slug}`} className="font-medium text-(--color-pine) hover:underline">
            Contact Improvisation in {country ?? countryLink.label} &rarr;
          </Link>
        </p>
      )}
    </section>
  );
}
