import { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import {
  ExternalLink,
  Facebook,
  Globe,
  Instagram,
  MapPin,
  MessageSquare,
  Send,
  Youtube,
} from "lucide-react";

import Link from "next/link";
import { DEFAULT_PRACTICE } from "@/lib/practices";
import {
  getTeacherBySlug,
  getTeacherEvents,
  resolveTeacherSlugRedirect,
  getProfileAssociations,
  getPublishedProfileInvitePlatforms,
  getTeacherRingNeighbors,
  deriveRoles,
} from "@/lib/teachers";
import { ReportButton } from "@/components/report-button";
import BackButton from "@/components/back-button";
import { FollowButton } from "@/components/save-button";
import { EntityBreadcrumb } from "@/components/entity-breadcrumb";
import { RingSection } from "@/components/also-browse";
import { CommunitySpotlightCard, VenueCard } from "@/components/entity-cards";
import { CompactTeacherRow } from "@/components/compact-entity-row";
import { SocialLink } from "@/components/social-link";
import { RevealEmail } from "@/components/reveal-email";
import { RevealPhoneContacts } from "@/components/reveal-phone-contacts";
import { InviteButtons } from "@/components/invite-buttons";
import { invitePlatformOf } from "@/lib/community-links";
import { EntityEventCard } from "@/components/entity-event-card";
import { EntityImage } from "@/components/entity-image";
import { getLinkLabel, linkSortKey } from "@/lib/events";
import { safeExternalUrl } from "@/lib/url-safety";
import { profileLinkLabel, readProfileLinks } from "@/lib/profile-links";
import { collapseRecurringSeries, GENERIC_ACCENT_GRADIENT, getCountryLabel, disciplineLabel, padShortDescription } from "@/lib/event-display";
import { PracticeBadge, practicesToDisplay } from "@/components/shared/practice-badge";
import { getCountryPageLink } from "@/lib/country-pages";
import { getCountryFlag } from "@/lib/utils";
import { SITE_URL, SITE_OG_IMAGE, buildEntityTitle } from "@/lib/site";
import { ogImage } from "@/lib/og-image";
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

// I-175 step 4: cached per URL on first request instead of rendered on every request (~1,100
// renders a day in Nov 2026). Nothing here reads cookies or the viewer: the claim buttons depend
// on the profile's own user_id/claim_pending_user_id, not on who is looking. The revalidate webhook
// refreshes this page when the profile, its event credits, those events, its venue/community links
// or its group invites change. The fetchers throw on errors so a failed rebuild keeps the old page
// instead of caching a 404 or an empty page. The "also browse" ring is navigational and may lag
// until the timer, as the spec accepts.
export const dynamic = "force-static";

// I-172: deliberately no generateStaticParams. Pre-rendering all ~515 teacher slugs meant every
// deploy rebuilt all of them — 20 deploys in the five days to 2026-09-02, against 410 pageviews
// across the whole route in 30 days, so the overwhelming majority were rebuilt repeatedly and
// never read. Vercel's free-tier ISR Write quota hit 75% as a result. Without this function,
// Next's default dynamicParams: true renders each page on first request and caches it for the
// revalidate window instead, which is what /events/[eventSlug] (the site's busiest route) has
// always done. Missing slugs still 404 via notFound() below — that never depended on this list.

type TeacherPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: TeacherPageProps): Promise<Metadata> {
  const { slug } = await params;
  const teacher = await getTeacherBySlug(slug);
  if (!teacher) return {};

  // I-197: someone who teaches another practice is not called a Contact Improvisation teacher.
  const isCi = !teacher.discipline?.length || teacher.discipline.includes(DEFAULT_PRACTICE);
  const practiceName = isCi ? "Contact Improvisation" : disciplineLabel(teacher.discipline![0]);
  const article = /^[aeiou]/i.test(practiceName) ? "an" : "a";
  // Organizers and musicians are listed here too, so "teacher" only where it is true.
  const what = teacher.is_teacher ? `is ${article} ${practiceName} teacher` : "is";
  const description = teacher.bio
    ? padShortDescription(teacher.bio, "teachers", isCi)
    : (teacher.city
        ? `${teacher.name} ${what} based in ${teacher.city}, listed on CI Treasure Hunt, the global directory of CI teachers, events, and communities.`
        : `${teacher.name} ${what} listed on CI Treasure Hunt, the global directory of CI teachers, events, and communities.`
      ).slice(0, 160);

  const approvedImage = teacher.image_status === "approved" ? teacher.image_url : null;

  return {
    title: buildEntityTitle(teacher.name),
    description,
    alternates: {
      canonical: `${SITE_URL}/teachers/${teacher.slug}`,
    },
    openGraph: {
      title: teacher.name,
      description,
      url: `${SITE_URL}/teachers/${teacher.slug}`,
      siteName: "CI Treasure Hunt",
      type: "profile",
      images: [await ogImage(approvedImage)],
    },
    twitter: {
      card: "summary_large_image",
      title: teacher.name,
      description,
      images: [approvedImage ?? SITE_OG_IMAGE],
    },
  };
}

