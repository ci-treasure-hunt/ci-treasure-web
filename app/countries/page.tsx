import { Metadata } from "next";

import { CountriesBrowser } from "@/components/countries-browser";
import { MissingCountryForm } from "@/components/country-alert-form";
import { CountriesMap } from "@/components/countries-map";
import { COUNTRIES } from "@/lib/countries";
import { countryAlertsEnabled, isRequestableCountry } from "@/lib/country-alerts";
import { getCountryIndex } from "@/lib/country-index";
import { getCountryLabel, getCountryLabelWithArticle } from "@/lib/event-display";
import { SITE_URL, SITE_OG_IMAGE } from "@/lib/site";

const TITLE = "Contact Improvisation Around the World";
const DESCRIPTION =
  "Contact Improvisation country by country: how the practice took root in each place, and the communities, teachers, events, and venues to find there today.";

export const metadata: Metadata = {
  // Brand suffix matches the site's dominant convention (/teachers, /newsletter, /imprint, and
  // every country page all append it) — /venues and /communities are the two outliers, not the rule.
  title: `${TITLE} — CI Treasure Hunt`,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/countries` },
  // Explicit block, not inherited — see /venues' own comment on this: Next.js doesn't deep-merge
  // nested metadata keys, so skipping this points og:url at the homepage instead of this page.
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/countries`,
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

// I-172: 24h, raised from 1h. Safe only because the webhook now derives and invalidates this
// path on events/profiles/venues/communities writes (see revalidateCountryFor there) — before
// that, this timer was the only way a country page learned about a new event, so it had to stay
// short and paid for it on every crawl.
export const revalidate = 86400;

export default async function CountryGuidesPage() {
  const countries = await getCountryIndex(new Date().toISOString().slice(0, 10));
  const pageCount = countries.filter((c) => c.hasPage).length;
  const withPage = new Set(countries.filter((c) => c.hasPage).map((c) => c.iso));
  const missing = COUNTRIES.filter((c) => !withPage.has(c.code) && isRequestableCountry(c.code))
    .map((c) => ({ iso: c.code, label: getCountryLabel(c.code), labelInText: getCountryLabelWithArticle(c.code) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Countries", item: `${SITE_URL}/countries` },
    ],
  };

  return (
    <main className="min-h-screen bg-(--color-mist) text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }}
      />
      <section className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-5 py-8 sm:px-8 lg:px-10">
        {/* Hero — same shape as the homepage's (accent rule + text, photo floated right at a
            fixed size). Deliberately not a new hero treatment: this page sits one click from the
            homepage and should read as the same site. */}
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="border-l-4 border-(--color-pine) py-1 pl-5">
            <h1 className="font-serif text-4xl tracking-tight text-slate-950 sm:text-5xl">
              Contact Improvisation Around the World
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
              Contact Improvisation is a small, scattered, wonderfully international practice, and
              it isn&apos;t always easy to know where to look, whether you&apos;re landing
              somewhere new or getting to know the scene where you already live. Each country page
              tells how CI took root there and brings together the communities and teachers
              we&apos;ve found and what&apos;s coming up.
            </p>
            <p className="mt-3 text-base text-slate-500">
              {pageCount} country pages so far, with more on the way, and listings in{" "}
              {countries.length} countries.
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/ci-hero.jpg"
            alt="Contact Improvisation dancers"
            fetchPriority="high"
            className="h-52 w-full rounded-2xl object-cover shadow-lg lg:h-52 lg:w-72 xl:h-64 xl:w-96"
          />
        </div>

        {countries.length === 0 ? (
          <p className="text-slate-500">No country guides published yet.</p>
        ) : (
          <>
            <div>
              <CountriesMap countries={countries} />
              <p className="mt-2 text-xs text-slate-500">
                The bigger the dot, the more we have listed. Purple: country page. Gray: listings only.
              </p>
            </div>
            <CountriesBrowser countries={countries} canRequest={countryAlertsEnabled()} />
          </>
        )}

        {countryAlertsEnabled() && (
          <div id="missing-country" className="scroll-mt-24">
            <MissingCountryForm choices={missing} />
          </div>
        )}

        {/* Ambassador CTA — same card idiom as the per-country ambassador box on
            app/[slug]/page.tsx (accent left border on the pale sand background), so the ask reads
            as the same standing invitation rather than a different offer. */}
        <div className="flex flex-col gap-6 rounded-2xl border border-(--color-sand-strong) border-l-4 border-l-(--color-pine) bg-(--color-sand) p-6 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
          <div className="max-w-3xl">
            <h2 className="mb-2 font-serif text-xl text-slate-950">Help us cover your country</h2>
            <p className="text-base leading-7 text-slate-700">
              This list keeps growing. If your country isn&apos;t here yet, or you know its scene
              better than we do, we&apos;d love the help. Every country page has an open Ambassador
              spot for someone willing to keep it accurate as things change.
            </p>
          </div>
          <a
            href="mailto:hello@citreasurehunt.com"
            className="inline-block shrink-0 self-start rounded-lg bg-(--color-pine-solid) px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 lg:self-auto"
          >
            Get in touch →
          </a>
        </div>
      </section>
    </main>
  );
}
