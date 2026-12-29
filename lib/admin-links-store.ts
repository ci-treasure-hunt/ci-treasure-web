import {
  diffLinkRows,
  matchesSearch,
  rankByName,
  type LinkKind,
  type LinkRow,
  type LinkedEntity,
} from "@/lib/admin-links";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

// I-155: reads and writes the link tables with the service role. No authorization of its own:
// callers must have checked for an admin first. The pages that show a link are refreshed by the
// revalidate triggers on the three tables (I-175).

const TARGET = {
  people: { table: "profiles", column: "profile_id", select: "id, name, city, country, visibility" },
  venues: { table: "venues", column: "venue_id", select: "id, name, city, country, visibility" },
  communities: { table: "communities", column: "community_id", select: "id, name, city, country, status, deleted_at" },
} as const;

type LinkTable = "community_profiles" | "community_venues" | "venue_profiles";

const HAS_ROLE: Record<LinkTable, boolean> = {
  community_profiles: true,
  community_venues: false,
  venue_profiles: true,
};

type TargetRow = {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
  visibility?: string;
  status?: string;
  deleted_at?: string | null;
};

function toLinkedEntity(row: TargetRow, role: string | null = null): LinkedEntity {
  return {
    id: row.id,
    name: row.name,
    role: role ?? "",
    detail: [row.city, row.country].filter(Boolean).join(", "),
    hidden: row.status !== undefined ? row.status !== "published" || Boolean(row.deleted_at) : row.visibility !== "public",
  };
}

/** Searches in code rather than with ilike, so "Melanie" finds "Mélanie". */
export async function searchLinkTargets(kind: LinkKind, query: string, limit = 12): Promise<LinkedEntity[]> {
  const supabase = createAdminClient();
  const { table, select } = TARGET[kind];
  const { data, error } = await fetchAllRows<TargetRow>((from, to) => {
    let builder = supabase.from(table).select(select);
    if (kind === "communities") builder = builder.is("deleted_at", null).neq("status", "rejected");
    return builder.order("id").range(from, to).returns<TargetRow[]>();
  });
  if (error) throw new Error(error.message);

  const matches = data.filter((r) => matchesSearch(`${r.name} ${r.city ?? ""}`, query));
  return rankByName(matches, query)
    .slice(0, limit)
    .map((r) => toLinkedEntity(r));
}

export async function getLinks(
  table: LinkTable,
  own: { column: string; id: string },
  kind: LinkKind,
): Promise<LinkedEntity[]> {
  const target = TARGET[kind];
  const role = HAS_ROLE[table] ? "role, " : "";
  const { data, error } = await createAdminClient()
    .from(table)
    .select(`${role}target:${target.table}!inner(${target.select})`)
    .eq(own.column, own.id)
    .returns<Array<{ role?: string | null; target: TargetRow }>>();
  // An empty list on error would delete every link on the next save.
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((row) => toLinkedEntity(row.target, row.role))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** `wanted` null = the field was not sent, nothing changes. Only touches rows that differ. */
export async function saveLinks(
  table: LinkTable,
  own: { column: string; id: string },
  kind: LinkKind,
  wanted: LinkRow[] | null,
): Promise<void> {
  if (!wanted) return;
  const supabase = createAdminClient();
  const column = TARGET[kind].column;
  const hasRole = HAS_ROLE[table];

  const { data, error } = await supabase
    .from(table)
    .select(hasRole ? `${column}, role` : column)
    .eq(own.column, own.id)
    .returns<Array<Record<string, string | null>>>();
  if (error) throw new Error(error.message);

  const stored = (data ?? []).map((r) => ({ id: String(r[column]), role: r.role ?? null }));
  const { remove, upsert } = diffLinkRows(stored, hasRole ? wanted : wanted.map((r) => ({ ...r, role: null })));

  if (upsert.length) {
    const { error: upsertError } = await supabase.from(table).upsert(
      upsert.map((r) => ({ [own.column]: own.id, [column]: r.id, ...(hasRole ? { role: r.role } : {}) })),
      { onConflict: `${own.column},${column}` },
    );
    if (upsertError) throw new Error(upsertError.message);
  }
  if (remove.length) {
    const { error: removeError } = await supabase.from(table).delete().eq(own.column, own.id).in(column, remove);
    if (removeError) throw new Error(removeError.message);
  }
}
