// Canonical controlled vocabulary of practices a teacher can self-select (I-135).
//
// This is the self-select TIER only. The full vocabulary (this tier plus curated-data-only
// practices like yoga/acroyoga/capoeira/feldenkrais/breathwork), the self-select-vs-curated
// distinction, and the tagging criteria used during backfill all live in the canonical reference:
// ci-treasure-hunt/docs/web/practice-tags.md. Keep that file in sync with this constant -- it's a
// cross-repo doc, and cross-repo doc references have drifted silently before (see the LINK_TYPES.md
// path fix in admin-events.ts, 2026-08-24).
//
// Deliberately a curated constant, NOT derived from live event data: this is the one place a
// teacher writes their own tags, so the list defines what CITH is about. It's limited to
// contact improvisation and genuinely CI-adjacent movement-research practices (shared lineage /
// shared practitioners). Expansion is an admin decision — add a slug here, never let users type
// free text (that's how `bmc`/`body-mind centering` and `ashtanga`/`hatha`/`hathayoga` chaos and
// self-marketing creep in).
//
// Deliberately EXCLUDED from self-select, and why:
// - `yoga`, `acroyoga`, `capoeira`, `feldenkrais`, `alexander_technique`, `aquatic_bodywork`,
//   `contactango`, `breathwork` — separate domains, not CI-adjacent movement research. Adding
//   them to the self-select is the first step toward broad-wellness scope drift (the direction
//   CITH deliberately avoids). They can still be recorded as accurate column *data* via curated
//   admin/enrichment backfill (I-135's picker-vs-data distinction) — they're just not
//   self-claimable until there's a deliberate decision to broaden `/teachers` beyond CI.
// - `eco_somatics` — curated-only for a different reason than the list above. It *is* CI-adjacent
//   (CI programs carry it as their own content, e.g. an event titled "CI & Ecosomatics"), and is
//   held back only as a deliberate first step: promote it here on evidence that organizers use it,
//   the path `water_dance` took, rather than demote it after drift. Added 2026-09-24.
//
// Display labels come from `disciplineLabel()` (lib/event-display.ts), which already carries the
// `bmc → "BMC"` override — so this list is slugs only, one canonical slug per practice.
//
// NOTE: the event submission form still derives its own practice options from live event data
// (`getEventDisciplines`). This constant is the intended single source of truth for both; migrating
// the event form onto it is a follow-up consistency task, not done here to keep this change scoped.
export const SELF_SELECTABLE_PRACTICES = [
  "contact_improvisation",
  "somatic_movement",
  "dance_improvisation",
  "bmc",
  "authentic_movement",
  "contemporary_dance",
  "axis_syllabus",
  "butoh",
  "conscious_dance",
  "water_dance",
] as const;

export type SelfSelectablePractice = (typeof SELF_SELECTABLE_PRACTICES)[number];

export function isSelfSelectablePractice(value: string): value is SelfSelectablePractice {
  return (SELF_SELECTABLE_PRACTICES as readonly string[]).includes(value);
}

export const DEFAULT_PRACTICE = "contact_improvisation";

/**
 * I-197: the practices to store on a community from untrusted form input. Same vocabulary as the
 * profile picker: the self-select list, plus whatever the row already carries (an admin may have
 * set a curated-only tag in SQL; a save must not silently drop it). Never empty: communities.discipline
 * is NOT NULL with a non-empty check, and an empty pick means "nothing chosen", i.e. the CI default.
 */
export function sanitizeCommunityPractices(input: unknown, stored: readonly string[] = []): string[] {
  const allowed = new Set<string>([...SELF_SELECTABLE_PRACTICES, ...stored]);
  const seen = new Set<string>();
  for (const v of Array.isArray(input) ? input : []) {
    if (typeof v === "string" && allowed.has(v)) seen.add(v);
  }
  return seen.size > 0 ? [...seen] : [DEFAULT_PRACTICE];
}

/**
 * I-197: the practices /teachers can be filtered by, next to CI: the self-select list plus the
 * curated tags we list events and communities for. Yoga, breathwork, Feldenkrais and the like stay
 * out on purpose: as tags on a CI teacher they are data, but they do not put anyone in the directory.
 */
export const LISTED_PRACTICES: readonly string[] = [
  ...SELF_SELECTABLE_PRACTICES,
  "eco_somatics",
  "aquatic_bodywork",
  "contactango",
];

export function listedPractices(discipline: readonly string[] | null | undefined): string[] {
  return (discipline ?? []).filter((d) => LISTED_PRACTICES.includes(d));
}

/** Teaches a listed practice other than CI, by their own profile tag. */
export function isNeighborPracticeTeacher(p: { is_teacher: boolean; discipline: string[] | null }): boolean {
  return p.is_teacher && listedPractices(p.discipline).some((d) => d !== DEFAULT_PRACTICE);
}

type PracticeListing = {
  /** Listed in the default CI directory, which also holds organizers and musicians of CI events. */
  inCiList: boolean;
  practices: string[];
  roles: string[];
  ciRoles: string[];
};

/** `selected` empty means all practices. */
export function matchesPractices(p: PracticeListing, selected: readonly string[]): boolean {
  if (selected.length === 0) return true;
  return selected.some((d) => (d === DEFAULT_PRACTICE ? p.inCiList : p.practices.includes(d)));
}

/** In the CI view an Axis Syllabus teacher who organizes CI events is an organizer, not a teacher. */
export function rolesFor(p: PracticeListing, selected: readonly string[]): string[] {
  return selected.length === 1 && selected[0] === DEFAULT_PRACTICE ? p.ciRoles : p.roles;
}
