// I-073 level filter: the same four values as events.level and the event forms (LEVEL_OPTIONS in
// lib/organizer-events.ts), in the order a dancer moves through them.
export const EVENT_LEVELS = [
  { value: "all_levels", label: "All levels" },
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
] as const;

// `mixed` was retired in favor of all_levels; a few older rows still carry it.
export function normalizeLevel(level: string | null | undefined): string | null {
  if (level === "mixed") return "all_levels";
  return EVENT_LEVELS.some((l) => l.value === level) ? (level as string) : null;
}

// The ?level= parameter, unknown values dropped.
export function parseLevels(param: string | null | undefined): string[] {
  const wanted = (param ?? "").split(",");
  return EVENT_LEVELS.map((l) => l.value as string).filter((value) => wanted.includes(value));
}

// Any of the selected levels. An event that states no level can't match one.
export function matchesLevels(event: { level?: string | null }, selected: string[]): boolean {
  if (selected.length === 0) return true;
  const level = normalizeLevel(event.level);
  return level !== null && selected.includes(level);
}
