"use client";

import { Children, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

// Card grid that starts with the first few cards. Unlike ExpandableList, the rest stays in the
// HTML (only hidden), so search engines still find a link to every event on the practice pages.
export function ExpandableGrid({
  children,
  initialCount,
  itemLabel,
}: {
  children: ReactNode;
  initialCount: number;
  itemLabel: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const items = Children.toArray(children);

  return (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item, i) => (
          <div key={i} className={!expanded && i >= initialCount ? "hidden" : "grid"}>
            {item}
          </div>
        ))}
      </div>
      {!expanded && items.length > initialCount && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-6 flex w-full items-center justify-center gap-1.5 rounded-xl border border-(--color-sand-strong) bg-card px-4 py-3 text-sm font-medium text-(--color-pine) hover:bg-(--color-mist)"
        >
          Show all {items.length} {itemLabel}
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      )}
    </>
  );
}
