"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import type { LinkKind, LinkedEntity } from "@/lib/admin-links";

const EDIT_PATH: Record<LinkKind, string> = {
  people: "/admin/profiles",
  venues: "/admin/venues",
  communities: "/admin/communities",
};

const NOUN: Record<LinkKind, string> = { people: "people", venues: "venues", communities: "communities" };

const inputClassName =
  "w-full rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-3 text-sm text-slate-950 outline-none transition focus:border-(--color-pine)";

// Linking people, venues and communities in the admin forms (I-155). Picks from what exists;
// `onCreate` adds a "Create" button, which only the event form passes.
export function LinkPicker({
  title,
  description,
  kind,
  items,
  onChange,
  role,
  allowHidden = true,
  onCreate,
}: {
  title: string;
  description: string;
  kind: LinkKind;
  items: LinkedEntity[];
  onChange: (items: LinkedEntity[]) => void;
  /** Leave out where the link has no role. "text" is optional free text with suggestions. */
  role?: { type: "select"; options: readonly string[] } | { type: "text"; suggestions: readonly string[] };
  allowHidden?: boolean;
  onCreate?: (name: string) => Promise<LinkedEntity>;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LinkedEntity[]>([]);
  // The query the shown results belong to, so "nothing found" never flashes during a search.
  const [searchedQuery, setSearchedQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const suggestionsId = useId();
  const latest = useRef(0);
  const searchBox = useRef<HTMLInputElement>(null);
  const trimmed = query.trim();

  // Text typed before the page was ready (slow phone) is in the box, but React never heard of it.
  useEffect(() => {
    const timer = setTimeout(() => {
      const typed = searchBox.current?.value;
      if (typed) setQuery(typed);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const run = ++latest.current;
    if (trimmed.length < 2) return;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/links/search?kind=${kind}&q=${encodeURIComponent(trimmed)}`);
        const payload = await response.json().catch(() => ({}));
        if (run !== latest.current) return;
        if (!response.ok) throw new Error(payload.error ?? "Search failed.");
        setResults(payload.results ?? []);
        setSearchedQuery(trimmed);
        setError(null);
      } catch (e) {
        if (run === latest.current) setError(e instanceof Error ? e.message : "Search failed.");
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [trimmed, kind]);

  const linked = new Set(items.map((i) => i.id));
  const shown = trimmed.length >= 2 ? results.filter((r) => allowHidden || !r.hidden) : [];

  function add(entity: LinkedEntity) {
    if (!linked.has(entity.id)) {
      onChange([...items, { ...entity, role: role?.type === "select" ? role.options[0] : "" }]);
    }
    setQuery("");
    setResults([]);
    setSearchedQuery("");
  }

  async function create() {
    if (!onCreate || !trimmed) return;
    setCreating(true);
    setError(null);
    try {
      add(await onCreate(trimmed));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create.");
    } finally {
      setCreating(false);
    }
  }

  const setRole = (index: number, value: string) =>
    onChange(items.map((item, i) => (i === index ? { ...item, role: value } : item)));

  return (
    <section
      aria-label={title}
      className="rounded-[1.75rem] border border-card-edge bg-card/90 p-5 shadow-[0_18px_55px_rgba(106,75,25,0.08)]"
    >
      <h3 className="font-serif text-2xl text-slate-950">{title}</h3>
      <p className="mt-1 text-sm text-slate-600">{description}</p>

      <div className="mt-4 space-y-3">
        {items.length ? (
          items.map((item, index) => (
            <div
              key={`${item.id}-${index}`}
              className={`grid items-center gap-3 rounded-2xl border border-(--color-sand-strong) bg-(--color-mist) p-4 ${
                role ? "sm:grid-cols-[2fr_1fr_auto]" : "grid-cols-[1fr_auto]"
              }`}
            >
              <div className="min-w-0">
                <Link
                  href={`${EDIT_PATH[kind]}/${item.id}/edit`}
                  target="_blank"
                  className="font-medium text-slate-950 hover:underline"
                >
                  {item.name}
                </Link>
                <Detail entity={item} />
              </div>
              {role?.type === "select" ? (
                <select
                  value={item.role}
                  onChange={(e) => setRole(index, e.target.value)}
                  className={inputClassName}
                  aria-label={`Role of ${item.name}`}
                >
                  {role.options.includes(item.role) ? null : <option value={item.role}>{item.role}</option>}
                  {role.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : role ? (
                <input
                  value={item.role}
                  onChange={(e) => setRole(index, e.target.value)}
                  className={inputClassName}
                  list={suggestionsId}
                  placeholder="Role (optional)"
                  aria-label={`Role of ${item.name}`}
                />
              ) : null}
              <button
                type="button"
                onClick={() => onChange(items.filter((_, i) => i !== index))}
                aria-label={`Remove ${item.name}`}
                className="justify-self-start py-1 text-sm font-semibold text-slate-600 hover:text-rose-700"
              >
                Remove
              </button>
            </div>
          ))
        ) : (
          <p className="text-sm text-slate-500">None linked yet.</p>
        )}
      </div>
      {role?.type === "text" ? (
        <datalist id={suggestionsId}>
          {role.suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      ) : null}

      <div className="mt-4 flex flex-col gap-2">
        <input
          ref={searchBox}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          className={inputClassName}
          placeholder={`Search ${NOUN[kind]} by name or city`}
          aria-label={`Search ${title.toLowerCase()}`}
          autoComplete="off"
        />
        {error ? <p className="text-sm text-rose-700">{error}</p> : null}
        {shown.map((result) => (
          <button
            key={result.id}
            type="button"
            disabled={linked.has(result.id)}
            onClick={() => add(result)}
            className="rounded-2xl border border-(--color-sand-strong) bg-card px-4 py-3 text-left text-sm font-medium text-slate-900 disabled:opacity-50"
          >
            {result.name}
            {linked.has(result.id) ? <span className="font-normal text-slate-500"> (linked)</span> : null}
            <Detail entity={result} />
          </button>
        ))}
        {trimmed.length >= 2 && searchedQuery === trimmed && !shown.length && !error ? (
          <p className="text-sm text-slate-500">Nothing found.</p>
        ) : null}
        {onCreate && trimmed.length >= 2 && searchedQuery === trimmed ? (
          <button
            type="button"
            disabled={creating}
            onClick={() => void create()}
            className="self-start rounded-full border border-(--color-sand-strong) px-4 py-2 text-sm font-semibold disabled:opacity-50"
          >
            {creating ? "Creating..." : `Create "${trimmed}"`}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function Detail({ entity }: { entity: LinkedEntity }) {
  if (!entity.detail && !entity.hidden) return null;
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-normal text-slate-500">
      {entity.detail}
      {entity.hidden ? (
        <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">not public</span>
      ) : null}
    </span>
  );
}
