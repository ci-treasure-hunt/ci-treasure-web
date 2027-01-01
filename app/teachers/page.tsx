import { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Globe, MapPin } from "lucide-react";
import { SITE_URL, SITE_OG_IMAGE } from "@/lib/site";
import { getListedPeople } from "@/lib/teachers";
import { getCountryLabel } from "@/lib/event-display";
import { EntityIndex } from "@/components/entity-index";
import { TeachersClient } from "./teachers-client";
import { HeroAddButton } from "@/components/hero-add-button";

const TITLE = "Contact Improvisation Teachers Worldwide";
const DESCRIPTION =
  "Browse Contact Improvisation teachers, organizers and musicians worldwide. Filter by country or continent, and find who teaches the events near you.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/teachers` },
  // Previously had no page-specific metadata at all, so it inherited the homepage's title/OG
  // wholesale (Next.js doesn't deep-merge nested metadata keys) — same bug already fixed on
  // /venues and /communities (I-150).
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/teachers`,
    siteName: "CI Treasure Hunt",
    type: "website",
    images: [{ url: SITE_OG_IMAGE, width: 1280, height: 1024, type: "image/jpeg" }],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [SITE_OG_IMAGE],
  },
};

// I-172: 24h, not 1h. This route is invalidated on write by the Supabase revalidate webhook
// (app/api/revalidate/route.ts), so the timer is only a backstop, not the freshness mechanism.
// At 1h every crawler sweep regenerated it; crawlers outnumber human pageviews here by roughly
// an order of magnitude, and that regeneration is what consumed the ISR Write quota.
export const revalidate = 86400;

export default async function TeachersPage() {
  // One source of truth for both blocks below. The crawlable index used to run its own query
  // filtered on profiles.show_in_list, which is the flag getListedPeople() was written to stop
  // depending on: it was populated by a one-off bulk UPDATE on 2026-07-10 and nothing has
  // maintained it since. So the derived fix reached the browsable list and not the index, and
  // the index quietly omitted hundreds of people the list showed (I-074, fixed 2026-09-19).
  // Newly relevant because organizer-suggested profiles default to show_in_list = false, so
  // every teacher approved through that flow would have been missing from the index for good.
  const people = await getListedPeople();

  // Country options for the filter, built from who is actually listed rather than a static list,
  // so a country with nobody in it never appears as a dead option.
  const countryOptions = Array.from(new Set(people.map((p) => p.country).filter(Boolean) as string[]))
    .map((iso) => ({ value: iso, label: getCountryLabel(iso) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  // I-197: the header counts the CI directory; teachers of other practices are behind the filter.
  const ciPeople = people.filter((p) => p.inCiList);
  const countryCount = new Set(ciPeople.map((p) => p.country).filter(Boolean)).size;

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-7xl">
        {/* Rendered server-side, outside the Suspense boundary below, so crawlers that don't
            execute client JS still see the H1 and page content — see I-150 (Ahrefs H1 finding).
            Same header shape as /venues and /communities. */}
        <header className="mb-8">
          <h1 className="mb-3 font-serif text-3xl text-slate-900 md:text-5xl">
            Contact Improvisation Teachers Worldwide
          </h1>
          <p className="mb-6 max-w-2xl text-lg text-slate-600">
            Browse Contact Improvisation teachers, organizers and musicians around the world, most
            linked to the events they are part of. Teachers of related practices, such as dance
            improvisation, Authentic Movement, butoh and Axis Syllabus, are listed too:{" "}
            <Link href="/teachers?discipline=all" className="font-medium text-(--color-pine) hover:underline">
              show all practices
            </Link>
            .
          </p>
          <div className="mb-6">
            <HeroAddButton href="/dashboard/new-profile" label="Add yourself" />
          </div>
          <div className="flex justify-start gap-8 text-sm font-medium text-slate-700">
            <span className="flex items-center gap-2">
              <Globe className="size-4 text-(--color-pine)" />
              {ciPeople.length} teachers, organizers and musicians
            </span>
            <span className="flex items-center gap-2">
              <MapPin className="size-4 text-slate-400" />
              {countryCount} countries
            </span>
          </div>
          <p className="mt-4 max-w-3xl text-sm leading-6 text-slate-500">
            Already listed here?{" "}
            <Link href="/dashboard/claim" className="font-medium text-(--color-pine) underline">
              Claim your profile
            </Link>{" "}
            to edit your bio, photo and links.
          </p>
        </header>

        {/* Suspense is required because TeachersClient calls useSearchParams(), not for data
            loading — same constraint as /venues and /communities. The EntityIndex block below sits
            outside it deliberately: the filtered list is client-rendered, so it is the server-side
            markup crawlers actually see (I-150). */}
        <Suspense fallback={<div className="min-h-screen" />}>
          <TeachersClient people={people} countries={countryOptions} />
        </Suspense>

        <EntityIndex
          basePath="/teachers"
          label="teachers"
          items={people.map((p) => ({
            slug: p.slug,
            name: p.name,
            // Already resolved server-side by getListedPeople; see ListedPerson.countryLabel for
            // why it is never recomputed from the ISO code at this layer.
            country: p.countryLabel,
          }))}
        />
      </div>
    </main>
  );
}
