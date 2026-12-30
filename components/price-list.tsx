"use client";

import { useSyncExternalStore } from "react";

import { formatPriceDates, priceStatus, todayInTimezone } from "@/lib/price-dates";

export type PriceRow = {
  label: string;
  description?: string;
  validFrom?: string;
  validThrough?: string;
};

const noSubscription = () => () => {};

// I-211. Event pages are cached for up to a week, so which price has ended is decided in the
// visitor's browser. The cached HTML carries the dates themselves, which are always right.
export function PriceList({ items, timezone }: { items: PriceRow[]; timezone: string }) {
  const today = useSyncExternalStore(noSubscription, () => todayInTimezone(timezone), () => null);

  return (
    <div className="mt-4 space-y-3">
      {items.map((item, index) => {
        const dates = formatPriceDates(item);
        const ended = today !== null && priceStatus(item, today) === "ended";
        return (
          <div
            key={`${item.label}-${index}`}
            className="rounded-2xl border border-(--color-sand-strong) bg-(--color-mist) px-4 py-3"
          >
            <p className={`text-lg font-semibold ${ended ? "text-slate-500 line-through" : "text-slate-950"}`}>{item.label}</p>
            {item.description ? <p className="mt-1 text-sm text-slate-600">{item.description}</p> : null}
            {dates ? (
              <p className="mt-1 text-sm text-slate-600">
                {dates}
                {ended ? " · Ended" : ""}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
