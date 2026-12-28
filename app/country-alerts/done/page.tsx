import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Country alerts stopped — CI Treasure Hunt",
  robots: { index: false, follow: false },
};

export default function CountryAlertDonePage() {
  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 text-slate-900 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="font-serif text-3xl tracking-tight text-slate-950">Done, you will not hear from us again</h1>
        <p className="mt-3 text-base text-slate-700">
          Your address was deleted from this country&apos;s list. The newsletter and other countries are separate and
          stay as they were.
        </p>
        <Link href="/countries" className="mt-6 inline-block text-sm font-medium text-(--color-pine) hover:underline">
          All countries →
        </Link>
      </div>
    </main>
  );
}
