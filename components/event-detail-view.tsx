import Link from "next/link";
import { CalendarDays, Clock3, ExternalLink, GraduationCap, Languages, Laptop, MapPin } from "lucide-react";

import { SaveEventButton } from "@/components/save-button";
import { ShareButton } from "@/components/share-button";
import { TrackedLink } from "@/components/tracked-link";
import { EventStatusBadge } from "@/components/event-status-badge";
import { ReportButton } from "@/components/report-button";
import { SegmentsSection } from "@/components/segments-section";
import { RevealEmail } from "@/components/reveal-email";
import { RevealPhoneContacts } from "@/components/reveal-phone-contacts";
import { PHONE_CONTACT_CHANNEL_LABELS } from "@/lib/phone-contacts";
import BackButton from "@/components/back-button";
import { PriceList } from "@/components/price-list";
import { EntityBreadcrumb } from "@/components/entity-breadcrumb";
import { PracticeBadge, practicesToDisplay } from "@/components/shared/practice-badge";
import { CommunitySpotlightCard } from "@/components/entity-cards";
import {
  type EventDetail,
  type SeriesSibling,
  formatPriceLabel,
  formatTimeRange,
  stripMarkdown,
  getLevelLabel,
  getLanguageLabel,
  getLinkLabel,
  getOgImageStyle,
} from "@/lib/events";
import { toCdnUrl } from "@/lib/image-url";
import { accommodationLabel, getFeature } from "@/lib/event-features";
import { formatClassSeriesLabel, formatEventDateRange, getCountryLabel, getEventHref, getEventLocation, getTypeLabel, isEditionsSeries, splitEditions } from "@/lib/event-display";
import { shownAvailability } from "@/lib/event-availability";
import { getEventTypeHref } from "@/lib/event-type-pages";
import { offerPrices, todayInTimezone } from "@/lib/price-dates";
import { SITE_URL } from "@/lib/site";

