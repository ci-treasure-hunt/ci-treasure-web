"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

import { InstallToHomeScreen } from "@/components/install-to-home-screen";
import { ThemeToggle } from "@/components/theme-toggle";
import { createClient } from "@/lib/supabase/client";
import { isCurrentUserAdmin } from "@/lib/admin-check-action";


const NAV_LINKS = [
  { label: "Events", href: "/", external: false },
  { label: "Communities", href: "/communities", external: false },
  { label: "Teachers", href: "/teachers", external: false },
  { label: "Venues", href: "/venues", external: false },
  // Short on computers: the full name wraps there next to the other entries.
  { label: "Learn about CI", shortLabel: "Learn", href: "/guides", external: false },
  { label: "Newsletter", href: "/newsletter", external: false },
];

// I-156, decided 2026-08-30: a grouped dropdown once there were three real destinations sharing
// one job ("learn about the project / explore beyond events"), rather than more flat nav items.
// "Learn about CI" (/guides, I-148) moved from here to the top level on 2026-12-29, Jan's call: the
// texts are something we want people to find. The rest stays alphabetical.
const EXPLORE_LINKS = [
  { label: "About", href: "/about" },
  { label: "Countries", href: "/countries" },
  { label: "FAQ", href: "/faq" },
  { label: "Formats & Practices", href: "/formats" },
];

// I-192 stage 1 (2026-11-04): the one highlighted action in the header. Specific ("Add an
// event"), not a generic "+ Add": events are the submission that matters most, and communities,
// venues and teachers get their own buttons in the hero of their list pages. Until I-192 stage 3
// it leads to today's organizer flow (sign-in + own profile).
const ADD_EVENT_HREF = "/events/new";

// null = session check still in flight (renders a same-sized skeleton so the
// button never visibly swaps labels after paint, matching the recommendation
// discussed with Jan 2026-08-29 to avoid a "sign in" -> "dashboard" flash).
function useIsSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    const supabase = createClient();
    // getSession() reads the locally persisted session (no network round trip) —
    // getUser() would revalidate against Supabase and is worth the latency only
    // for actual security checks, not for painting a label.
    supabase.auth.getSession().then(({ data }) => setSignedIn(data.session != null));
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(session != null);
    });
    return () => subscription.subscription.unsubscribe();
  }, []);

  return signedIn;
}

