"use client";

import { useEffect, useState, type ReactNode } from "react";

import { ExpandableGrid } from "@/components/expandable-grid";
import { WATER_STRANDS, type WaterStrandId } from "@/lib/water-practices";

const strandFromHash = () => WATER_STRANDS.find((s) => `#${s.id}` === window.location.hash)?.id ?? null;

// The /water-dance event list with one filter button per strand. The choice sits in the address
// (/water-dance#ci-in-water), so it can be shared and the cards at the bottom can link to it.
export function WaterEvents({ items }: { items: { id: string; strands: WaterStrandId[]; card: ReactNode }[] }) {
  const [strand, setStrand] = useState<WaterStrandId | null>(null);

  useEffect(() => {
    // Other jump links (#teachers) leave the filter alone.
    const apply = () => {
      const next = strandFromHash();
      if (next) setStrand(next);
    };
    const first = requestAnimationFrame(apply);
    window.addEventListener("hashchange", apply);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("hashchange", apply);
    };
  }, []);

  const choose = (next: WaterStrandId | null) => {
    setStrand(next);
    // replaceState does not scroll, unlike setting location.hash.
    window.history.replaceState(null, "", next ? `#${next}` : window.location.pathname + window.location.search);
  };

  const options = [
    { id: null, label: "All", count: items.length },
    ...WATER_STRANDS.map((s) => ({ ...s, count: items.filter((i) => i.strands.includes(s.id)).length })),
  ].filter((o) => o.count > 0);
  const visible = strand ? items.filter((i) => i.strands.includes(strand)) : items;

  return (
    <>
      <div role="group" aria-label="Filter events" className="mb-6 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={strand === o.id}
            onClick={() => choose(o.id)}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
              strand === o.id
                ? "border-(--color-pine) bg-(--color-pine) text-white"
                : "border-(--color-sand-strong) bg-card text-slate-700 hover:bg-(--color-mist)"
            }`}
          >
            {o.label} <span className="opacity-70">{o.count}</span>
          </button>
        ))}
      </div>
      {visible.length === 0 && <p className="text-slate-600">No upcoming events of this kind right now.</p>}
      <ExpandableGrid key={strand ?? "all"} initialCount={9} itemLabel="events">
        {visible.map((i) => (
          <div key={i.id} className="flex flex-col gap-2">
            {i.card}
          </div>
        ))}
      </ExpandableGrid>
    </>
  );
}
