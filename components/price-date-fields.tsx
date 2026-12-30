"use client";

import type { AdminPriceItem } from "@/lib/admin-events";

type Dates = Pick<AdminPriceItem, "validFrom" | "validThrough">;

// I-211: the two optional dates of one price row, shared by the organizer and the admin event form.
export function PriceDateFields({
  item,
  inputClassName,
  onChange,
}: {
  item: Dates;
  inputClassName: string;
  onChange: (dates: Partial<AdminPriceItem>) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 md:col-span-full">
      <label className="space-y-1">
        <span className="text-xs font-medium text-slate-600">Valid from (optional)</span>
        <input
          type="date"
          value={item.validFrom}
          max={item.validThrough || undefined}
          onChange={(e) => onChange({ validFrom: e.target.value })}
          className={inputClassName}
        />
      </label>
      <label className="space-y-1">
        <span className="text-xs font-medium text-slate-600">Last day (optional)</span>
        <input
          type="date"
          value={item.validThrough}
          min={item.validFrom || undefined}
          onChange={(e) => onChange({ validThrough: e.target.value })}
          className={inputClassName}
        />
      </label>
    </div>
  );
}
