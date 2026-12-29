// I-197: which practice a community page points to when the group is not a CI group. Such a page
// shows events and groups of its own practice instead of the CI events of its country. Groups that
// also carry the CI tag keep the country view.
import { disciplineLabel } from "./event-display";
import { PRACTICE_PAGES } from "./practice-pages";
import { DEFAULT_PRACTICE } from "./practices";

// Water dance and aquatic bodywork share one page (/water-dance) and count as one family.
export const WATER_PRACTICES = ["water_dance", "aquatic_bodywork"] as const;

export type PracticeFamily = {
  /** `discipline` tags that belong together */
  practices: string[];
  /** Mid-sentence form, e.g. "Upcoming ... events" */
  label: string;
  /** Our page about the practice, if there is one */
  path: string | null;
};

const WATER_FAMILY: PracticeFamily = { practices: [...WATER_PRACTICES], label: "water dance and aquatic bodywork", path: "/water-dance" };

function familyOf(practice: string): PracticeFamily {
  if ((WATER_PRACTICES as readonly string[]).includes(practice)) return WATER_FAMILY;
  const page = PRACTICE_PAGES.find((p) => p.practice === practice);
  return { practices: [practice], label: page?.label ?? disciplineLabel(practice), path: page?.path ?? null };
}

/** NULL for a CI group. With several practices, the first one that has its own page wins. */
export function neighborPracticeFamily(discipline: readonly string[] | null | undefined): PracticeFamily | null {
  if (!discipline?.length || discipline.includes(DEFAULT_PRACTICE)) return null;
  const families = discipline.map(familyOf);
  return families.find((f) => f.path) ?? families[0];
}

/** Every tag whose groups' pages list an event or group with these tags (for the revalidate webhook). */
export function relatedNeighborPractices(discipline: readonly string[]): string[] {
  return [...new Set(discipline.filter((d) => d !== DEFAULT_PRACTICE).flatMap((d) => familyOf(d).practices))];
}

/** Events in the group's own country first, both parts in the order given (by date). */
export function ownCountryFirst<T extends { country: string | null }>(events: readonly T[], country: string | null): T[] {
  if (!country) return [...events];
  return [...events.filter((e) => e.country === country), ...events.filter((e) => e.country !== country)];
}
