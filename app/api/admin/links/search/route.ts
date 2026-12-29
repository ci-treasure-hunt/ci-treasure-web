import { NextResponse, type NextRequest } from "next/server";

import { requireAdminRequestUser } from "@/lib/admin-api";
import type { LinkKind } from "@/lib/admin-links";
import { searchLinkTargets } from "@/lib/admin-links-store";

const KINDS: readonly string[] = ["people", "venues", "communities"] satisfies LinkKind[];

// Search behind every admin link picker (components/admin/link-picker.tsx). Includes entries that
// are not visible on the site, marked `hidden`.
export async function GET(request: NextRequest) {
  try {
    await requireAdminRequestUser(request);
    const kind = request.nextUrl.searchParams.get("kind") ?? "";
    const query = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
    if (!KINDS.includes(kind)) return NextResponse.json({ error: "Unknown kind." }, { status: 400 });
    if (query.length < 2) return NextResponse.json({ results: [] });
    return NextResponse.json({ results: await searchLinkTargets(kind as LinkKind, query) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Search failed." },
      { status: 500 },
    );
  }
}
