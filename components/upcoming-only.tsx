"use client";

import { useSyncExternalStore } from "react";

import { EntityEventCard } from "@/components/entity-event-card";
import type { EventListItem } from "@/lib/event-display";

const subscribe = () => () => {};
const getToday = () => new Date().toISOString().slice(0, 10);

// The page around this list is cached for up to a week, so an event in it may have ended by the time
// someone reads it. The server renders the full list (crawlers get every link); the browser drops
// what is over.
export function UpcomingOnly({ heading, events }: { heading: string; events: EventListItem[] }) {
  const today = useSyncExternalStore(subscribe, getToday, () => null);
  const visible = today ? events.filter((e) => e.endDate >= today) : events;
  if (visible.length === 0) return null;
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl text-slate-950">{heading}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {visible.map((event) => (
          <EntityEventCard key={event.id} event={event} />
        ))}
      </div>
    </div>
  );
}
