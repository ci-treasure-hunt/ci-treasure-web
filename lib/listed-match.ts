// Fuzzy "same event?" check for event titles, used by findListedEvents (lib/event-submit.ts) when
// the MCP tools ask whether an event is already listed. Kept free of server imports so
// tests/unit/listed-match.check.ts can run it directly.

// Years and generic words would make every event of a season look alike.
const GENERIC_TITLE_WORDS = ["contact", "improvisation", "the", "and", "with", "festival"];

// Words that don't tell two events on the same day apart, for the same-day rule only (added
// 2026-12-22). Organizers pad titles with format words ("Riding Momentum — 5 days Intensive CI
// Workshop" vs our "Riding Momentum with Hugh Stanier"). Weekdays, times of day and "New Year"
// came from a scan of all same-day pairs in the DB: "Friday Jam Berlin" and "Contact Improvisation
// Jam Berlin - Friday Morning" are two different jams, and so are the New Year festivals in
// Iceland and Barcelona. Not used for the 60% rule: stripping these there shrinks both of those
// Berlin titles to just "berlin", a 100% match.
const SAME_DAY_EXTRA_WORDS = [
  "improv", "for", "into", "workshop", "workshops", "intensive", "weekend", "module", "days", "day",
  "retreat", "jam", "dance", "class", "classes", "training", "camp", "edition", "part",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "morning", "afternoon", "evening", "night", "weekly", "monthly", "new", "year", "years", "eve",
];

const BASE = new Set(GENERIC_TITLE_WORDS);
const SAME_DAY = new Set([...GENERIC_TITLE_WORDS, ...SAME_DAY_EXTRA_WORDS]);

export function titleWords(title: string, ignore: Set<string> = BASE): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !/^\d+$/.test(w) && !ignore.has(w)),
  );
}

function sharedCount(x: Set<string>, y: Set<string>): number {
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  return shared;
}

export function similarTitles(a: string, b: string, sameStartDate = false): boolean {
  // On the same start date, two distinctive shared words are enough: titles of one event differ
  // in wording far more often than two different events share two such words on the same day.
  if (sameStartDate && sharedCount(titleWords(a, SAME_DAY), titleWords(b, SAME_DAY)) >= 2) return true;
  const x = titleWords(a);
  const y = titleWords(b);
  if (!x.size || !y.size) return false;
  // Against the longer title, so a one-word leftover ("portugal") does not match every event that
  // shares it.
  return sharedCount(x, y) / Math.max(x.size, y.size) >= 0.6;
}
