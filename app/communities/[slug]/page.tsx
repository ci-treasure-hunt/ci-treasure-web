import { Metadata } from "next";
import { PracticeBadge, practicesToDisplay } from "@/components/shared/practice-badge";
import { communityTypeLabel } from "@/lib/admin-communities";
import { disciplineLabel } from "@/lib/event-display";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  Globe,
  Instagram,
  MapPin,
  MessageCircle,
  Send,
  Youtube,
  Languages,
  Target,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import BackButton from "@/components/back-button";
import { FollowButton } from "@/components/save-button";
import { EntityBreadcrumb } from "@/components/entity-breadcrumb";
import VenueMap from "@/components/venue-map";
import { ExpandableList } from "@/components/expandable-list";
import { CompactTeacherRow, CompactCommunityRingRow } from "@/components/compact-entity-row";
import { VenueCard } from "@/components/entity-cards";
import { getLinkLabel, linkSortKey } from "@/lib/events";
import { safeExternalUrl } from "@/lib/url-safety";
import {
  formatEventDateRange,
  formatMoreDates,
  GENERIC_ACCENT_GRADIENT,
  getCountryLabel,
  getCountryLabelWithArticle,
  getEventHref,
  getEventLocation,
  getTypeLabel,
  padShortDescription,
  EventListItem as EventListItemType,
} from "@/lib/event-display";
import {
  COMMUNITY_RELATED_EVENTS_LIMIT,
  getCommunityBySlug,
  getCommunityOwnEvents,
  getCommunityEventsByPlace,
  getCommunityEventsByPractice,
  getPracticeCommunities,
  hasUpcomingCiEvents,
  getPublishedInvitePlatforms,
  getExpiredInvitePlatforms,
  isLineUrl,
  isMessengerUrl,
  isPrivateGroupInvite,
  resolveCommunitySlugRedirect,
  getCommunityRingNeighbors,
} from "@/lib/communities";
import { getCountryPageLink } from "@/lib/country-pages";
import { buildRing } from "@/lib/entity-ring";
import { neighborPracticeFamily } from "@/lib/practice-family";
import { getCityVenues } from "@/lib/venues";
import { getCountryFlag } from "@/lib/utils";
import { SITE_URL, buildEntityTitle } from "@/lib/site";
import { ogImage, socialImageUrl } from "@/lib/og-image";
import { ReportButton } from "@/components/report-button";
import { SuggestEditButton } from "@/components/suggest-edit-button";
import { CommunityPhotoButton } from "@/components/community-photo-button";
import { EntityImage } from "@/components/entity-image";
import { InviteButtons } from "@/components/invite-buttons";
import { RevealEmail } from "@/components/reveal-email";
import { RevealPhoneContacts } from "@/components/reveal-phone-contacts";
import { RingSection } from "@/components/also-browse";
import { getContinent } from "@/lib/entity-continents";
import { ringSectionHeading } from "@/lib/entity-ring";

// I-172: 24h, not the 1h the rest of the site uses. Data changes reach this page via the
// Supabase revalidate webhook, so the TTL is only a backstop for content that goes stale
// with no write behind it — mainly the upcoming/past split, which is computed from the
// clock at render time. 24h bounds that; Jan's call 2026-09-10 over a shorter window.
// I-175 step 5 (2026-11-07): 7 days. The date-driven states now have nightly jobs behind them
// (archive-past-events sets ended events to archived, revalidate-started-class-series refreshes a
// class series once it has started), so the timer only catches a missed invalidation.
export const revalidate = 604800;

// I-175 step 4: cached per URL on first request instead of rendered on every request (~900
// renders a day in Nov 2026). Nothing here reads cookies or the viewer. The revalidate webhook
// refreshes this page when the community, its teacher/venue links, its own events or its group
// invites change, and when an event in its country changes in a way the "upcoming events in this
// country" box shows (new or removed event, title, type, dates, place, status). The fetchers throw
// on errors so a failed rebuild keeps the old page. The "also browse" ring may lag until the timer.
export const dynamic = "force-static";

type CommunityPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