// Admins get a direct "Admin" link next to Dashboard (2026-10-15), instead of going through
// /dashboard first. Only asked once someone is signed in, so anonymous visitors never call it.
function useIsAdmin(signedIn: boolean | null): boolean {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    if (!signedIn) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsAdmin(false);
      return;
    }
    let cancelled = false;
    isCurrentUserAdmin()
      .then((result) => {
        if (!cancelled) setIsAdmin(result);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  return isAdmin;
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const signedIn = useIsSignedIn();
  const isAdmin = useIsAdmin(signedIn);

  return (
    <header className="border-b border-(--color-sand-strong) bg-(--color-mist)/90 backdrop-blur">
      <InstallToHomeScreen />
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 py-4 min-[360px]:gap-4 min-[360px]:px-5 sm:px-8 lg:px-10">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 font-serif text-xl tracking-tight whitespace-nowrap min-[360px]:text-2xl text-slate-950"
          onClick={() => setOpen(false)}
        >
          CI Treasure Hunt
          <span className="hidden rounded-full bg-(--color-pine)/10 px-2 py-0.5 font-sans min-[400px]:inline lg:hidden xl:inline text-[10px] font-bold tracking-widest uppercase text-(--color-pine)">
            Alpha
          </span>
        </Link>

        {/* Desktop nav */}
        <div className="hidden items-center gap-3 lg:flex xl:gap-6">
          <nav className="flex items-center gap-3 text-sm xl:gap-5 font-medium text-slate-700">
            {NAV_LINKS.map((link) =>
              link.external ? (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
                >
                  {link.shortLabel ?? link.label}
                </a>
              ) : (
                <Link
                  key={link.label}
                  href={link.href}
                  className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
                >
                  {link.shortLabel ?? link.label}
                </Link>
              )
            )}
            <details className="group relative">
              <summary className="flex cursor-pointer list-none items-center gap-1 transition hover:text-(--color-pine) [&::-webkit-details-marker]:hidden">
                Explore
                <svg viewBox="0 0 10 6" className="size-2.5 fill-current transition group-open:rotate-180">
                  <path d="M0 0l5 6 5-6z" />
                </svg>
              </summary>
              <div className="absolute right-0 z-10 mt-2 flex min-w-32 flex-col gap-1 rounded-xl border border-(--color-sand-strong) bg-(--color-mist) p-2 shadow-lg">
                {EXPLORE_LINKS.map((link) => (
                  <Link
                    key={link.label}
                    href={link.href}
                    className="rounded-lg px-3 py-1.5 whitespace-nowrap transition hover:bg-(--color-pine)/10 hover:text-(--color-pine)"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            </details>
          </nav>
          <Link
            href={ADD_EVENT_HREF}
            className="rounded-full bg-(--color-pine-solid) px-4 py-1.5 text-sm font-semibold whitespace-nowrap text-white transition hover:opacity-90"
          >
            Add an event
          </Link>
          {signedIn === null ? (
            <span
              aria-hidden="true"
              className="inline-block h-7.5 w-23 animate-pulse rounded-full bg-(--color-sand-strong)/40"
            />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href={signedIn ? "/dashboard" : "/auth?next=/dashboard"}
                className="rounded-full border border-(--color-sand-strong) px-4 py-1.5 text-sm font-semibold whitespace-nowrap text-slate-700 transition hover:border-(--color-pine) hover:text-(--color-pine)"
              >
                {signedIn ? "Dashboard" : "Sign in"}
              </Link>
              {isAdmin ? (
                <Link
                  href="/admin"
                  className="rounded-full border border-(--color-sand-strong) px-4 py-1.5 text-sm font-semibold whitespace-nowrap text-slate-700 transition hover:border-(--color-pine) hover:text-(--color-pine)"
                >
                  Admin
                </Link>
              ) : null}
            </div>
          )}
          <ThemeToggle variant="icon" />
        </div>

        {/* Mobile: the add button stays visible next to the hamburger, not hidden in the menu */}
        <div className="flex items-center gap-1 lg:hidden">
          <Link
            href={ADD_EVENT_HREF}
            className="rounded-full bg-(--color-pine-solid) px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-white transition hover:opacity-90"
            onClick={() => setOpen(false)}
          >
            Add event
          </Link>
          <button
            className="p-2 text-slate-700 hover:text-(--color-pine)"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? "Close menu" : "Open menu"}
          >
            {open ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </div>

      {/* Mobile dropdown */}
      {open && (
        <nav className="lg:hidden border-t border-(--color-sand-strong) bg-(--color-mist) px-5 py-4 flex flex-col gap-4 text-base font-medium text-slate-700 items-end">
          {NAV_LINKS.map((link) =>
            link.external ? (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            ) : (
              <Link
                key={link.label}
                href={link.href}
                className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
                onClick={() => setOpen(false)}
              >
                {link.label}
              </Link>
            )
          )}
          {EXPLORE_LINKS.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
              onClick={() => setOpen(false)}
            >
              {link.label}
            </Link>
          ))}
          {signedIn !== null && (
            <Link
              href={signedIn ? "/dashboard" : "/auth?next=/dashboard"}
              className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
              onClick={() => setOpen(false)}
            >
              {signedIn ? "Dashboard" : "Sign in"}
            </Link>
          )}
          {isAdmin ? (
            <Link
              href="/admin"
              className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
              onClick={() => setOpen(false)}
            >
              Admin
            </Link>
          ) : null}
          <ThemeToggle variant="row" />
        </nav>
      )}
    </header>
  );
}
