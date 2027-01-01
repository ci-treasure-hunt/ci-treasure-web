import { timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { calendarEntrySchema, collectorSecret, processEntry } from "@/lib/intake/calendar";
import { itemsToday } from "@/lib/intake/store";

// I-209 A6: the weekly calendar scan sends new events here, one per call. They become pending events.
export const maxDuration = 120;

/** In 24 hours. The scan sends at most 25 per run, so more than this is a mistake. */
const DAILY_LIMIT = 60;

function isCollector(request: NextRequest): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${collectorSecret()}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "not configured" }, { status: 503 });
  if (!isCollector(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const entry = calendarEntrySchema.safeParse(await request.json().catch(() => null));
  if (!entry.success) return NextResponse.json({ error: "invalid entry" }, { status: 400 });
  try {
    if ((await itemsToday("calendar")) >= DAILY_LIMIT) return NextResponse.json({ error: "daily limit" }, { status: 429 });
    return NextResponse.json(await processEntry(entry.data));
  } catch (error) {
    console.error("[intake] calendar entry failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "technical problem" }, { status: 500 });
  }
}
