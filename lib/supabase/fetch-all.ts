// Supabase's API (PostgREST) returns at most `max_rows` rows per request, 1000 on this project,
// and silently ignores a larger .limit(): the response is simply cut at row 1000, no error. Found
// 2026-12-11 (I-150, Ahrefs "pages removed from sitemap"): the sitemap listed exactly 1000 of 1041
// events and 1000 of 1101 profiles, and /teachers was built from 1000 of 1787 teacher credits.
//
// Use this for any query that reads a whole table, or a filter that can match more than 1000 rows.
// Pass a builder that applies .range(from, to) last, ordered by a unique column (the primary key)
// so pages neither overlap nor skip rows.
const PAGE_SIZE = 1000;

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return { data: rows, error: null };
  }
}
