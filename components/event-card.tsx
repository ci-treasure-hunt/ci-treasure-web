import Link from "next/link";
import { CalendarDays, Clock3, Laptop, MapPin } from "lucide-react";

import { formatCardTimeRange, formatClassSeriesLabel, formatEventDateRange, formatMoreDates, getEventHref, getEventLocation, getTypeLabel, mapAccent, type EventListItem } from "@/lib/event-display";
import { EventStatusBadge } from "@/components/event-status-badge";
import { SaveHeart } from "@/components/save-button";
import { getMediumUrl, getSmallUrl, toCdnUrl } from "@/lib/image-url";

export function EventCard({ event, compact = false }: { event: EventListItem; compact?: boolean }) {
  const imageUrl = event.imageUrl?.trim() ?? "";
  const renderImage = imageUrl.length > 0;
  const timeRange = formatCardTimeRange(event);
  // I-171: later dates of a collapsed recurring series, see collapseRecurringSeries().
  const moreDates = formatMoreDates(event.moreDates ?? []);
  // I-171 DEC-8: "12-week class series · Thursdays", for a class series booked as a whole.
  const seriesLabel = event.classSeries ? formatClassSeriesLabel(event.classSeries) : "";

  if (compact) {
    return (
      <div className="relative">
      <Link
        href={getEventHref(event)}
        className="group block h-full overflow-hidden rounded-lg border border-slate-200 bg-card shadow-sm transition hover:shadow-md"
      >
        <article className="flex items-start gap-3 p-3">
          <div className={`h-12 w-12 shrink-0 rounded-md border border-(--color-sand-strong) overflow-hidden ${!renderImage ? mapAccent(event.type) : ""}`}>
            {renderImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={toCdnUrl(getSmallUrl(imageUrl))} alt={event.title} className="h-full w-full object-cover" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5 pr-9">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-(--color-pine)">
                {getTypeLabel(event.type)}
              </p>
              <EventStatusBadge event={event} size="sm" />
            </div>
            <h2 className="truncate font-serif text-sm font-semibold leading-snug text-slate-950">{event.title}</h2>
            <p className="text-xs text-slate-500">
              {formatEventDateRange(event)}
              {timeRange ? ` · ${timeRange}` : ""}
            </p>
            {seriesLabel ? <p className="text-xs text-(--color-pine)">{seriesLabel}</p> : null}
            {moreDates ? <p className="text-xs text-(--color-pine)">{moreDates}</p> : null}
            {/* slate-500, not slate-400: slate-400 measured 2.63:1 on white, below WCAG's 4.5:1 minimum */}
            <p className="text-xs text-slate-500">{getEventLocation(event)}{event.format === "hybrid" ? " · also online" : ""}</p>
          </div>
        </article>
      </Link>
      {/* Next to the link, not inside it: a button in a link is invalid and would open the event. */}
      <SaveHeart eventId={event.id} eventPath={getEventHref(event)} title={event.title} className="absolute top-2 right-2" />
      </div>
    );
  }

  return (
    <div className="relative">
    <Link
      href={getEventHref(event)}
      className="group block h-full overflow-hidden rounded-lg border border-slate-200 bg-card shadow-sm transition hover:shadow-md"
    >
      <article>
        {renderImage ? (
          <div className="relative h-44 border-b border-(--color-sand-strong)">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={toCdnUrl(getMediumUrl(imageUrl))} alt={event.title} className="h-full w-full object-cover" />
          </div>
        ) : (
          <div className={`h-44 border-b border-(--color-sand-strong) ${mapAccent(event.type)}`} />
        )}
        <div className="space-y-5 p-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-(--color-pine)">
                {getTypeLabel(event.type)}
              </p>
              <EventStatusBadge event={event} />
            </div>
            <h2 className="font-serif text-2xl leading-tight text-slate-950">{event.title}</h2>
            {event.description ? (
              <p className="line-clamp-3 text-sm leading-7 text-slate-600">{event.description}</p>
            ) : null}
          </div>

          <dl className="space-y-2 text-sm text-slate-600">
            <div className="flex items-start gap-2">
              <CalendarDays className="mt-0.5 size-4 text-(--color-pine)" />
              <dd>
                {formatEventDateRange(event)}
                {seriesLabel ? <span className="block text-xs text-(--color-pine)">{seriesLabel}</span> : null}
                {moreDates ? <span className="block text-xs text-(--color-pine)">{moreDates}</span> : null}
              </dd>
            </div>
            {timeRange ? (
              <div className="flex items-start gap-2">
                <Clock3 className="mt-0.5 size-4 text-(--color-pine)" />
                <dd>{timeRange}</dd>
              </div>
            ) : null}
            <div className="flex items-start gap-2">
              {/* I-191: online events have no place; hybrid ones have a place and an online option. */}
              {event.format === "online" ? (
                <Laptop className="mt-0.5 size-4 text-(--color-pine)" />
              ) : (
                <MapPin className="mt-0.5 size-4 text-(--color-pine)" />
              )}
              <dd>
                {getEventLocation(event)}
                {event.format === "hybrid" ? <span className="block text-xs text-(--color-pine)">Also online</span> : null}
              </dd>
            </div>
          </dl>
        </div>
      </article>
    </Link>
    <SaveHeart eventId={event.id} eventPath={getEventHref(event)} title={event.title} className="absolute top-3 right-3" />
    </div>
  );
}
