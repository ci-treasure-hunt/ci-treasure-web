// The admin lists show 50 rows at a time, so they open fast on a phone.
export const ADMIN_PAGE_SIZE = 50;

export function paginate<T>(rows: T[], pageParam: string | string[] | undefined) {
  const pages = Math.max(1, Math.ceil(rows.length / ADMIN_PAGE_SIZE));
  const wanted = Number.parseInt(String((Array.isArray(pageParam) ? pageParam[0] : pageParam) ?? "1"), 10);
  const page = Math.min(pages, Math.max(1, Number.isFinite(wanted) ? wanted : 1));
  return { page, pages, rows: rows.slice((page - 1) * ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE) };
}

type Params = Record<string, string | string[] | undefined>;

/** The same list address with another page number. */
export function pageHref(path: string, params: Params, page: number): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "page" || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) search.append(key, v);
  }
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}
