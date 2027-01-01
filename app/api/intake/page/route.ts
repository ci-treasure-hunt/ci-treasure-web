import { NextResponse, type NextRequest } from "next/server";

import { isCollector } from "@/lib/intake/collector-auth";
import { eventRequestSchema, listPage, processPageEvent, scanRequestSchema } from "@/lib/intake/page-scan";
import { itemsToday } from "@/lib/intake/store";

// I-209 B7: the weekly website scan. Without `event`: lists what is new on one page. With `event`: reads
// that one event and saves it as pending.
export const maxDuration = 300;

/** Events in 24 hours. The scan sends at most 25 per run, so more than this is a mistake. */
const DAILY_LIMIT = 60;

export async function POST(request: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }
  if (!isCollector(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  try {
    if (body && typeof body === "object" && "event" in body) {
      const parsed = eventRequestSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "invalid event" }, { status: 400 });
      if ((await itemsToday("page")) >= DAILY_LIMIT) return NextResponse.json({ error: "daily limit" }, { status: 429 });
      return NextResponse.json(await processPageEvent(parsed.data));
    }
    const parsed = scanRequestSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "invalid page" }, { status: 400 });
    return NextResponse.json(await listPage(parsed.data));
  } catch (error) {
    console.error("[intake] page scan failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "technical problem" }, { status: 500 });
  }
}