export default async function TeacherPage({ params }: TeacherPageProps) {
  const { slug } = await params;
  const teacher = await getTeacherBySlug(slug);

  if (!teacher) {
    // I-117: the slug may be a superseded one (e.g. a name correction) — redirect to the
    // current slug rather than 404ing on what used to be a valid, possibly externally-linked URL.
    const currentSlug = await resolveTeacherSlugRedirect(slug);
    if (currentSlug) {
      permanentRedirect(`/teachers/${currentSlug}`);
    }
    notFound();
  }

  const [{ upcoming, past }, countryLink, associations, ring, invitePlatforms] = await Promise.all([
    getTeacherEvents(teacher.id),
    getCountryPageLink(teacher.country),
    getProfileAssociations(teacher.id),
    getTeacherRingNeighbors(teacher.slug, teacher.country),
    getPublishedProfileInvitePlatforms(teacher.id),
  ]);
  const ringHeading = ringSectionHeading(
    "teachers",
    ring.tier,
    teacher.country ? getCountryLabel(teacher.country) : null,
    getContinent(teacher.country),
  );
  const allEvents = [...upcoming, ...past];

  // Derive roles from both stored flags and linked events (I-115). Shared with the /teachers
  // list's getListedPeople() via deriveRoles() so the two pages can't disagree on someone's role
  // again — see the comment on deriveRoles for the bug this fixed (I-074 follow-up, 2026-08-14).
  const { isTeacher: derivedIsTeacher, isMusician: derivedIsMusician, isOrganizer: derivedIsOrganizer } = deriveRoles(
    teacher,
    {
      hasTeacherCredit: allEvents.some(e => e.teacher_id === teacher.id && e.role !== 'musician'),
      hasMusicianCredit: allEvents.some(e => e.teacher_id === teacher.id && e.role === 'musician'),
      hasOrganizerCredit: allEvents.some(e => e.organizer_id === teacher.id),
    },
  );

  // I-165: safeExternalUrl replaces a local ensureHttps that only neutralised dangerous schemes as
  // a side effect of prefixing. It returns null for anything unsafe, so `push` is guarded. The
  // handle-to-URL expansions for instagram/telegram still happen first — they turn "@name" into a
  // real URL, which is a display concern, not a safety one.
  type LinkRow = { type: string; href: string; label: string; icon: React.ReactNode };
  const teacherLinks: LinkRow[] = [];
  // A group invite stored in a public field (data from before profile_invites) is never shown
  // here: it belongs behind the gated "Join ...'s group" section, see lib/profile-invites.ts.
  const pushLink = (type: string, raw: string | null, label: string, icon: React.ReactNode) => {
    const href = safeExternalUrl(raw);
    if (href && !invitePlatformOf(href)) teacherLinks.push({ type, href, label, icon });
  };
  pushLink("website", teacher.website, getLinkLabel("website"), <Globe className="h-4 w-4" />);
  pushLink("facebook", teacher.facebook, getLinkLabel("facebook"), <Facebook className="h-4 w-4" />);
  pushLink("instagram", teacher.instagram?.replace(/^@/, "https://instagram.com/") ?? null, getLinkLabel("instagram"), <Instagram className="h-4 w-4" />);
  pushLink("youtube", teacher.youtube, getLinkLabel("youtube"), <Youtube className="h-4 w-4" />);
  pushLink("telegram", teacher.telegram && !teacher.telegram.startsWith("http") ? `https://t.me/${teacher.telegram.replace(/^@/, "")}` : teacher.telegram, getLinkLabel("telegram"), <Send className="h-4 w-4" />);
  pushLink("newsletter", teacher.newsletter, getLinkLabel("newsletter"), <MessageSquare className="h-4 w-4" />);
  // Extra links (profiles.links): a second account of the same kind, or a link with no column.
  const extraLinkIcons: Record<string, React.ReactNode> = {
    instagram: <Instagram className="h-4 w-4" />,
    facebook: <Facebook className="h-4 w-4" />,
    youtube: <Youtube className="h-4 w-4" />,
    telegram: <Send className="h-4 w-4" />,
    website: <Globe className="h-4 w-4" />,
  };
  for (const item of readProfileLinks(teacher.links)) {
    pushLink(item.type, item.url, profileLinkLabel(item), extraLinkIcons[item.type] ?? <ExternalLink className="h-4 w-4" />);
  }
  teacherLinks.sort((a, b) => linkSortKey(a.type) - linkSortKey(b.type));

  const approvedImage = teacher.image_status === "approved" ? teacher.image_url : null;
  const sameAs = teacherLinks
    .filter((row) => ["facebook", "instagram", "youtube", "telegram"].includes(row.type))
    .map((row) => row.href);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: teacher.name,
    image: approvedImage ?? undefined,
    description: teacher.bio ?? undefined,
    url: `${SITE_URL}/teachers/${teacher.slug}`,
    sameAs: sameAs.length > 0 ? sameAs : undefined,
    address:
      teacher.city || teacher.country
        ? {
            "@type": "PostalAddress",
            addressLocality: teacher.city ?? undefined,
            addressCountry: teacher.country ?? undefined,
          }
        : undefined,
  };

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-8 text-slate-900 sm:px-8 lg:px-10">
      <script
        type="application/ld+json"
        // teacher.bio/name are profile-owner-controlled free text — escape "<" so a
        // value containing "</script>" can't break out of this tag (same pattern as
        // the event page's JSON-LD).
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        <EntityBreadcrumb
          country={countryLink}
          currentLabel={teacher.name}
          currentUrl={`${SITE_URL}/teachers/${teacher.slug}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <BackButton />
            <FollowButton target={{ kind: "profile", id: teacher.id }} path={`/teachers/${teacher.slug}`} />
          </div>
          <ClaimCta teacher={teacher} />
        </div>
        <section className="overflow-hidden rounded-[2rem] border border-card-edge bg-card shadow-[0_25px_90px_rgba(105,73,22,0.12)]">
          <div className={`flex min-h-52 flex-col justify-end border-b border-(--color-sand-strong) ${GENERIC_ACCENT_GRADIENT} px-6 py-8 sm:px-8`}>
            <div className="max-w-3xl space-y-3">
              {/* Same grammar as the event header (2026-07-25): frosted practice pills first
                  (scope/modality), then the solid "identity" pill(s) — here the role, the teacher's
                  type-equivalent (what kind of profile this is). Lone CI is suppressed via
                  practicesToDisplay (same rule as events), so a plain CI teacher shows just the solid
                  role pill(s); only a distinctive practice (BMC, Axis) surfaces as a frosted pill. */}
              {practicesToDisplay(teacher.discipline).length ? (
                <div className="flex flex-wrap gap-2">
                  {practicesToDisplay(teacher.discipline).map((d) => (
                    <PracticeBadge key={d} discipline={d} />
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {derivedIsTeacher && <RoleBadge>Teacher</RoleBadge>}
                {derivedIsOrganizer && <RoleBadge>Organizer</RoleBadge>}
                {derivedIsMusician && <RoleBadge>Musician</RoleBadge>}
              </div>
              <h1 className="font-serif text-4xl leading-tight tracking-tight text-white sm:text-5xl">
                {teacher.name}
              </h1>
              <p className={`flex items-center gap-2 text-white/90 ${teacher.city || teacher.country || teacher.is_nomadic ? "" : "invisible"}`}>
                {teacher.is_nomadic ? (
                  <>
                    <Globe className="h-4 w-4 shrink-0 text-white/70" />
                    <span>Nomadic</span>
                  </>
                ) : (
                  <>
                    <MapPin className="h-4 w-4 shrink-0 text-white/70" />
                    {teacher.country ? (
                      <span className="leading-none" title={getCountryLabel(teacher.country)}>
                        {getCountryFlag(teacher.country)}
                      </span>
                    ) : null}
                    <span>
                      {teacher.city}{teacher.city && teacher.country ? ", " : ""}{teacher.country ? getCountryLabel(teacher.country) : ""}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="grid gap-8 px-6 py-8 sm:px-8 lg:grid-cols-[1.4fr_0.8fr]">
            <div className="space-y-8">
              {teacher.image_url && teacher.image_status === "approved" && (
                <EntityImage src={teacher.image_url} alt={teacher.name} credit={teacher.image_credit} />
              )}

              {teacher.bio ? (
                <section className="space-y-3">
                  <h2 className="font-serif text-2xl text-slate-950">About</h2>
                  <p className="whitespace-pre-line text-base leading-8 text-slate-700">
                    {teacher.bio}
                  </p>
                </section>
              ) : null}

              {associations.communities.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-serif text-2xl text-slate-950">Community</h2>
                  <div className="space-y-3">
                    {associations.communities.map((c) => (
                      <CommunitySpotlightCard key={c.slug} community={c} />
                    ))}
                  </div>
                </section>
              )}

              {associations.venues.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-serif text-2xl text-slate-950">Venue</h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {associations.venues.map((v) => (
                      <VenueCard key={v.slug} venue={v} roleLabel={v.role} />
                    ))}
                  </div>
                </section>
              )}

              <section className="space-y-6">
                <h2 className="font-serif text-2xl text-slate-950">Events</h2>

                <div className="space-y-8">
                  <div className="space-y-4">
                    <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500">
                      Upcoming Events
                    </h3>
                    {upcoming.length > 0 ? (
                      <div className="grid gap-4">
                        {collapseRecurringSeries(upcoming).map((event) => (
                          <EntityEventCard key={event.id} event={event} />
                        ))}
                      </div>
                    ) : (
                      <p className="italic text-slate-500">No upcoming events scheduled.</p>
                    )}
                  </div>

                  {past.length > 0 && (
                    <details className="group">
                      <summary className="cursor-pointer list-none space-y-4">
                        <div className="flex items-center justify-between border-t border-(--color-sand-strong) pt-6">
                          <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500">
                            Past Events ({past.length})
                          </h3>
                          <span className="text-sm font-medium text-violet-600 group-open:hidden">
                            Show past events
                          </span>
                          <span className="hidden text-sm font-medium text-violet-600 group-open:block">
                            Hide past events
                          </span>
                        </div>
                      </summary>
                      <div className="mt-4 grid gap-4">
                        {past.map((event) => (
                          <EntityEventCard key={event.id} event={event} />
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              </section>

              {ring.items.length > 0 && (
                <RingSection heading={ringHeading}>
                  <div className="divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-card">
                    {ring.items.map((t) => (
                      <CompactTeacherRow key={t.slug} teacher={{ ...t, bio: null }} />
                    ))}
                  </div>
                </RingSection>
              )}
            </div>

            <aside className="space-y-6">
              {/* Pre-existing bug found while verifying I-165 F3: this section was gated on
                  teacherLinks.length alone, so a teacher with a contact address but no social
                  links got no "Show email" button at all and no way to be contacted. The old
                  public_email check sat inside the same wrapper, so this predates F3. The venues
                  page already handles the equivalent case correctly. */}
              {(teacherLinks.length > 0 || teacher.has_email || teacher.has_phone_contacts) && (
                <section className="rounded-[1.75rem] border border-(--color-sand-strong) bg-(--color-mist) p-6">
                  <h2 className="font-serif text-2xl text-slate-950">Links</h2>
                  <div className="mt-4 flex flex-col gap-3">
                    {teacherLinks.map((row, i) => (
                      <SocialLink key={i} href={row.href} icon={row.icon} label={row.label} />
                    ))}
                    {teacher.has_email && (
                      <RevealEmail entityType="profile" entityId={teacher.id} />
                    )}
                    {teacher.has_phone_contacts && (
                      <RevealPhoneContacts entityType="profile" entityId={teacher.id} />
                    )}
                  </div>
                </section>
              )}

              {Object.keys(invitePlatforms).length > 0 && (
                <section id="invite" className="scroll-mt-6 rounded-[1.75rem] border border-(--color-pine)/20 bg-(--color-pine)/5 p-6">
                  <h2 className="font-serif text-xl text-slate-950">Join {teacher.name}&apos;s group</h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Invite links to chat groups are shared here after a quick verification to reduce spam.
                  </p>
                  <div className="mt-4">
                    <InviteButtons entity={{ kind: "profile", id: teacher.id }} platforms={invitePlatforms} />
                  </div>
                </section>
              )}

              {/* Professional Background (year_starting_practice, year_starting_teaching, significant_teachers) — hidden for now; re-enable when data is more complete */}
            </aside>
          </div>
        </section>
        <div className="text-center text-sm text-slate-400">
          <ReportButton
            entity_type="profile"
            entity_id={teacher.id}
            entity_title={teacher.name}
            entity_slug={teacher.slug}
          />
        </div>
      </div>
    </main>
  );
}

// Three states (not two) — mirrors submit_profile_claim's own rules so the UI never
// lets someone hit the RPC's "already pending" rejection. At the top since 2026-11-04 (Eric:
// teachers couldn't find the claim link at the bottom of the page), in the Back button's row
// rather than the hero band, which stays the same on every page. The second button is for a
// teacher who lands here but isn't this person.
function ClaimCta({ teacher }: { teacher: { id: string; user_id: string | null; claim_pending_user_id: string | null } }) {
  if (teacher.user_id) {
    return null;
  }
  if (teacher.claim_pending_user_id) {
    return <p className="ml-auto text-sm text-slate-500">Claim pending review</p>;
  }
  // Straight to /dashboard/claim, not /auth?next=..., same as the event claim CTAs: the proxy
  // sends a signed-out visitor to /auth with this next anyway, but a direct /auth link gave
  // crawlers one noindex sign-in URL per unclaimed profile (973 in the 2026-12-07 Ahrefs crawl,
  // I-150), while /dashboard is disallowed in robots.ts.
  return (
    <div className="ml-auto flex flex-wrap justify-end gap-2">
      <Link
        href={`/dashboard/claim?profile=${teacher.id}`}
        className="rounded-full bg-tint px-4 py-1.5 text-sm font-semibold text-tint-ink transition hover:opacity-90"
      >
        This is me
      </Link>
      <Link
        href="/dashboard/new-profile"
        className="rounded-full border border-(--color-sand-strong) bg-card px-4 py-1.5 text-sm font-medium text-slate-700 transition hover:border-(--color-pine) hover:text-(--color-pine)"
      >
        Create your own profile
      </Link>
    </div>
  );
}

// Solid-white "identity" pill — the teacher's role is the type-equivalent (what kind of profile
// this is), so it gets the same solid treatment as the event header's type pill, distinguishing it
// from the frosted practice pills above it. Same sizing as PracticeBadge so all header pills match.
function RoleBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-card-edge bg-card/75 px-3 py-1 text-xs font-bold uppercase tracking-wider text-(--color-pine)">
      {children}
    </span>
  );
}
