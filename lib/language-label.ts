// Display names for events.language codes, shared by the event page (server) and the language
// filter (client). Intl.DisplayNames covers the full ISO 639-1 set, so a newly used code needs no
// entry here. Exception: `zh` would read "Chinese", but this field means the spoken teaching
// language, so it reads "Mandarin". Cantonese has its own code, `yue`.
const OVERRIDES: Record<string, string> = { zh: "Mandarin" };

const displayNames = new Intl.DisplayNames(["en"], { type: "language" });

export function getLanguageLabel(code: string): string {
  const override = OVERRIDES[code.toLowerCase()];
  if (override) return override;
  try {
    const name = displayNames.of(code);
    return name && name.toLowerCase() !== code.toLowerCase() ? name : code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}