// I-172: deliberately no generateStaticParams — see the note in app/teachers/[slug]/page.tsx.
// Same reasoning, 290 community pages rebuilt on every deploy. Next's default dynamicParams: true
// renders on first request instead; missing slugs still 404 via notFound() below.

export async function generateMetadata({ params }: CommunityPageProps): Promise<Metadata> {
  const { slug } = await params;
  const community = await getCommunityBySlug(slug);
  if (!community) return {};

  // No country = worldwide or multi-country. getCountryLabel() would say "Online" (I-191, events).
  const countryLabel = community.country ? getCountryLabel(community.country) : null;
  const place = [community.city, countryLabel].filter(Boolean).join(", ") || "Worldwide";
  // I-197: name the community's own practice when it is not a CI group.
  const practiceName = disciplineLabel(
    !community.discipline?.length || community.discipline.includes("contact_improvisation")
      ? "contact_improvisation"
      : community.discipline[0],
  );
  const description = community.description
    ? padShortDescription(community.description, "communities", practiceName === "Contact Improvisation")
    : `${community.name} is a ${practiceName} community (${place}), part of the CI Treasure Hunt global directory of jams, classes, and gatherings.`.slice(0, 160);

  return {
    title: buildEntityTitle(community.name, { city: community.city, country: countryLabel }),
    description,
    alternates: {
      canonical: `${SITE_URL}/communities/${community.slug}`,
    },
    openGraph: {
      title: community.name,
      description,
      url: `${SITE_URL}/communities/${community.slug}`,
      siteName: "CI Treasure Hunt",
      type: "website",
      // I-111 3a: the community's own photo once one is approved, else the site fallback.
      images: [await ogImage(community.image_url)],
    },
    twitter: {
      card: "summary_large_image",
      title: community.name,
      description,
      images: [socialImageUrl(community.image_url)],
    },
  };
}

const CHAT_PLATFORM_LABEL = { telegram: "Telegram", whatsapp: "WhatsApp", signal: "Signal", line: "LINE" } as const;

