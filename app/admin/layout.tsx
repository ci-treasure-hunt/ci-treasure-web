import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminCounts, type ReviewQueue } from "@/lib/admin-counts";
import { getAdminUser } from "@/lib/admin-auth";
import { createClient } from "@/lib/supabase/server";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

function NavBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-[10px] font-bold text-amber-900">
      {count > 9 ? "9+" : count}
    </span>
  );
}

// One chip per review queue, named by what it reviews, count inline. Empty queues stay visible
// but muted, so the row keeps its shape and each queue is always one click away. Reorganized
// 2026-10-15: the old single row mixed content sections with queues ("Pending", "Claims",
// "Photos", "Profiles") without saying which entity each was about.
function ReviewChip({ href, label, count }: ReviewQueue) {
  const active = count !== 0;
  return (
    <Link
      href={href}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
        active
          ? "border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-500"
          : "border-(--color-sand-strong) text-slate-400 hover:border-(--color-pine) hover:text-(--color-pine)"
      }`}
    >
      {label}
      <span className={`rounded-full px-1.5 text-[11px] ${active ? "bg-amber-200 text-amber-900" : "bg-slate-100 text-slate-400"}`}>
        {count ?? "?"}
      </span>
    </Link>
  );
}

const SECTIONS = [
  { href: "/admin/events", label: "Events" },
  { href: "/admin/profiles", label: "Profiles" },
  { href: "/admin/communities", label: "Communities" },
  { href: "/admin/venues", label: "Venues" },
  { href: "/admin/events/queue", label: "Publish queue" },
  { href: "/admin/series", label: "Series" },
  { href: "/admin/country-alerts", label: "Country alerts" },
  { href: "/admin/clicks", label: "Link clicks" },
];

const navLinkClass =
  "relative shrink-0 rounded-full border border-(--color-sand-strong) px-4 py-2 hover:border-(--color-pine) hover:text-(--color-pine)";

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const adminUser = await getAdminUser();
  const { queues, pendingSeries } = adminUser ? await getAdminCounts() : { queues: [], pendingSeries: 0 };
  const waiting = queues.reduce((sum, q) => sum + (q.count ?? 0), 0);

  return (
    // 16px fields on a phone: Safari zooms into anything smaller when it is tapped. contain-paint:
    // Safari lets the text of a long option widen the page.
    <main className="min-h-screen bg-(--color-mist) px-3 py-4 text-slate-900 max-sm:[&_input]:text-base max-sm:[&_select]:text-base max-sm:[&_select]:contain-paint max-sm:[&_textarea]:text-base sm:px-8 sm:py-6 lg:px-10">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 sm:gap-6">
        {/* On a phone the header is one row that scrolls sideways: it sits above every page, and the
            start page ("To do") already lists what waits. */}
        <header className="flex flex-col gap-4 rounded-3xl border border-card-edge bg-card/85 p-2 shadow-[0_18px_55px_rgba(106,75,25,0.08)] sm:rounded-[1.75rem] sm:p-5">
          <div className={`items-center justify-between gap-4 ${adminUser ? "hidden sm:flex" : "flex p-2 sm:p-0"}`}>
            <Link href="/admin" className="block">
              <span className="block text-sm font-semibold uppercase tracking-[0.28em] text-(--color-pine)">Admin</span>
              <span className="mt-1 block font-serif text-3xl text-slate-950">CI Treasure Hunt</span>
            </Link>
          </div>
          {adminUser ? (
            <>
              <nav
                aria-label="Manage"
                className="flex gap-2 overflow-x-auto p-1 text-sm font-medium text-slate-700 sm:flex-wrap sm:gap-3 sm:overflow-visible sm:p-0"
              >
                <Link href="/admin" className={navLinkClass}>
                  To do{waiting ? <span className="ml-1.5 font-semibold text-amber-700">{waiting}</span> : null}
                </Link>
                {SECTIONS.map((s) => (
                  <Link key={s.href} href={s.href} className={navLinkClass}>
                    {s.label}
                    {s.href === "/admin/series" ? <NavBadge count={pendingSeries} /> : null}
                  </Link>
                ))}
                <form action={signOut} className="shrink-0">
                  <button type="submit" className={navLinkClass}>
                    Sign out
                  </button>
                </form>
              </nav>
              <nav
                aria-label="To review"
                className="hidden flex-wrap items-center gap-2 border-t border-(--color-sand-strong) pt-4 sm:flex"
              >
                <span className="mr-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">To review</span>
                {queues.map((q) => (
                  <ReviewChip key={q.label} {...q} />
                ))}
              </nav>
            </>
          ) : null}
        </header>
        {children}
      </div>
    </main>
  );
}
