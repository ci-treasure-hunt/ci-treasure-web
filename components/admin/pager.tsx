import Link from "next/link";

import { pageHref } from "@/lib/admin-paging";

const buttonClass = "rounded-full border border-(--color-sand-strong) px-5 py-2.5 text-sm font-semibold";

export function Pager({
  path,
  params,
  page,
  pages,
}: {
  path: string;
  params: Record<string, string | string[] | undefined>;
  page: number;
  pages: number;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={pageHref(path, params, page - 1)} className={buttonClass}>
          Previous
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-slate-600">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Link href={pageHref(path, params, page + 1)} className={buttonClass}>
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
