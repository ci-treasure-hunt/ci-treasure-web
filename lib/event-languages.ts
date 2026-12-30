import { getLanguageLabel } from "@/lib/language-label";

// Teaching languages of an event, stored as ISO codes in events.language. The forms offer a closed
// list and no typing: a typed "Finnish" used to be stored as the code "finnish". To support another
// language, add its code to MORE_LANGUAGES; the name comes from getLanguageLabel.

/** Shown as buttons: the most used languages in our events (checked 2026-12-30), most used first. */
export const COMMON_LANGUAGES = ["en", "de", "es", "fr", "pl", "it", "pt", "he"] as const;

const MORE_LANGUAGES = [
  "ar", "bg", "bs", "ca", "cs", "da", "el", "et", "eu", "fa", "fi", "ga", "gl", "hi", "hr", "hu", "hy",
  "id", "is", "ja", "ka", "ko", "lt", "lv", "mk", "ms", "nl", "no", "ro", "ru", "sk", "sl", "sq", "sr",
  "sv", "th", "tr", "uk", "vi", "yue", "zh",
];

const toOption = (code: string) => ({ value: code, label: getLanguageLabel(code) });

/** The "Another language..." dropdown, sorted by name. */
export const MORE_LANGUAGE_OPTIONS = MORE_LANGUAGES.map(toOption).sort((a, b) => a.label.localeCompare(b.label, "en"));

/** Buttons to show: the common languages, then any other language already chosen. */
export function languageChips(selected: readonly string[]) {
  const common: readonly string[] = COMMON_LANGUAGES;
  return [...common, ...selected.filter((c) => !common.includes(c))].map(toOption);
}

/** Codes from a form or an assistant → what is stored. Anything that is not a language code is dropped. */
export function normalizeLanguages(value: unknown): string[] | null {
  const codes = (Array.isArray(value) ? value : [])
    .map((v) => String(v).trim().toLowerCase())
    .filter((c) => /^[a-z]{2,3}$/.test(c) && getLanguageLabel(c) !== c.toUpperCase());
  return codes.length ? [...new Set(codes)] : null;
}
