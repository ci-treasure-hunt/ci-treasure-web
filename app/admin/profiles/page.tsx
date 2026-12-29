import Link from "next/link";

import { Pager } from "@/components/admin/pager";
import { requireAdminUser } from "@/lib/admin-auth";
import { matchesSearch } from "@/lib/admin-links";
import { paginate } from "@/lib/admin-paging";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

type AdminProfileRow = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  country: string | null;
  is_nomadic: boolean;
  visibility: string;
  user_id: string | null;
  is_teacher: boolean;
  is_organizer: boolean;
  is_musician: boolean;
  created_at: string;
};

const VIEWS = [
  { value: "all", label: "All, by name" },
  { value: "new", label: "Newest first" },
  { value: "claimed", label: "Managed by their owner" },
  { value: "hidden", label: "Not public" },
] as const;

export default async function AdminProfilesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; page?: string }>;
}) {
  await requireAdminUser();
  const params = await searchParams;
  const query = String(params.q ?? "").trim().slice(0, 100);
  const view = VIEWS.some((v) => v.value === params.view) ? params.view! : "all";

  const supabase = createAdminClient();
  const { data, error } = await fetchAllRows<AdminProfileRow>((from, to) =>
    supabase
      .from("profiles")
      .select("id, name, slug, city, country, is_nomadic, visibility, user_id, is_teacher, is_organizer, is_musician, created_at")
      .order("id")
      .range(from, to),
  );
  if (error) throw new Error(error.message);

  const found = data
    .filter((p) => view !== "claimed" || p.user_id)
    .filter((p) => view !== "hidden" || p.visibility !== "public")
    .filter((p) => matchesSearch(`${p.name} ${p.city ?? ""}`, query))
    .sort((a, b) => (view === "new" ? b.created_at.localeCompare(a.created_at) : a.name.localeCompare(b.name)));
  const { page, pages, rows } = paginate(found, params.page);

  return (
    <section className="rounded-[1.75rem] border border-white/80 bg-white/90 p-5 shadow-[0_18px_55px_rgba(106,75,25,0.08)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.28em] text-(--color-pine)">Profiles</p>
          <h2 className="mt-2 font-serif text-3xl text-slate-950">Manage profiles</h2>
          <p className="mt-1 text-sm text-slate-600">Teachers, organizers and musicians.</p>
        </div>
        <Link
          href="/admin/profiles/new"
          className="shrink-0 rounded-full bg-(--color-ink) px-5 py-3 text-sm font-semibold text-(--color-mist)"
        >
          New profile
        </Link>
      </div>

      <form
        method="get"
        className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-(--color-sand-strong) bg-(--color-mist) p-4"
      >
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search name or city"
          aria-label="Search profiles"
          className="w-full rounded-full border border-(--color-sand-strong) bg-white px-4 py-2 text-sm sm:w-72"
        />
        <select
          name="view"
          defaultValue={view}
          aria-label="Which profiles"
          className="rounded-full border border-(--color-sand-strong) bg-white px-3 py-2 text-sm"
        >
          {VIEWS.map((v) => (
            <option key={v.value} value={v.value}>
              {v.label}
            </option>
          ))}
        </select>
        <button type="submit" className="rounded-full bg-(--color-ink) px-5 py-2 text-sm font-semibold text-(--color-mist)">
          Search
        </button>
      </form>

      <p className="mt-4 text-sm text-slate-600">
        {found.length} {found.length === 1 ? "profile" : "profiles"}
        {query ? ` found for “${query}”` : ""}
      </p>

      <ul className="mt-4 space-y-3">
        {rows.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 rounded-2xl bg-(--color-mist) p-4 text-sm">
            <div className="min-w-0">
              <Link href={`/admin/profiles/${p.id}/edit`} className="font-medium text-slate-950 hover:underline">
                {p.name}
              </Link>
              <p className="mt-0.5 text-slate-600">
                {[
                  p.is_nomadic ? "Nomadic" : [p.city, p.country].filter(Boolean).join(", "),
                  [p.is_teacher && "teacher", p.is_organizer && "organizer", p.is_musician && "musician"].filter(Boolean).join(", "),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {p.visibility !== "public" || p.user_id ? (
                <p className="mt-1.5 flex flex-wrap gap-2 text-xs font-semibold">
                  {p.visibility !== "public" ? (
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-rose-700">
                      {p.visibility === "shadow" ? "hidden" : p.visibility}
                    </span>
                  ) : null}
                  {p.user_id ? (
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-sky-800">managed by owner</span>
                  ) : null}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
              <Link
                href={`/admin/profiles/${p.id}/edit`}
                className="rounded-full border border-(--color-sand-strong) px-3 py-2 text-center text-xs font-semibold"
              >
                Edit
              </Link>
              {p.visibility === "public" ? (
                <Link
                  href={`/teachers/${p.slug}`}
                  target="_blank"
                  className="rounded-full border border-(--color-sand-strong) px-3 py-2 text-center text-xs font-semibold"
                >
                  View
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {rows.length ? null : <p className="mt-4 text-sm text-slate-500">No profiles found.</p>}
      <Pager path="/admin/profiles" params={params} page={page} pages={pages} />
    </section>
  );
}
