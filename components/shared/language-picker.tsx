import { ChipGroup } from "@/components/admin/form-parts";
import { MORE_LANGUAGE_OPTIONS, languageChips } from "@/lib/event-languages";

/** Common languages as buttons, all others in a dropdown. A language picked there becomes a button too. */
export function LanguagePicker({
  value,
  onChange,
  selectClassName,
}: {
  value: readonly string[];
  onChange: (next: string[]) => void;
  selectClassName: string;
}) {
  return (
    <div className="space-y-2">
      <ChipGroup label="Languages" options={languageChips(value)} value={value} onChange={onChange} />
      <select
        aria-label="Add another language"
        value=""
        onChange={(e) => e.target.value && onChange([...value, e.target.value])}
        className={selectClassName}
      >
        <option value="">Another language...</option>
        {MORE_LANGUAGE_OPTIONS.filter((o) => !value.includes(o.value)).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
