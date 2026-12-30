/**
 * The language picker of the event forms: a closed list, stored as ISO codes.
 *
 * Run:  npx tsx tests/unit/event-languages.check.ts        (exits non-zero on failure)
 */
import { COMMON_LANGUAGES, MORE_LANGUAGE_OPTIONS, languageChips, normalizeLanguages } from "@/lib/event-languages";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

const all = [...COMMON_LANGUAGES, ...MORE_LANGUAGE_OPTIONS.map((o) => o.value)];
check("no language offered twice", all.length, new Set(all).size);
check("every offered language can be stored", normalizeLanguages(all), all);
check("every offered language has a name", MORE_LANGUAGE_OPTIONS.filter((o) => o.label === o.value.toUpperCase()), []);
check("codes cleaned, once each", normalizeLanguages(["FI", " en ", "en"]), ["fi", "en"]);
check("names and junk are not stored", normalizeLanguages(["finnish", "xx", "", null]), null);
check("nothing chosen", [normalizeLanguages([]), normalizeLanguages(undefined)], [null, null]);
check("a chosen language outside the list stays visible", languageChips(["en", "mt"]).at(-1), { value: "mt", label: "Maltese" });

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILURE(S)`);
process.exit(failed === 0 ? 0 : 1);