export default async function CommunityPage({ params }: CommunityPageProps) {
  const { slug } = await params;
  const community = await getCommunityBySlug(slug);

  if (!community) {
    const currentSlug = await resolveCommunitySlugRedirect(slug);
    if (currentSlug) {
      permanentRedirect(`/communities/${currentSlug}`);
    }
    notFound();
  }

  // I-197: a group of another practice points to its own field, not to the CI events around it.
  const family = neighborPracticeFamily(community.discipline);

  const [publishedInvitePlatforms, expiredInvitePlatforms, ownEvents, countryLink, ring, practiceGroups, ciNearby, cityVenues] = await Promise.all([
    getPublishedInvitePlatforms(community.id),
    getExpiredInvitePlatforms(community.id),
    getCommunityOwnEvents(community.id),
    getCountryPageLink(community.country),
    family ? null : getCommunityRingNeighbors(community.slug, community.country),
    family ? getPracticeCommunities(family.practices) : [],
    family ? hasUpcomingCiEvents(community.country) : false,
    family ? [] : getCityVenues(community.city, community.country),
  ]);
  const ringItems = ring?.items ?? buildRing(practiceGroups, community.slug, 3);
  const ringHeading = family ? `More ${family.label} communities` : ringSectionHeading(
    "communities",
    ring?.tier ?? "global",
    community.country ? getCountryLabel(community.country) : null,
    getContinent(community.country),
  );
  const hasPublishedInvites = Object.keys(publishedInvitePlatforms).length > 0;
  const expiredLabels = expiredInvitePlatforms.map((p) => CHAT_PLATFORM_LABEL[p]);
  const onlyExpiredInvites = expiredInvitePlatforms.length > 0 && !hasPublishedInvites;
  const ownEventIds = new Set(ownEvents.map((e) => e.id));
  const placeEvents = family ? null : await getCommunityEventsByPlace(community.city, community.country, ownEventIds);
  const cityEvents = placeEvents?.city ?? [];
  const relatedEvents = family
    ? await getCommunityEventsByPractice(family.practices, community.country, ownEventIds)
    : (placeEvents?.country ?? []);
  const linkedVenueSlugs = new Set(community.associatedVenues.map((v) => v.slug));
  const otherCityVenues = cityVenues.filter((v) => !linkedVenueSlugs.has(v.slug));

  type LinkRow = { type: string; href: string; label: string; icon: React.ReactNode };
  const communityLinks: LinkRow[] = [];
  if (community.website) communityLinks.push({ type: "website", href: community.website, label: getLinkLabel("website"), icon: <Globe className="h-4 w-4" /> });
  if (community.facebook_page) communityLinks.push({ type: "facebook_page", href: community.facebook_page, label: getLinkLabel("facebook_page"), icon: <FacebookIcon /> });
  if (community.facebook_group) communityLinks.push({ type: "facebook_group", href: community.facebook_group, label: getLinkLabel("facebook_group"), icon: <FacebookIcon /> });
  if (community.telegram_group && !isPrivateGroupInvite(community.telegram_group)) communityLinks.push({ type: "telegram_group", href: community.telegram_group, label: getLinkLabel("telegram_group"), icon: <MessageCircle className="h-4 w-4" /> });
  if (community.telegram_channel && !isPrivateGroupInvite(community.telegram_channel)) communityLinks.push({ type: "telegram_channel", href: community.telegram_channel, label: getLinkLabel("telegram_channel"), icon: <MessageCircle className="h-4 w-4" /> });
  if (community.whatsapp_channel && !isPrivateGroupInvite(community.whatsapp_channel)) communityLinks.push({ type: "whatsapp_channel", href: community.whatsapp_channel, label: getLinkLabel("whatsapp_channel"), icon: <MessageCircle className="h-4 w-4" /> });
  if (community.instagram) communityLinks.push({ type: "instagram", href: community.instagram, label: getLinkLabel("instagram"), icon: <Instagram className="h-4 w-4" /> });
  if (community.youtube) communityLinks.push({ type: "youtube", href: community.youtube, label: getLinkLabel("youtube"), icon: <Youtube className="h-4 w-4" /> });
  if (community.calendar) communityLinks.push({ type: "calendar", href: community.calendar, label: getLinkLabel("calendar"), icon: <CalendarDays className="h-4 w-4" /> });
  if (community.newsletter) communityLinks.push({ type: "newsletter", href: community.newsletter, label: getLinkLabel("newsletter"), icon: <Send className="h-4 w-4" /> });
  if (community.other_resource) communityLinks.push({
    type: "other",
    href: community.other_resource,
    label: community.other_resource_label ?? (isMessengerUrl(community.other_resource) ? "Messenger Group" : isLineUrl(community.other_resource) ? "LINE Group" : "Other Resource"),
    icon: isMessengerUrl(community.other_resource) ? <MessengerIcon /> : isLineUrl(community.other_resource) ? <LineIcon /> : <ExternalLink className="h-4 w-4" />,
  });
  communityLinks.sort((a, b) => linkSortKey(a.type) - linkSortKey(b.type));
  // I-165: every href goes through the scheme allowlist at render, like the teacher and venue
  // pages. The app's write paths already sanitize (classifyCommunityLinks), but rows imported from
  // Airtable or inserted by SQL do not; 6 of them stored a bare host ("www.danceshare.dk"), which
  // rendered as a relative link to a 404 on our own site until this prefixed https://.
  const safeCommunityLinks = communityLinks.flatMap((row) => {
    const href = safeExternalUrl(row.href);
    return href ? [{ ...row, href }] : [];
  });

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-8 text-slate-900 sm:px-8 lg:px-10">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        <EntityBreadcrumb
          country={countryLink}
          currentLabel={community.name}
          currentUrl={`${SITE_URL}/communities/${community.slug}`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <BackButton />
          <FollowButton target={{ kind: "community", id: community.id }} path={`/communities/${community.slug}`} />
        </div>

        <section className="overflow-hidden rounded-[2rem] border border-card-edge bg-card shadow-[0_25px_90px_rgba(105,73,22,0.12)]">
          {/* I-124 (I-111 3b): same header contract as venues and teachers (design.md D-03): gradient,
              white text, min-h-52 anchored to the bottom. Same row grammar as the teacher header:
              pills first (the solid pill is the type, what kind of community this is; activity level
              is frosted, like a teacher's practice pills), then the name, then where it is. */}
          <div className={`flex min-h-52 flex-col justify-end border-b border-(--color-sand-strong) ${GENERIC_ACCENT_GRADIENT} px-6 py-8 sm:px-8`}>
            <div className="max-w-3xl space-y-3">
              {community.type || community.activity_level || practicesToDisplay(community.discipline).length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {community.type ? (
                    <span className="inline-flex items-center rounded-full border border-card-edge bg-card/75 px-3 py-1 text-xs font-bold uppercase tracking-wider text-(--color-pine)">
                      {communityTypeLabel(community.type, community.discipline)}
                    </span>
                  ) : null}
                  {community.activity_level ? (
                    <span className="inline-flex items-center rounded-full border border-white/30 bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                      {community.activity_level}
                    </span>
                  ) : null}
                  {/* I-197: lone CI suppressed, like the event and teacher headers. Links to the
                      /communities practice filter, the listing of the same kind. */}
                  {practicesToDisplay(community.discipline).map((d) => (
                    <PracticeBadge key={d} discipline={d} href={`/communities?discipline=${d}`} />
                  ))}
                </div>
              ) : null}
              <h1 className="font-serif text-4xl leading-tight tracking-tight text-white sm:text-5xl">
                {community.name}
              </h1>
              <p className="flex items-center gap-2 text-white/90">
                <MapPin className="h-4 w-4 shrink-0 text-white/70" />
                {community.country ? (
                  <span className="leading-none" title={getCountryLabel(community.country)}>
                    {getCountryFlag(community.country)}
                  </span>
                ) : null}
                <span>
                  {[community.city, community.country ? getCountryLabel(community.country) : null].filter(Boolean).join(", ") || "Worldwide"}
                  {community.country && community.region && community.region !== community.city ? ` · ${community.region}` : ""}
                </span>
              </p>
            </div>
          </div>

          <div className="grid gap-8 px-6 py-8 sm:px-8 lg:grid-cols-[1.4fr_0.8fr]">
            <div className="space-y-10">
              {community.image_url && (
                <EntityImage src={community.image_url} alt={community.name} credit={community.image_credit} />
              )}

              {community.description && (
                <section className="space-y-4">
                  <h2 className="font-serif text-2xl text-slate-950">About the community</h2>
                  <p className="whitespace-pre-line text-lg leading-8 text-slate-700">
                    {community.description}
                  </p>
                </section>
              )}

              <section className="grid gap-6 sm:grid-cols-2">
                {community.focus && community.focus.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-slate-500">
                      <Target className="h-4 w-4" /> Focus Areas
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {community.focus.map((f) => (
                        <span key={f} className="inline-flex items-center rounded-md bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/10">
                          {f}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {community.languages && community.languages.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-slate-500">
                      <Languages className="h-4 w-4" /> Languages
                    </h3>
                    <p className="text-slate-700">{community.languages.join(", ")}</p>
                  </div>
                )}
              </section>

              {community.lat && community.lng && (
                <section className="space-y-4">
                  <h2 className="font-serif text-2xl text-slate-950">Location</h2>
                  <VenueMap lat={community.lat} lng={community.lng} name={community.name} />
                </section>
              )}

              {community.associatedPeople.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-serif text-2xl text-slate-950">People</h2>
                  <div className="divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-card">
                    <ExpandableList
                      itemLabel="people"
                      initialCount={7}
                      items={community.associatedPeople.map((person) => (
                        <CompactTeacherRow key={person.slug} teacher={person} />
                      ))}
                    />
                  </div>
                </section>
              )}

              {community.associatedVenues.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-serif text-2xl text-slate-950">Venues</h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {community.associatedVenues.map((venue) => (
                      <VenueCard key={venue.slug} venue={venue} />
                    ))}
                  </div>
                </section>
              )}

              {otherCityVenues.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-serif text-2xl text-slate-950">
                    {community.associatedVenues.length > 0 ? "More venues" : "Venues"} in {community.city}
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {otherCityVenues.map((venue) => (
                      <VenueCard key={venue.slug} venue={{ ...venue, description: null }} />
                    ))}
                  </div>
                </section>
              )}

              {(ownEvents.length > 0 || cityEvents.length > 0 || relatedEvents.length > 0) && (
                <section className="space-y-8">
                  <h2 className="font-serif text-3xl text-slate-950">Events</h2>

                  {ownEvents.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500">
                        Organized by {community.name}
                      </h3>
                      <div className="grid gap-4">
                        {ownEvents.map((event) => (
                          <EventListItem key={event.id} event={event} />
                        ))}
                      </div>
                    </div>
                  )}

                  {cityEvents.length > 0 && placeEvents && (
                    <div className="space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500">
                        Coming up in {community.city}
                        {placeEvents.cityTotal > cityEvents.length ? ` (next ${cityEvents.length} of ${placeEvents.cityTotal})` : ""}
                      </h3>
                      <div className="grid gap-4">
                        {cityEvents.map((event) => (
                          <EventListItem key={event.id} event={event} />
                        ))}
                      </div>
                    </div>
                  )}

                  {relatedEvents.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500">
                        {family
                          ? `Upcoming ${family.label} events`
                          : `${cityEvents.length > 0 ? "Elsewhere" : "Also happening"} in ${getCountryLabelWithArticle(community.country ?? "")}`}
                      </h3>
                      <div className="grid gap-4">
                        {relatedEvents.map((event) => (
                          <EventListItem key={event.id} event={event} />
                        ))}
                      </div>
                      {!family && relatedEvents.length >= COMMUNITY_RELATED_EVENTS_LIMIT && community.country && (
                        <Link
                          href={`/?country=${community.country}`}
                          className="group flex items-center gap-2 text-sm font-semibold text-(--color-pine) hover:underline"
                        >
                          See all upcoming events in {getCountryLabelWithArticle(community.country)}
                          <ArrowLeft className="h-4 w-4 rotate-180 transition-transform group-hover:translate-x-1" />
                        </Link>
                      )}
                    </div>
                  )}
                </section>
              )}

              {family && (family.path || ciNearby) && (
                <div className="space-y-2 text-sm">
                  {family.path && (
                    <Link
                      href={family.path}
                      className="group flex items-center gap-2 font-semibold text-(--color-pine) hover:underline"
                    >
                      See everything for {family.label}
                      <ArrowLeft className="h-4 w-4 rotate-180 transition-transform group-hover:translate-x-1" />
                    </Link>
                  )}
                  {ciNearby && community.country && (
                    <Link href={`/?country=${community.country}`} className="block text-slate-600 hover:underline">
                      Contact Improvisation events in {getCountryLabelWithArticle(community.country)}
                    </Link>
                  )}
                </div>
              )}

              {ringItems.length > 0 && (
                <RingSection heading={ringHeading}>
                  <div className="divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-card">
                    {ringItems.map((c) => (
                      <CompactCommunityRingRow key={c.slug} community={c} />
                    ))}
                  </div>
                </RingSection>
              )}
            </div>

            <aside className="space-y-6">
              <section className="rounded-[1.75rem] border border-(--color-sand-strong) bg-(--color-mist) p-6">
                <h2 className="font-serif text-2xl text-slate-950">Links & Resources</h2>
                <div className="mt-5 flex flex-col gap-3">
                  {safeCommunityLinks.length > 0
                    ? safeCommunityLinks.map((row, i) => (
                        <SocialLink key={i} href={row.href} icon={row.icon} label={row.label} />
                      ))
                    : !community.has_email && !community.has_phone_contacts && <p className="text-sm text-slate-500 italic">No links available.</p>
                  }
                  {/* I-165 F3: communities get the same Turnstile-gated reveal as venues, teachers
                      and events. Until this shipped they had no email field at all, so addresses
                      were being filed into Newsletter / Other Resource / Description and rendered
                      as plain crawlable mailto: links (seven found and cleared 2026-09-01). */}
                  {community.has_email && (
                    <RevealEmail entityType="community" entityId={community.id} />
                  )}
                  {community.has_phone_contacts && (
                    <RevealPhoneContacts entityType="community" entityId={community.id} />
                  )}
                </div>
              </section>

              {community.has_invites && (
                <section id="invite" className="scroll-mt-6 rounded-[1.75rem] border border-(--color-pine)/20 bg-(--color-pine)/5 p-6">
                  <h2 className="font-serif text-xl text-slate-950">Join this community</h2>
                  {!onlyExpiredInvites && (
                    <p className="mt-2 text-sm text-slate-600">
                      {hasPublishedInvites
                        ? "Invite links to chat groups are shared here after a quick verification to reduce spam."
                        : "This community coordinates in a private group. Join our Telegram group and we'll help you connect."}
                    </p>
                  )}
                  {expiredLabels.length > 0 && (
                    <p className="mt-2 text-sm text-slate-600">
                      The {expiredLabels.join(" and ")} group link we had has expired. Know the new one? Please send it
                      to us with &ldquo;Suggest an edit&rdquo; below.
                    </p>
                  )}
                  {!onlyExpiredInvites && (
                    <div className="mt-4">
                      <InviteButtons entity={{ kind: "community", id: community.id }} platforms={publishedInvitePlatforms} />
                    </div>
                  )}
                </section>
              )}
            </aside>
          </div>
        </section>
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-slate-400">
          <CommunityPhotoButton
            communityId={community.id}
            communityName={community.name}
            hasPhoto={Boolean(community.image_url)}
          />
          <SuggestEditButton communityId={community.id} communityName={community.name} />
          <ReportButton
            entity_type="community"
            entity_id={community.id}
            entity_title={community.name}
            entity_slug={community.slug}
          />
        </div>
      </div>
    </main>
  );
}

