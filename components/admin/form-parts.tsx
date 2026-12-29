// Small building blocks shared by the admin forms.

export const adminInputClassName =
  "w-full rounded-2xl border border-(--color-sand-strong) bg-white px-4 py-3 text-sm text-slate-950 outline-none ring-0 transition focus:border-(--color-pine) disabled:bg-slate-50 disabled:text-slate-500";

/** One control with its label. Never put a group of checkboxes or a picker's buttons in here. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className="rounded-[1.75rem] border border-white/80 bg-white/90 p-5 shadow-[0_18px_55px_rgba(106,75,25,0.08)]"
    >
      <h3 className="font-serif text-2xl text-slate-950">{title}</h3>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export type ChipOption = { value: string; label: string; hint?: string };

/** Pick any number of values. `onChange` gets the full new list. */
export function ChipGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly ChipOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => {
          const checked = value.includes(o.value);
          return (
            <label
              key={o.value}
              title={o.hint}
              className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition has-focus-visible:ring-2 has-focus-visible:ring-(--color-pine) ${
                checked
                  ? "border-(--color-pine) bg-(--color-pine)/10 text-(--color-pine)"
                  : "border-(--color-sand-strong) text-slate-700 hover:border-(--color-pine)"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onChange(checked ? value.filter((v) => v !== o.value) : [...value, o.value])}
                className="sr-only"
              />
              {o.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}
