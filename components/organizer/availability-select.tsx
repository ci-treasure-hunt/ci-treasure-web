"use client";

import { useState, useTransition } from "react";

import { updateEventAvailability } from "@/app/events/actions";
import { AVAILABILITY_OPTIONS, type EventAvailability } from "@/lib/event-availability";

// I-199: mark an event sold out straight from the dashboard, without opening the long form.
export function AvailabilitySelect({
  eventId,
  title,
  initial,
}: {
  eventId: string;
  title: string;
  initial: EventAvailability | null;
}) {
  const [value, setValue] = useState<string>(initial ?? "");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [saving, startSaving] = useTransition();

  function change(next: string) {
    const previous = value;
    setValue(next);
    setMessage(null);
    startSaving(async () => {
      let error: string | undefined;
      try {
        const result = await updateEventAvailability(eventId, next);
        if (!result.success) error = result.error ?? "Could not save.";
      } catch {
        error = "Could not save. Please try again.";
      }
      if (error) setValue(previous);
      setMessage(error ? { text: error, error: true } : { text: "Saved", error: false });
    });
  }

  return (
    <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      <span>Places</span>
      <select
        aria-label={`Places for ${title}`}
        value={value}
        disabled={saving}
        onChange={(e) => change(e.target.value)}
        className="rounded-xl border border-(--color-sand-strong) bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-(--color-pine) disabled:opacity-60"
      >
        {AVAILABILITY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span role="status" className={message?.error ? "text-rose-700" : "text-emerald-700"}>
        {saving ? "Saving…" : message?.text}
      </span>
    </label>
  );
}
