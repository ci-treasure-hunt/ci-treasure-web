"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

import { InstallToHomeScreen } from "@/components/install-to-home-screen";
import { createClient } from "@/lib/supabase/client";
import { isCurrentUserAdmin } from "@/lib/admin-check-action";


const NAV_LINKS = [
  { label: "Events", href: "/", external: false },
  { label: "Communities", href: "/communities", external: false },
  { label: "Teachers", href: "/teachers", external: false, isNew: true },
  { label: "Venues", href: "/venues", external: false },
  { label: "Newsletter", href: "/newsletter", external: false },
];

// I-156, decided 2026-08-30: a grouped dropdown once there were three real destinations sharing
// one job ("learn about the project / explore beyond events"), rather than more flat nav items.
// Guides (I-148) added 2026-09-01, as the note above anticipated. Alphabetical, decided with Jan:
// this menu is opened by people already on the site, and for them About and FAQ are the higher
// intent ("who runs this", "how do I get my event listed"). The guides earn their traffic from
// search, where a reader lands on /guides/<slug> directly and never sees this menu, so ranking
// them first here optimizes for an audience that is not using it. Alphabetical also settles the
// order for good rather than reopening it every time an entry is added.
const EXPLORE_LINKS = [
  { label: "About", href: "/about" },
  { label: "Countries", href: "/countries" },
  { label: "FAQ", href: "/faq" },
  { label: "Guides", href: "/guides" },
  // I-191: online programs, off the map and the homepage.
  { label: "Online", href: "/online" },
];

// Small "New" pill for recently-added nav items — remove the isNew flag above once it's
// been live long enough that regulars have noticed (a few weeks is plenty).
function NewBadge() {
  return (
    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-sans text-[9px] font-bold tracking-widest text-amber-700 uppercase">
      New
    </span>
  );
}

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
          <span className="hidden rounded-full bg-(--color-pine)/10 px-2 py-0.5 font-sans min-[400px]:inline text-[10px] font-bold tracking-widest uppercase text-(--color-pine)">
            Alpha
          </span>
        </Link>

        {/* Desktop nav */}
        <div className="hidden items-center gap-4 lg:flex xl:gap-6">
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
                  {link.label}
                  {link.isNew && <NewBadge />}
                </a>
              ) : (
                <Link
                  key={link.label}
                  href={link.href}
                  className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
                >
                  {link.label}
                  {link.isNew && <NewBadge />}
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
                    className="rounded-lg px-3 py-1.5 transition hover:bg-(--color-pine)/10 hover:text-(--color-pine)"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            </details>
          </nav>
          <Link
            href={ADD_EVENT_HREF}
            className="rounded-full bg-(--color-pine) px-4 py-1.5 text-sm font-semibold whitespace-nowrap text-white transition hover:opacity-90"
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
        </div>

        {/* Mobile: the add button stays visible next to the hamburger, not hidden in the menu */}
        <div className="flex items-center gap-1 lg:hidden">
          <Link
            href={ADD_EVENT_HREF}
            className="rounded-full bg-(--color-pine) px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-white transition hover:opacity-90"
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
                {link.isNew && <NewBadge />}
              </a>
            ) : (
              <Link
                key={link.label}
                href={link.href}
                className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
                onClick={() => setOpen(false)}
              >
                {link.label}
                {link.isNew && <NewBadge />}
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
        </nav>
      )}
    </header>
  );
}