function EventListItem({ event }: { event: EventListItemType }) {
  // I-171: later dates of a collapsed recurring series, see collapseRecurringSeries().
  const moreDates = formatMoreDates(event.moreDates ?? []);
  return (
    <Link
      href={getEventHref(event)}
      className="group flex flex-col justify-between gap-4 rounded-2xl border border-(--color-sand-strong) bg-card p-5 transition hover:border-violet-300 hover:shadow-md sm:flex-row sm:items-center"
    >
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Badge
            variant="secondary"
            className="bg-violet-50 text-xs font-semibold uppercase tracking-wider text-violet-700"
          >
            {getTypeLabel(event.type)}
          </Badge>
          <span className="text-xs text-slate-500">{getCountryFlag(event.country)}</span>
        </div>
        <h4 className="font-serif text-xl font-bold text-slate-950 group-hover:text-violet-700 transition">
          {event.title}
        </h4>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
          <p className="flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" />
            {formatEventDateRange(event)}
          </p>
          <p className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5" />
            {getEventLocation(event)}
          </p>
        </div>
        {moreDates ? <p className="text-xs text-(--color-pine)">{moreDates}</p> : null}
      </div>
      <div className="text-violet-600 opacity-0 transition group-hover:opacity-100 sm:block hidden">
        <ArrowLeft className="h-5 w-5 rotate-180" />
      </div>
    </Link>
  );
}

