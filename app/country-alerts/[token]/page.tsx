import type { Metadata } from "next";
import Link from "next/link";

import { findCountryAlert } from "@/lib/country-alerts";

import { confirmAlert, stopAlert } from "../actions";

// I-195 C2: where the links in the country alert emails land, to confirm and to unsubscribe.
// Opening the page changes nothing (mail scanners open links); only the buttons act.
export const metadata: Metadata = {
  title: "Country alerts — CI Treasure Hunt",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

const primary = "w-full rounded-full bg-(--color-pine-solid) px-5 py-3 text-sm font-semibold text-white hover:opacity-90 sm:w-auto";
const secondary =
  "w-full rounded-full border border-(--color-sand-strong) px-5 py-3 text-sm font-medium text-slate-700 hover:border-(--color-pine) sm:w-auto";

export default async function CountryAlertPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const alert = await findCountryAlert(token);

  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 text-slate-900 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-card p-6 shadow-sm">
        {!alert ? (
          <>
            <h1 className="font-serif text-3xl tracking-tight text-slate-950">This link no longer works</h1>
            <p className="mt-3 text-base text-slate-700">
              Either these emails were already stopped, or the signup was not confirmed within seven days. You can
              sign up again on the{" "}
              <Link href="/countries" className="font-medium text-(--color-pine) hover:underline">
                country page
              </Link>
              .
            </p>
          </>
        ) : alert.confirmed ? (
          <>
            <h1 className="font-serif text-3xl tracking-tight text-slate-950">You are on the list</h1>
            <p className="mt-3 text-base text-slate-700">
              We email {alert.email} when a new Contact Improvisation event is listed in {alert.countryLabel}, at most
              once a week.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link href={`/${alert.countrySlug}`} className={`${primary} text-center`}>
                Contact Improvisation in {alert.countryLabel}
              </Link>
              <form action={stopAlert}>
                <input type="hidden" name="token" value={token} />
                <button type="submit" className={secondary}>
                  Stop these emails
                </button>
              </form>
            </div>
          </>
        ) : (
          <>
            <h1 className="font-serif text-3xl tracking-tight text-slate-950">One click left</h1>
            <p className="mt-3 text-base text-slate-700">
              Shall we email {alert.email} when a new Contact Improvisation event is listed in {alert.countryLabel}? At
              most once a week, and every email has a link to stop.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <form action={confirmAlert}>
                <input type="hidden" name="token" value={token} />
                <button type="submit" className={primary}>
                  Yes, email me
                </button>
              </form>
              <form action={stopAlert}>
                <input type="hidden" name="token" value={token} />
                <button type="submit" className={secondary}>
                  No, delete my address
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
