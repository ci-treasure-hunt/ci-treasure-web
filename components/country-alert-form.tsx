"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import Link from "next/link";
import { useState, useTransition } from "react";

import { signUpForCountryAlert, type CountryAlertFormResult } from "@/app/country-alerts/actions";

const ERRORS: Record<Exclude<CountryAlertFormResult, "pending">, string> = {
  invalid: "That does not look like an email address. Please check it and try again.",
  challenge_failed: "The spam check did not go through. Please try again.",
  rate_limited: "Too many signups from this connection today. Please try again tomorrow.",
  error: "Something went wrong on our side. Please try again later, or email hello@citreasurehunt.com.",
};

type CountryChoice = { iso: string; label: string; labelInText: string };

// I-195 C2: shown on the country pages picked in lib/country-alerts.ts (app/[slug]/page.tsx).
export function CountryAlertForm({ iso, country }: { iso: string; country: string }) {
  return <AlertForm iso={iso} country={country} />;
}

// The same signup on /countries, for any country that has no page yet.
export function MissingCountryForm({ choices }: { choices: CountryChoice[] }) {
  const [iso, setIso] = useState("");
  const choice = choices.find((c) => c.iso === iso);
  return <AlertForm iso={iso} country={choice?.labelInText ?? ""} picker={{ choices, onPick: setIso }} />;
}

function AlertForm({
  iso,
  country,
  picker,
}: {
  iso: string;
  country: string;
  picker?: { choices: CountryChoice[]; onPick: (iso: string) => void };
}) {
  const siteKey = process.env.NEXT_PUBLIC_CF_TURNSTILE_SITE_KEY;
  const [email, setEmail] = useState("");
  const [newsletter, setNewsletter] = useState(false);
  // The spam check contacts Cloudflare, so it loads only once someone starts using the form.
  const [started, setStarted] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [result, setResult] = useState<CountryAlertFormResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !iso) return;
    startTransition(async () => {
      const res = await signUpForCountryAlert({ email, iso, newsletter, token }).catch(() => "error" as const);
      setResult(res);
      // A Turnstile token is single-use; get a fresh one for the next attempt.
      setToken(null);
      setWidgetKey((k) => k + 1);
    });
  }

  return (
    <div className="rounded-xl border border-(--color-sand-strong) border-l-4 border-l-(--color-pine) bg-white p-5">
      <h2 className="font-serif text-xl text-slate-900">{picker ? "Your country is missing?" : `Hear about new events in ${country}`}</h2>
      {result === "pending" ? (
        <p role="status" className="mt-2 text-base leading-7 text-emerald-800">
          Almost done! We sent you an email. Open the link in it and press the button to confirm. If it is not there in a few minutes,
          check your spam folder. If you had already confirmed for {country}, you are all set and no new email comes.
          {newsletter ? " The newsletter sends its own confirmation email." : ""}
        </p>
      ) : (
        <form onSubmit={submit} onFocus={() => setStarted(true)} className="mt-2">
          <p className="text-sm leading-6 text-slate-700">
            {picker
              ? "Choose the country and leave your email. We will tell you when a Contact Improvisation event is listed there, and your request shows us which country page to write next. "
              : "Leave your email and we will tell you when a new Contact Improvisation event is listed. "}
            At most one email a week, and you can stop any time.
          </p>
          {picker ? (
            <select
              required
              aria-label="Country"
              value={iso}
              onChange={(e) => picker.onPick(e.target.value)}
              className="mt-4 w-full rounded-2xl border border-(--color-sand-strong) bg-white px-4 py-3 text-base text-slate-950 outline-none transition focus:border-(--color-pine) sm:max-w-sm"
            >
              <option value="">Choose a country</option>
              {picker.choices.map((c) => (
                <option key={c.iso} value={c.iso}>
                  {c.label}
                </option>
              ))}
            </select>
          ) : null}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="email"
              required
              aria-label="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-2xl border border-(--color-sand-strong) bg-white px-4 py-3 text-base text-slate-950 outline-none transition focus:border-(--color-pine) sm:max-w-sm"
            />
            <button
              type="submit"
              disabled={pending || !token || !email || !iso}
              className="rounded-full bg-(--color-ink) px-5 py-3 text-sm font-semibold text-(--color-mist) disabled:opacity-50"
            >
              {pending ? "Sending…" : "Tell me"}
            </button>
          </div>
          <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={newsletter}
              onChange={(e) => setNewsletter(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-(--color-pine)"
            />
            Also sign me up to the CI Treasure Hunt newsletter
          </label>
          {started && siteKey ? (
            <div className="mt-3">
              <Turnstile key={widgetKey} siteKey={siteKey} onSuccess={setToken} onExpire={() => setToken(null)} options={{ theme: "light" }} />
            </div>
          ) : null}
          {result ? (
            <p role="alert" className="mt-3 text-sm text-rose-700">
              {ERRORS[result]}
            </p>
          ) : null}
          <p className="mt-3 text-xs text-slate-500">
            How we handle your address:{" "}
            <Link href="/privacy" className="underline">
              privacy policy
            </Link>
            , section 18.
          </p>
        </form>
      )}
    </div>
  );
}