function SocialLink({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      // noopener, not noreferrer — see components/social-link.tsx (I-173 attribution)
      rel="noopener"
      className="inline-flex items-center justify-between rounded-xl border border-(--color-sand-strong) bg-card px-4 py-3 text-sm font-medium text-slate-900 transition hover:border-(--color-pine) hover:text-(--color-pine)"
    >
      <span className="flex items-center gap-3">
        <span className="text-(--color-pine)">{icon}</span>
        <span className="capitalize">{label}</span>
      </span>
      <ExternalLink className="h-4 w-4 opacity-30" />
    </a>
  );
}

function FacebookIcon() {
  return (
    <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

function MessengerIcon() {
  return (
    <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 0C5.373 0 0 5.093 0 11.552c0 3.686 1.745 6.972 4.472 9.12V24l4.086-2.242c1.09.301 2.246.464 3.442.464 6.627 0 12-5.093 12-11.552C24 5.093 18.627 0 12 0Zm1.191 15.527-3.055-3.26-5.963 3.26L10.732 9l3.131 3.259L19.752 9l-6.561 6.527Z" />
    </svg>
  );
}

function LineIcon() {
  // LINE app logo mark, from Simple Icons (CC0), fill swapped to currentColor.
  return (
    <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
    </svg>
  );
}
