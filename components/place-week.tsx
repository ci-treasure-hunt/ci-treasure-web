"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { EventStatusBadge } from "@/components/event-status-badge";
import { getTypeLabel } from "@/lib/event-display";
import { addDays, getWeek, type WeekEntry } from "@/lib/place-week";

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en", { ...options, timeZone: "UTC" });
  return (iso: string) => f.format(new Date(`${iso}T00:00:00Z`));
};
const weekday = format({ weekday: "long" });
const monthDay = format({ month: "short", day: "numeric" });

const noSubscription = () => () => {};
const NAV =
  "rounded-full border border-(--color-sand-strong) bg-white p-2 text-slate-700 transition hover:border-(--color-pine) hover:text-(--color-pine) disabled:pointer-events-none disabled:opacity-35";

// I-133: what is on in a city, seven days at a time. The page is cached for up to a day, so "today"
// comes from the visitor's clock (in the city's time zone); the server's date only fills the HTML.
export function PlaceWeek({
  entries,
  placeName,
  timeZone,
  serverToday,
}: {
  entries: WeekEntry[];
  placeName: string;
  timeZone: string;
  serverToday: string;
}) {
  const today = useSyncExternalStore(
    noSubscription,
    () => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date()),
    () => serverToday,
  );
  const [offset, setOffset] = useState(0);
  const week = getWeek(entries, addDays(today, offset * 7));
  const hasNext = entries.some((e) => e.endDate > week.end);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-xl text-slate-900">
          {offset === 0 ? `The next 7 days in ${placeName}` : `Coming up in ${placeName}`}
        </h2>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Previous 7 days" className={NAV} disabled={offset === 0} onClick={() => setOffset(offset - 1)}>
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <span className="min-w-32 text-center text-sm font-medium text-slate-700" aria-live="polite">
            {monthDay(week.start)} – {monthDay(week.end)}
          </span>
          <button type="button" aria-label="Next 7 days" className={NAV} disabled={!hasNext} onClick={() => setOffset(offset + 1)}>
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-white">
        {week.days.map(({ date, entries: dayEntries }) => (
          <Row
            key={date}
            label={date === today ? "Today" : weekday(date)}
            sub={monthDay(date)}
            muted={dayEntries.length === 0}
          >
            {dayEntries.length === 0 ? (
              <p className="px-4 pb-3 text-sm text-slate-500 sm:py-3">Nothing listed</p>
            ) : (
              dayEntries.map((e) => <Entry key={e.key} entry={e} when={e.time} />)
            )}
          </Row>
        ))}
        {week.spanning.length > 0 && (
          <Row label="Several days" sub="workshops and longer events">
            {week.spanning.map((e) => (
              <Entry key={e.key} entry={e} when={`${monthDay(e.startDate)} – ${monthDay(e.endDate)}`} />
            ))}
          </Row>
        )}
      </div>
    </div>
  );
}

function Row({ label, sub, muted, children }: { label: string; sub: string; muted?: boolean; children: React.ReactNode }) {
  return (
    <div className="sm:grid sm:grid-cols-[9rem_1fr]">
      <h3 className="flex items-baseline gap-2 px-4 pt-3 pb-1 sm:block sm:pb-3">
        <span className={`block font-medium ${muted ? "text-slate-500" : "text-slate-900"}`}>{label}</span>
        <span className="block text-sm font-normal text-slate-500">{sub}</span>
      </h3>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Entry({ entry: e, when }: { entry: WeekEntry; when: string }) {
  return (
    <Link href={e.href} className="grid gap-x-4 px-4 py-2.5 transition hover:bg-(--color-sand) sm:grid-cols-[8.5rem_1fr] sm:py-3">
      <span className="text-sm text-(--color-pine) sm:pt-1">{when || "See event page"}</span>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 font-serif text-lg leading-snug text-slate-900">
          {e.title}
          <EventStatusBadge event={{ ...e, cancelled: false }} size="sm" />
        </span>
        <span className="block text-sm text-slate-500">{[getTypeLabel(e.type), e.venue].filter(Boolean).join(" · ")}</span>
        {e.note && <span className="block text-sm text-slate-500">{e.note}</span>}
      </span>
    </Link>
  );
}
