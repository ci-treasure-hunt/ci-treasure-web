"use client";

import Link from "next/link";

// The save row under every admin form. Stays in view on the phone, where the forms are many
// screens long.
export function SaveBar({
  isSaving,
  onSave,
  error,
  success,
  back,
}: {
  isSaving: boolean;
  onSave: () => void;
  error: string | null;
  success: string | null;
  back: { href: string; label: string };
}) {
  return (
    <section className="sticky bottom-3 z-20 rounded-[1.75rem] border border-(--color-sand-strong) bg-white/95 p-4 shadow-[0_18px_55px_rgba(106,75,25,0.18)] backdrop-blur-sm">
      <div aria-live="polite">
        {error && !isSaving ? <p className="mb-2 text-sm text-rose-700">{error}</p> : null}
        {success && !isSaving ? <p className="mb-2 text-sm text-emerald-700">{success}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={isSaving}
          onClick={onSave}
          className="rounded-full bg-(--color-ink) px-6 py-3 text-sm font-semibold text-(--color-mist) disabled:opacity-60"
        >
          {isSaving ? "Saving..." : "Save"}
        </button>
        <Link
          href={back.href}
          className="rounded-full border border-(--color-sand-strong) px-5 py-3 text-sm font-semibold text-slate-800"
        >
          {back.label}
        </Link>
      </div>
    </section>
  );
}
