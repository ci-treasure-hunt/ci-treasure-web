// I-155: links between people, venues and communities, as the admin forms edit them. Shapes and
// parsing only, so client components can import it; lib/admin-links-store.ts reads and writes.

export type LinkKind = "people" | "venues" | "communities";

export type LinkedEntity = {
  id: string;
  name: string;
  /** Free text, "" = none. community_venues has no role column. */
  role: string;
  /** City and country, to tell two people of the same name apart. */
  detail?: string;
  /** Not visible on the site (hidden profile, pin-only venue, pending community). */
  hidden?: boolean;
};

export type LinkRow = { id: string; role: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ROLE_LENGTH = 60;

/**
 * Untrusted form input as link rows, or null when the field was not sent, so that a caller which
 * does not know about links (a quick-add) leaves the stored ones alone.
 */
export function parseLinkRows(value: unknown): LinkRow[] | null {
  if (!Array.isArray(value)) return null;
  const rows = new Map<string, LinkRow>();
  for (const item of value) {
    const id = String((item as { id?: unknown } | null)?.id ?? "").toLowerCase();
    if (!UUID.test(id) || rows.has(id)) continue;
    const role = String((item as { role?: unknown }).role ?? "").trim().slice(0, MAX_ROLE_LENGTH);
    rows.set(id, { id, role: role || null });
  }
  return [...rows.values()];
}

/** What has to change to get from the stored rows to the wanted ones. */
export function diffLinkRows(stored: LinkRow[], wanted: LinkRow[]) {
  const before = new Map(stored.map((r) => [r.id, r]));
  const after = new Set(wanted.map((r) => r.id));
  return {
    remove: stored.filter((r) => !after.has(r.id)).map((r) => r.id),
    // New rows, and rows whose role changed.
    upsert: wanted.filter((r) => !before.has(r.id) || before.get(r.id)!.role !== r.role),
  };
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Every word has to appear somewhere in the text; accents and case don't matter. */
export function matchesSearch(text: string, query: string): boolean {
  const haystack = fold(text);
  return fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/** Names that start with the query first, then alphabetically. */
export function rankByName<T extends { name: string }>(rows: T[], query: string): T[] {
  const q = fold(query.trim());
  const starts = (r: T) => (fold(r.name).startsWith(q) ? 0 : 1);
  return [...rows].sort((a, b) => starts(a) - starts(b) || a.name.localeCompare(b.name));
}
