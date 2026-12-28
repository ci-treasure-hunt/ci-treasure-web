import { NextResponse, type NextRequest } from "next/server";

import { requireAdminRequestUser } from "@/lib/admin-api";
import { createAdminClient } from "@/lib/supabase/admin";

// Communities an event can be credited to (I-153). Published only: the event page shows a credited
// community whatever its status, so a pending one must not be offered here.
export async function GET(request: NextRequest) {
  try {
    await requireAdminRequestUser(request);

    const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    if (query.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const { data, error } = await createAdminClient()
      .from("communities")
      .select("id, name, city, country")
      .eq("status", "published")
      .is("deleted_at", null)
      .ilike("name", `%${query}%`)
      .order("name", { ascending: true })
      .limit(10);
    if (error) {
      throw error;
    }

    return NextResponse.json({ results: data ?? [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not search communities." },
      { status: 500 },
    );
  }
}
