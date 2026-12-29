import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { allowedClientLabel, redirectHost } from "@/lib/oauth-clients";
import { createClient } from "@/lib/supabase/server";
import { decideAuthorization } from "./actions";

// I-141 Stage B0: the consent step of Supabase Auth's OAuth server (Dashboard > Authentication >
// OAuth Server > Authorization Path = /oauth/consent). Supabase sends the person here with an
// authorization_id after an AI assistant asked to connect to their account.

export const metadata: Metadata = {
  title: "Connect an AI assistant",
  robots: { index: false, follow: false },
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-(--color-mist) px-5 py-10 text-slate-900 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-2xl rounded-[1.75rem] border border-card-edge bg-card/90 p-8 shadow-[0_18px_55px_rgba(106,75,25,0.08)]">
        <p className="text-sm font-semibold uppercase tracking-[0.28em] text-(--color-pine)">Connect</p>
        {children}
      </div>
    </main>
  );
}

export default async function ConsentPage({
  searchParams,
}: {
  searchParams?: Promise<{ authorization_id?: string; failed?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const authorizationId = params.authorization_id ?? "";
  if (!authorizationId) {
    return (
      <Shell>
        <h1 className="mt-3 font-serif text-3xl text-slate-950">Nothing to approve</h1>
        <p className="mt-4 text-base leading-7 text-slate-700">
          This page opens when an AI assistant asks to connect to your CI Treasure Hunt account. Start
          from the assistant and try again.
        </p>
      </Shell>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/auth?next=${encodeURIComponent(`/oauth/consent?authorization_id=${authorizationId}`)}`);
  }

  const { data: details, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error || !details) {
    return (
      <Shell>
        <h1 className="mt-3 font-serif text-3xl text-slate-950">This request has expired</h1>
        <p className="mt-4 text-base leading-7 text-slate-700">
          Connection requests are only valid for a few minutes. Go back to your assistant and connect
          again.
        </p>
      </Shell>
    );
  }

  // Already approved earlier for this app: Supabase hands back the finished redirect.
  if (!("redirect_uri" in details)) {
    redirect(details.redirect_url);
  }

  const label = allowedClientLabel(details.redirect_uri);
  const host = redirectHost(details.redirect_uri);

  if (!label) {
    return (
      <Shell>
        <h1 className="mt-3 font-serif text-3xl text-slate-950">This app can&apos;t connect yet</h1>
        <p className="mt-4 text-base leading-7 text-slate-700">
          &ldquo;{details.client.name || "An unnamed app"}&rdquo; asked to connect to your account and
          would be sent back to <strong>{host}</strong>, which is not on our list of supported
          assistants. If you use this assistant and want it to work, email{" "}
          <a className="text-(--color-pine) underline" href="mailto:hello@citreasurehunt.com">
            hello@citreasurehunt.com
          </a>{" "}
          with its name and the address above.
        </p>
        <form action={decideAuthorization} className="mt-8">
          <input type="hidden" name="authorization_id" value={authorizationId} />
          <button
            type="submit"
            name="decision"
            value="deny"
            className="rounded-full border border-(--color-sand-strong) px-6 py-3 text-sm font-semibold text-slate-700"
          >
            Go back
          </button>
        </form>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="mt-3 font-serif text-3xl text-slate-950">Connect {label} to your account?</h1>
      <p className="mt-4 text-base leading-7 text-slate-700">
        You are signed in as <strong>{user.email}</strong>. {label} asked to use CI Treasure Hunt on
        your behalf. It will be able to:
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-base leading-7 text-slate-700">
        <li>see which account it is connected to (your email and profile name)</li>
        <li>send events for review in your name. Nothing it sends goes live until we have checked it.</li>
      </ul>
      <p className="mt-4 text-sm leading-6 text-slate-500">
        After you approve, you return to {host}. You can disconnect any time in the assistant&apos;s
        connector settings.
      </p>
      {params.failed ? <p className="mt-4 text-sm text-rose-700">That didn&apos;t go through. Please try again.</p> : null}
      <form action={decideAuthorization} className="mt-8 flex flex-wrap gap-3">
        <input type="hidden" name="authorization_id" value={authorizationId} />
        <button
          type="submit"
          name="decision"
          value="approve"
          className="rounded-full bg-(--color-pine-solid) px-6 py-3 text-sm font-semibold text-white"
        >
          Allow
        </button>
        <button
          type="submit"
          name="decision"
          value="deny"
          className="rounded-full border border-(--color-sand-strong) px-6 py-3 text-sm font-semibold text-slate-700"
        >
          Deny
        </button>
      </form>
    </Shell>
  );
}
