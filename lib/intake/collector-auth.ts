// I-209: who may call the routes of the weekly scans.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Both sides hold the service role key, so there is no extra secret to set up or to lose. */
export function collectorSecret(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createHmac("sha256", key).update("intake-collector").digest("hex");
}

export function isCollector(request: Request): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${collectorSecret()}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