function renderDescription(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

type CountryLink = { slug: string; label: string } | null;

export function EventDetailView({
  event,
  countryLink,
  // True for the admin pending-event preview (I-147) — hides controls that only make sense
  // once an event is actually live (share/report/claim), since the event has no public URL
  // yet and there's nothing real to claim or report.
  preview = false,
  // "More nearby" block below the details (id="nearby"); the notice on an ended event links to it.
  nearby = null,
}: {
  event: EventDetail;
  countryLink: CountryLink;
  preview?: boolean;
  nearby?: React.ReactNode;
}) {
  // I-170: was gated to single-day events only. formatTimeRange() already handles the
  // multi-day case ("starts X first day, ends Y last day"), so a short block with a daily
  // schedule (e.g. a 3-day workshop) can show it too, not just literal single-day events.
  const timeRange = event.startTime || event.endTime ? formatTimeRange(event) : "";

  // I-171 DEC-8: a class series booked as a whole. Once its first session has passed it leaves
  // the upcoming lists, and its page says booking is closed instead of looking joinable.
  const classSeries = event.classSeries ?? null;
  const today = new Date().toISOString().slice(0, 10);
  const classSeriesStarted = Boolean(classSeries) && !event.isPast && event.startDate < today;
  // I-199: null once it no longer matters (cancelled, ended, class series under way).
  const availability = event.isPast ? null : shownAvailability(event, today);
  // I-171: the other editions of the same festival or touring workshop. Only those still to come:
  // a past page points to the next one in its banner, and nobody needs last year's prices.
  const editions = isEditionsSeries(event.seriesType) ? splitEditions(event.seriesSiblings, event, today) : null;
  const SCHEMA_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  // I-181: the street address under the place's name. Skipped when the name already contains it,
  // as on older self-submitted events where name and address were typed into one box.
  const rawStreetAddress =
    event.venueAddress && !(event.venueName ?? "").includes(event.venueAddress) ? event.venueAddress : null;
  // When the street line already names the city ("Sommerecke 1, 77709 Wolfach"), a separate
  // "Wolfach, Germany" line below only repeats it: fold the country into the street line instead.
  const foldText = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const countryLabel = getCountryLabel(event.country);
  const streetHasCity = Boolean(rawStreetAddress && event.city && foldText(rawStreetAddress).includes(foldText(event.city)));
  const streetAddress =
    rawStreetAddress && streetHasCity && !foldText(rawStreetAddress).includes(foldText(countryLabel))
      ? `${rawStreetAddress}, ${countryLabel}`
      : rawStreetAddress;
  const locationLine = streetHasCity ? null : getEventLocation(event);

  // Registration links are tied to one instance of the event and routinely go dead once it's
  // over (organizers take the signup page down post-event) — and even when they don't, nobody
  // needs to register for a past event. Hiding them on archived events removes both the dead-link
  // problem (I-150) and a misleading CTA at the source, rather than patching each broken link by
  // hand as it's found.
  const visibleLinkItems = event.isPast
    ? event.linkItems.filter((item) => item.type !== "registration")
    : event.linkItems;

  const place = {
    "@type": "Place",
    name: event.venueName ?? event.city ?? undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress: event.venueAddress ?? undefined,
      addressLocality: event.city ?? undefined,
      addressCountry: event.country ?? undefined,
    },
  };
  // I-191: where an online program happens is its own page: the registration link if there is
  // one, else the organizer's website, else this listing.
  const virtualLocation = {
    "@type": "VirtualLocation",
    url:
      event.primaryRegistrationUrl ??
      event.linkItems.find((item) => item.type === "website")?.url ??
      `${SITE_URL}/events/${event.slug}`,
  };

  const offerItems = offerPrices(event.priceItems, todayInTimezone(event.timezone));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    // Google flags Event markup without an image ("Missing field 'image'"); past events added
    // without one fall back to the site's default social image, same as og:image already does.
    image: event.imageUrl ?? `${SITE_URL}/opengraph-image.jpg`,
    description: event.description ? stripMarkdown(event.description).slice(0, 200) : undefined,
    // I-191: online and hybrid programs.
    eventAttendanceMode:
      event.format === "online"
        ? "https://schema.org/OnlineEventAttendanceMode"
        : event.format === "hybrid"
          ? "https://schema.org/MixedEventAttendanceMode"
          : "https://schema.org/OfflineEventAttendanceMode",
    eventStatus: event.cancelled ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    startDate: event.startDateIso,
    endDate: event.endDateIso,
    // A class series: one Event, its weekly sessions as a schema.org Schedule.
    eventSchedule: classSeries
      ? {
          "@type": "Schedule",
          repeatFrequency: "P1W",
          byDay: classSeries.weekdays.map((d) => `https://schema.org/${SCHEMA_DAYS[d]}`),
          startDate: event.startDate,
          endDate: event.endDate,
          startTime: event.startTime ?? undefined,
          endTime: event.endTime ?? undefined,
          scheduleTimezone: event.timezone,
        }
      : undefined,
    location: event.format === "online" ? virtualLocation : event.format === "hybrid" ? [place, virtualLocation] : place,
    // Credited communities (I-153) are organizers too, typed as Organization; without them a
    // community-run event like a weekly collective jam carried no organizer at all.
    organizer:
      event.organizers.length + event.organizingCommunities.length > 0
        ? [
            ...event.organizers.map((organizer) => ({
              "@type": "Person",
              name: organizer.name,
              ...(organizer.slug ? { url: `${SITE_URL}/teachers/${organizer.slug}` } : {}),
            })),
            ...event.organizingCommunities.map((community) => ({
              "@type": "Organization",
              name: community.name,
              url: `${SITE_URL}/communities/${community.slug}`,
            })),
          ]
        : undefined,
    performer: event.teachers.map((teacher) => ({
      "@type": "Person",
      name: teacher.name,
      ...(teacher.slug ? { url: `${SITE_URL}/teachers/${teacher.slug}` } : {}),
    })),
    offers:
      offerItems.length > 0
        ? offerItems.map((item) => ({
            "@type": "Offer",
            price: typeof item.amount === "number" ? item.amount / 100 : undefined,
            priceCurrency: item.currency,
            validFrom: item.validFrom,
            validThrough: item.validThrough,
            availability: availability ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
            url: event.primaryRegistrationUrl ?? `${SITE_URL}/events/${event.slug}`,
          }))
        : availability
          ? {
              "@type": "Offer",
              availability: "https://schema.org/SoldOut",
              url: event.primaryRegistrationUrl ?? `${SITE_URL}/events/${event.slug}`,
            }
          : undefined,
    url: `${SITE_URL}/events/${event.slug}`,
  };

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-8 text-slate-900 sm:px-8 lg:px-10">
      {/* I-191: no Event markup for a self-paced course: its dates are only the listing period, and
          search engines would show them as event dates. */}
      {!preview && !event.selfPaced && (
        <script
          type="application/ld+json"
          // jsonLd embeds organizer-controlled free text (title, description, names) —
          // escape "<" so a value containing "</script>" can't break out of this tag.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
      )}
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        {preview ? (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900">
            Preview — this event is pending review and is not live yet.
          </div>
        ) : (
          <EntityBreadcrumb
            country={countryLink}
            currentLabel={event.title}
            currentUrl={`${SITE_URL}/events/${event.slug}`}
          />
        )}
        <div className="flex flex-wrap items-center gap-3">
          <BackButton label={preview ? "Back to pending events" : "Back to events"} toEventsList={!preview} />
          {!preview && <ShareButton url={`${SITE_URL}/events/${event.slug}`} title={event.title} />}
          {!preview && <SaveEventButton eventId={event.id} eventPath={`/events/${event.slug}`} />}
        </div>

        {event.isPast ? (
          <div className="rounded-2xl border border-slate-300 bg-slate-100 px-5 py-4 text-sm text-slate-700">
            <span className="font-semibold text-slate-900">This event has ended.</span> It&apos;s kept here for
            reference.{" "}
            {editions?.next ? (
              <>
                Next edition:{" "}
                <Link href={getEventHref(editions.next)} className="font-semibold text-(--color-pine) underline">
                  {formatEventDateRange(editions.next)}
                  {editions.next.city ? ` in ${editions.next.city}` : ""}
                </Link>
              </>
            ) : nearby ? (
              <>
                <a href="#nearby" className="font-semibold text-(--color-pine) underline">
                  See what is coming up nearby
                </a>{" "}
                or{" "}
                <Link href="/" className="font-semibold text-(--color-pine) underline">
                  browse all upcoming events
                </Link>
              </>
            ) : (
              <Link href="/" className="font-semibold text-(--color-pine) underline">
                Browse upcoming events
              </Link>
            )}
            .
          </div>
        ) : null}

        <section
          className={`overflow-hidden rounded-[2rem] border border-card-edge bg-card shadow-[0_25px_90px_rgba(105,73,22,0.12)] ${
            event.isPast ? "opacity-75 grayscale-[0.35]" : ""
          }`}
        >
          <div className={`border-b border-(--color-sand-strong) ${getOgImageStyle(event.type)}`}>
            <div className="px-6 py-10 sm:px-8">
              <div className="max-w-3xl space-y-5">
                {/* Practice first, then type — matches the listing filter's own hierarchy, where
                    discipline is "scope-defining" (prominent chip strip, shown first) and type is a
                    secondary narrowing dropdown below it. The type pill is sized to match the practice
                    badges (and the teacher header's role badges) so all header pills are uniform
                    site-wide; the type pill stays distinguished by its solid-white fill, not its size.
                    Lone CI is suppressed, so most events show only the type pill regardless of order. */}
                <div className="space-y-3">
                  {practicesToDisplay(event.discipline).length ? (
                    <div className="flex flex-wrap gap-2">
                      {practicesToDisplay(event.discipline).map((d) => (
                        <PracticeBadge key={d} discipline={d} href={preview ? undefined : `/?discipline=${d}`} />
                      ))}
                    </div>
                  ) : null}
                  {preview ? (
                    <span className="inline-flex items-center rounded-full border border-card-edge bg-card/75 px-3 py-1 text-xs font-bold uppercase tracking-wider text-(--color-pine)">
                      {getTypeLabel(event.type)}
                    </span>
                  ) : (
                    <Link
                      href={getEventTypeHref(event)}
                      className="inline-flex items-center rounded-full border border-card-edge bg-card/75 px-3 py-1 text-xs font-bold uppercase tracking-wider text-(--color-pine) transition hover:bg-card"
                    >
                      {getTypeLabel(event.type)}
                    </Link>
                  )}
                </div>
                <h1 className="font-serif text-4xl leading-tight tracking-tight text-white sm:text-5xl">
                  {event.title}
                </h1>
              </div>
            </div>
            {event.imageUrl ? (
              <div className="px-6 pb-8 sm:px-8">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={toCdnUrl(event.imageUrl)}
                  alt={event.title}
                  className="max-h-120 w-auto max-w-2xl rounded-2xl drop-shadow-lg"
                />
                {event.imageCredit ? (
                  <p className="mt-2 inline-block rounded-full bg-card/80 px-2.5 py-0.5 text-xs text-slate-700 backdrop-blur-sm">
                    {event.imageCredit}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="grid gap-8 px-6 py-8 sm:px-8 lg:grid-cols-[1.4fr_0.8fr]">
            <div className="space-y-8">
              {event.cancelled ? (
                <div className="rounded-[1.5rem] border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-950">
                  <p className="font-semibold">This event has been cancelled.</p>
                </div>
              ) : availability ? (
                <div className="rounded-[1.5rem] border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
                  <p>
                    <span className="font-semibold">This event is sold out.</span>
                    {availability === "waitlist" ? " You can join the waiting list." : ""}
                  </p>
                </div>
              ) : null}

              {classSeries ? (
                <div
                  className={`rounded-[1.5rem] border p-4 text-sm leading-6 ${
                    classSeriesStarted
                      ? "border-slate-300 bg-slate-100 text-slate-700"
                      : "border-(--color-sand-strong) bg-(--color-mist) text-slate-800"
                  }`}
                >
                  <p className="font-semibold text-slate-950">{formatClassSeriesLabel(classSeries)}</p>
                  <p>
                    {classSeriesStarted
                      ? "This class series has already started, booking is closed."
                      : `Booking for the whole series${
                          classSeries.sessions ? ` (${classSeries.sessions} sessions)` : ""
                        }. No drop-in for single dates.`}
                  </p>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <InfoCard icon={<CalendarDays className="size-4" />} label="Dates" value={formatEventDateRange(event)} />
                {timeRange ? <InfoCard icon={<Clock3 className="size-4" />} label="Time" value={timeRange} /> : null}
                {event.format === "online" ? (
                  <InfoCard
                    icon={<Laptop className="size-4" />}
                    label="Location"
                    value={<span className="font-semibold text-slate-900">Online</span>}
                  />
                ) : (
                <InfoCard
                  icon={<MapPin className="size-4" />}
                  label="Location"
                  value={
                    event.venueSlug && !preview ? (
                      <div className="flex flex-col gap-1">
                        <Link
                          href={`/venues/${event.venueSlug}`}
                          className="font-bold text-violet-600 underline decoration-violet-200 underline-offset-4 transition hover:text-violet-800 hover:decoration-violet-400"
                        >
                          {event.venueName}
                        </Link>
                        {streetAddress ? <span className="text-sm text-slate-600">{streetAddress}</span> : null}
                        {locationLine ? <span className="text-sm text-slate-600">{locationLine}</span> : null}
                      </div>
                    ) : event.venueName || streetAddress ? (
                      <div className="flex flex-col gap-1">
                        {event.venueName ? (
                          <span className="font-semibold text-slate-900">{event.venueName}</span>
                        ) : null}
                        {streetAddress ? <span className="text-sm text-slate-600">{streetAddress}</span> : null}
                        {locationLine ? <span className="text-sm text-slate-600">{locationLine}</span> : null}
                      </div>
                    ) : (
                      getEventLocation(event)
                    )
                  }
                />
                )}
                {event.format === "hybrid" ? (
                  <InfoCard icon={<Laptop className="size-4" />} label="Online" value="You can also join online" />
                ) : null}
                {event.level ? (
                  <InfoCard icon={<GraduationCap className="size-4" />} label="Level" value={getLevelLabel(event.level)} />
                ) : null}
                {event.language.length > 0 ? (
                  <InfoCard
                    icon={<Languages className="size-4" />}
                    label="Language"
                    value={event.language.map(getLanguageLabel).join(" · ")}
                  />
                ) : null}
              </div>

              {event.features.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {event.features.map((slug) => {
                      const feature = getFeature(slug);
                      if (!feature) return null;
                      const chipClass =
                        "inline-flex items-center rounded-full border border-(--color-sand-strong) bg-(--color-mist) px-3 py-1 text-sm font-medium text-slate-700";
                      // Links to the homepage filtered by this feature, like the practice badges. The
                      // homepage starts with CI only, so anything found outside CI opens all practices.
                      const allPractices = feature.group === "method" || !event.discipline.includes("contact_improvisation");
                      return preview ? (
                        <span key={slug} title={feature.hint} className={chipClass}>
                          {feature.label}
                        </span>
                      ) : (
                        <Link
                          key={slug}
                          href={allPractices ? `/?discipline=all&features=${slug}` : `/?features=${slug}`}
                          title={feature.hint}
                          className={`${chipClass} transition hover:border-(--color-pine) hover:text-(--color-pine)`}
                        >
                          {feature.label}
                        </Link>
                      );
                    })}
                  </div>
                  {event.accommodationType.length > 0 ? (
                    <p className="text-sm text-slate-700">
                      <span className="font-semibold text-slate-900">Stay:</span>{" "}
                      {event.accommodationType.map((a) => accommodationLabel(a)).join(" · ")}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {event.description ? (
                <section className="space-y-3">
                  <h2 className="font-serif text-2xl text-slate-950">About this event</h2>
                  <p className="whitespace-pre-line text-base leading-8 text-slate-700">
                    {renderDescription(event.description)}
                  </p>
                </section>
              ) : null}

              {event.segments ? (
                <SegmentsSection
                  segments={event.segments}
                  teacherProfiles={event.teachers}
                  variant={classSeries ? "sessions" : "program"}
                />
              ) : null}

              {editions ? (
                <EditionsSection
                  editions={editions.upcoming.filter((e) => !event.isPast || e.id !== editions.next?.id)}
                />
              ) : event.seriesSiblings.length > 1 ? (
                <SeriesSection
                  seriesName={event.seriesName ?? "Part of series"}
                  siblings={event.seriesSiblings}
                  currentEventId={event.id}
                />
              ) : null}

              {event.teachers.length > 0 || event.organizers.length > 0 ? (
                <div className="grid gap-8 md:grid-cols-2">
                  {event.teachers.length > 0 ? <PeopleSection title="Teachers" items={event.teachers} preview={preview} /> : null}
                  {event.organizers.length > 0 ? (
                    <PeopleSection
                      title="Organizers"
                      preview={preview}
                      items={event.organizers.map((o) => ({
                        ...o,
                        role: o.role === "hosting_venue" ? "Venue" : o.role === "co-organizer" ? "Co-organizer" : null,
                      }))}
                    />
                  ) : null}
                </div>
              ) : null}

              {event.organizingCommunities.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-serif text-2xl text-slate-950">
                    {event.organizingCommunities.length > 1 ? "Associated Communities" : "Associated Community"}
                  </h2>
                  <div className="space-y-3">
                    {event.organizingCommunities.map((c) => (
                      <CommunitySpotlightCard key={c.slug} community={c} />
                    ))}
                  </div>
                </section>
              )}

              {/* Claim links point at /dashboard/claim-event, not /auth?next=..., on purpose. The
                  proxy sends a signed-out visitor to /auth with the same next anyway, but a direct
                  /auth link gave crawlers one unique sign-in URL per event (~950 noindex pages in
                  the 2026-10-05 Ahrefs crawl, I-150), while /dashboard is disallowed in robots.ts. */}
              {!preview &&
                (event.hasNoOrganizer ? (
                  <div className="rounded-2xl border border-(--color-sand-strong) bg-(--color-mist) px-4 py-3 text-sm text-slate-700">
                    {/* A credited community is an organizer too, only no person is named yet. */}
                    {event.organizingCommunities.length > 0
                      ? "Were you involved in this event as an organizer or teacher?"
                      : "No organizer is listed for this event yet. Were you involved as an organizer or teacher?"}{" "}
                    <Link
                      href={`/dashboard/claim-event?event=${event.id}`}
                      className="font-semibold text-(--color-pine) underline"
                    >
                      Claim it
                    </Link>{" "}
                    — an admin reviews every claim before it&apos;s linked.
                  </div>
                ) : event.hasUnclaimedOrganizer ? (
                  <div className="rounded-2xl border border-(--color-sand-strong) bg-(--color-mist) px-4 py-3 text-sm text-slate-700">
                    Are you an organizer of this event?{" "}
                    <Link href="/auth?next=/dashboard/claim" className="font-semibold text-(--color-pine) underline">
                      Claim it
                    </Link>{" "}
                    to edit it yourself.
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">
                    Were you also involved in this event?{" "}
                    <Link
                      href={`/dashboard/claim-event?event=${event.id}`}
                      className="underline hover:text-slate-600"
                    >
                      Let us know
                    </Link>
                    .
                  </p>
                ))}
            </div>

            <aside className="space-y-6">
              <section className="rounded-[1.75rem] border border-(--color-sand-strong) bg-(--color-mist) p-5">
                <h2 className="font-serif text-2xl text-slate-950">Links</h2>
                <div className="mt-4 flex flex-col gap-3">
                  {visibleLinkItems.length ? (
                    visibleLinkItems.map((item) => (
                      <TrackedLink
                        key={`${item.type}-${item.url}`}
                        shortId={event.shortId}
                        linkType={item.type}
                        href={item.url}
                        target="_blank"
                        // noopener, not noreferrer: organizers need to see citreasurehunt.com in
                        // their own analytics (I-173 attribution). The site-wide
                        // Referrer-Policy: strict-origin-when-cross-origin means only the bare
                        // origin is sent, never the event path.
                        rel="noopener"
                        className="inline-flex items-center justify-between rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-3 text-sm font-medium text-slate-900 transition hover:border-(--color-pine) hover:text-(--color-pine)"
                      >
                        {getLinkLabel(item.type, item.label)}
                        <ExternalLink className="size-4" />
                      </TrackedLink>
                    ))
                  ) : (
                    <p className="text-sm leading-6 text-slate-600">
                      {event.isPast && event.linkItems.length
                        ? "Registration is closed now that this event has ended."
                        : "No public links added yet."}
                    </p>
                  )}
                  {event.hasEmail ? (
                    preview ? (
                      <div className="inline-flex items-center justify-between rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-3 text-sm font-medium text-slate-900">
                        {event.contactEmail}
                      </div>
                    ) : (
                      <RevealEmail
                        entityType="event"
                        entityId={event.id}
                        className="inline-flex items-center justify-between rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-3 text-sm font-medium text-slate-900 transition hover:border-(--color-pine) hover:text-(--color-pine)"
                      />
                    )
                  ) : null}
                  {/* The preview shows the numbers as plain text, like the email above: the reveal
                      fails closed on an unpublished event, so a reviewer could not see them otherwise. */}
                  {preview
                    ? event.contactPhones.map((c) => (
                        <div
                          key={`${c.channel}-${c.number}`}
                          className="inline-flex items-center justify-between rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-3 text-sm font-medium text-slate-900"
                        >
                          {PHONE_CONTACT_CHANNEL_LABELS[c.channel]}
                          {c.label ? ` · ${c.label}` : ""} {c.number}
                        </div>
                      ))
                    : event.hasPhoneContacts ? (
                        <RevealPhoneContacts
                          entityType="event"
                          entityId={event.id}
                          className="inline-flex items-center justify-between rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-3 text-sm font-medium text-slate-900 transition hover:border-(--color-pine) hover:text-(--color-pine)"
                        />
                      ) : null}
                </div>
              </section>

              {event.priceItems.length || event.priceNotes ? (
                <section className="rounded-[1.75rem] border border-(--color-sand-strong) bg-card p-5">
                  <h2 className="font-serif text-2xl text-slate-950">Pricing</h2>
                  {event.priceItems.length ? (
                    <PriceList
                      timezone={event.timezone}
                      items={event.priceItems.map((item) => ({
                        label: formatPriceLabel(item),
                        description: item.description,
                        validFrom: item.validFrom,
                        validThrough: item.validThrough,
                      }))}
                    />
                  ) : null}
                  {event.priceNotes ? (
                    <p className="mt-4 whitespace-pre-line text-sm leading-6 text-slate-600">{event.priceNotes}</p>
                  ) : null}
                </section>
              ) : null}
            </aside>
          </div>
        </section>
        {nearby}
        {!preview && (
          <div className="text-center text-sm text-slate-400">
            <ReportButton entity_type="event" entity_id={event.id} entity_title={event.title} entity_slug={event.slug} />
          </div>
        )}
      </div>
    </main>
  );
}

function InfoCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-[1.5rem] border border-(--color-sand-strong) bg-(--color-mist) p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-600">
        <span className="text-(--color-pine)">{icon}</span>
        {label}
      </p>
      <div className="mt-3 text-lg leading-7 text-slate-950">{value}</div>
    </div>
  );
}

function PeopleSection({
  title,
  items,
  preview,
}: {
  title: string;
  items: Array<{ name: string; role?: string | null; slug?: string | null }>;
  preview?: boolean;
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-serif text-2xl text-slate-950">{title}</h2>
      <div className="flex flex-wrap gap-3">
        {items.map((item) => {
          const content = (
            <>
              <span className="font-medium text-slate-950 group-hover:text-(--color-pine) transition-colors">
                {item.name}
              </span>
              {item.role && item.role !== "teacher" ? (
                <span className="text-slate-500"> · {item.role.charAt(0).toUpperCase() + item.role.slice(1)}</span>
              ) : null}
            </>
          );

          if (item.slug && !preview) {
            return (
              <Link
                key={`${item.name}-${item.role ?? "role"}`}
                href={`/teachers/${item.slug}`}
                className="group rounded-full border border-(--color-sand-strong) bg-card px-4 py-2 text-sm text-slate-700 transition hover:border-(--color-pine) hover:shadow-sm"
              >
                {content}
              </Link>
            );
          }

          return (
            <div
              key={`${item.name}-${item.role ?? "role"}`}
              className="rounded-full border border-(--color-sand-strong) bg-card px-4 py-2 text-sm text-slate-700"
            >
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function EditionsSection({ editions }: { editions: SeriesSibling[] }) {
  if (!editions.length) return null;
  return (
    <section className="space-y-5">
      <h2 className="font-serif text-2xl text-slate-950">Other upcoming editions</h2>
      <ul className="divide-y divide-(--color-sand-strong) rounded-[1.5rem] border border-(--color-sand-strong) bg-card">
        {editions.map((edition) => (
          <li key={edition.id}>
            <Link href={getEventHref(edition)} className="block px-5 py-4 text-sm transition hover:bg-slate-50">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-(--color-pine)">{formatEventDateRange(edition)}</span>
                <span className="text-slate-900">
                  {[edition.city, edition.country ? getCountryLabel(edition.country) : null].filter(Boolean).join(", ") ||
                    "Online"}
                </span>
                <EventStatusBadge event={edition} size="sm" />
              </span>
              <span className="mt-1 block text-slate-600">{edition.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SeriesSection({
  seriesName,
  siblings,
  currentEventId,
}: {
  seriesName: string;
  siblings: SeriesSibling[];
  currentEventId: string;
}) {
  // A weekly jam can list 25+ dates, so beyond SERIES_VISIBLE only that many cards show (the current
  // date always among them) and the rest fold into a compact "Show more dates" list.
  const collapse = siblings.length > SERIES_VISIBLE + 1;
  const currentIndex = siblings.findIndex((s) => s.id === currentEventId);
  const visible = !collapse
    ? siblings
    : currentIndex < SERIES_VISIBLE
      ? siblings.slice(0, SERIES_VISIBLE)
      : [...siblings.slice(0, SERIES_VISIBLE - 1), siblings[currentIndex]];
  const visibleIds = new Set(visible.map((s) => s.id));
  const folded = siblings.filter((s) => !visibleIds.has(s.id));

  return (
    <section className="space-y-5">
      <h2 className="font-serif text-2xl text-slate-950">{seriesName}</h2>
      <div className="grid gap-4">
        {visible.map((sibling) => {
          const isCurrent = sibling.id === currentEventId;
          const content = (
            <div
              className={`rounded-[1.5rem] p-5 shadow-sm sm:p-6 ${
                isCurrent
                  ? "border-2 border-(--color-pine) bg-card"
                  : "border border-(--color-sand-strong) bg-card transition hover:shadow-md"
              }`}
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <h3 className="font-serif text-xl leading-tight text-slate-900">{sibling.title}</h3>
                <span className="shrink-0 text-sm font-semibold text-(--color-pine)">
                  {formatEventDateRange({ startDate: sibling.startDate, endDate: sibling.endDate })}
                </span>
              </div>
              <div className="mt-4 flex items-center justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full border border-slate-100 bg-slate-50 px-3 py-1 text-xs font-medium tracking-wider text-slate-600 uppercase">
                    {getTypeLabel(sibling.type)}
                  </span>
                  <EventStatusBadge event={sibling} />
                </div>
                {isCurrent && (
                  <span className="text-xs font-bold text-(--color-pine) uppercase tracking-wider">Current event</span>
                )}
              </div>
            </div>
          );

          if (isCurrent) {
            return <div key={sibling.id}>{content}</div>;
          }

          return (
            <Link key={sibling.id} href={getEventHref(sibling)} className="block">
              {content}
            </Link>
          );
        })}
      </div>
      {folded.length > 0 ? (
        <details className="group">
          <summary className="cursor-pointer list-none text-sm font-semibold text-(--color-pine) [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Show {folded.length} more dates</span>
            <span className="hidden group-open:inline">Hide more dates</span>
          </summary>
          <ul className="mt-3 divide-y divide-(--color-sand-strong) rounded-[1.5rem] border border-(--color-sand-strong) bg-card">
            {folded.map((sibling) => (
              <li key={sibling.id}>
                <Link
                  href={getEventHref(sibling)}
                  className="flex items-center justify-between gap-4 px-5 py-3 text-sm transition hover:bg-slate-50"
                >
                  <span className="font-semibold text-(--color-pine)">
                    {formatEventDateRange({ startDate: sibling.startDate, endDate: sibling.endDate })}
                  </span>
                  {sibling.title !== seriesName ? (
                    <span className="truncate text-slate-600">{sibling.title}</span>
                  ) : null}
                  <EventStatusBadge event={sibling} size="sm" />
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

// Full cards shown in a series section before the remaining dates fold away (see SeriesSection).
const SERIES_VISIBLE = 4;
