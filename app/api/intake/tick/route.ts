import { after, NextResponse, type NextRequest } from "next/server";

import { deleteOldContent } from "@/lib/intake/cleanup";
import { retryItems } from "@/lib/intake/handle";

// I-209: called by the database (pg_cron, public.intake_tick) once an hour, and only if a post got
// stuck or old content is due for deletion. Same shared secret as /api/revalidate.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return NextResponse.json({ error: "not configured" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  after(async () => {
    try {
      const deleted = await deleteOldContent();
      if (deleted > 0) console.log(`[intake] content of ${deleted} posts deleted`);
    } catch (error) {
      console.error("[intake] deleting failed:", error instanceof Error ? error.message : error);
    }
    for (const line of await retryItems()) console.log("[intake] retry:", line);
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
