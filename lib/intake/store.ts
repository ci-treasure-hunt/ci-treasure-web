// I-209 step 1: remembers incoming posts in intake_items. Server only, uses the service role.
import { createAdminClient, toStorageBody } from "@/lib/supabase/admin";
import type { IntakeResult } from "@/lib/intake/read";
import type { TelegramPost } from "@/lib/intake/telegram";

const BUCKET = "intake-images";

export type StoredPart = { id: number; text: string; file_id: string | null };

/** Adds one message to its post. Safe to repeat. Returns the id of the item. */
export async function storePart(source: string, ref: string, sentOn: string, part: StoredPart): Promise<string> {
  const { data, error } = await createAdminClient().rpc("intake_add_part", {
    p_source: source,
    p_source_ref: ref,
    p_sent_on: sentOn,
    p_part: part,
  });
  if (error) throw new Error(`intake_add_part: ${error.message}`);
  return data as string;
}

/** Stores a complete post. Returns the id of the item. */
export async function storePost(source: string, post: TelegramPost): Promise<string> {
  let id = "";
  for (const part of post.parts) id = await storePart(source, post.ref, post.sentOn, part);
  return id;
}

export type StoredItem = {
  source_ref: string;
  sent_on: string;
  status: string;
  attempts: number;
  parts: StoredPart[];
  result: IntakeResult | null;
};

export async function loadItem(id: string): Promise<StoredItem | null> {
  const { data, error } = await createAdminClient()
    .from("intake_items")
    .select("source_ref, sent_on, status, attempts, parts, result, model, tokens_in, tokens_out")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`intake_items: ${error.message}`);
  if (!data) return null;
  const { result, model, tokens_in, tokens_out, ...item } = data;
  return {
    ...item,
    result: result && {
      events: result.events,
      noEventReason: result.no_event_reason,
      model: model ?? "",
      tokensIn: tokens_in ?? 0,
      tokensOut: tokens_out ?? 0,
    },
  };
}

/** How many messages of a post have arrived. */
export async function partCount(id: string): Promise<number> {
  return (await loadItem(id))?.parts.length ?? 0;
}

/** Reserves an item for reading. False if another run was faster or it is finished. */
export async function claimItem(id: string, status: string, attempts: number): Promise<boolean> {
  if (status === "done" || status === "no_event") return false;
  const { data, error } = await createAdminClient()
    .from("intake_items")
    .update({ status: "reading", attempts: attempts + 1, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", status)
    .eq("attempts", attempts)
    .select("id");
  if (error) throw new Error(`intake_items claim: ${error.message}`);
  return data.length === 1;
}

/** Items that got stuck. The rule is in the database (intake_due_for_retry). */
export async function itemsToRetry(): Promise<string[]> {
  const { data, error } = await createAdminClient().rpc("intake_due_for_retry").limit(5);
  if (error) throw new Error(`intake_due_for_retry: ${error.message}`);
  return (data as Array<{ id: string }>).map((row) => row.id);
}

/** Keeps the prepared images (JPEG) in the private folder. */
export async function storeImages(id: string, images: Buffer[]): Promise<void> {
  if (images.length === 0) return;
  const admin = createAdminClient();
  const paths = await Promise.all(
    images.map(async (image, i) => {
      const path = `${id}/${i + 1}.jpg`;
      const { error } = await admin.storage
        .from(BUCKET)
        .upload(path, toStorageBody(image, "image/jpeg"), { contentType: "image/jpeg", upsert: true });
      if (error) throw new Error(`intake image: ${error.message}`);
      return path;
    }),
  );
  const { error } = await admin.from("intake_items").update({ image_paths: paths }).eq("id", id);
  if (error) throw new Error(`intake_items images: ${error.message}`);
}

async function change(id: string, values: Record<string, unknown>): Promise<void> {
  const { error } = await createAdminClient()
    .from("intake_items")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(`intake_items change: ${error.message}`);
}

/** Keeps what the model read before anything is saved, so that a second attempt can continue from here. */
export async function saveReading(id: string, result: IntakeResult): Promise<void> {
  await change(id, {
    result: { events: result.events, no_event_reason: result.noEventReason },
    model: result.model,
    tokens_in: result.tokensIn,
    tokens_out: result.tokensOut,
    error: null,
  });
}

export async function finishItem(id: string, status: "done" | "no_event"): Promise<void> {
  await change(id, { status, error: null });
}

/** Which events were created from the post. */
export async function saveEventIds(id: string, eventIds: string[]): Promise<void> {
  await change(id, { event_ids: eventIds });
}

export async function saveFailure(id: string, message: string): Promise<void> {
  await change(id, { status: "failed", error: message.slice(0, 500) });
}

/** How many posts were read in the last 24 hours, for the daily limit. */
export async function readingsToday(): Promise<number> {
  const { count, error } = await createAdminClient()
    .from("intake_items")
    .select("id", { count: "exact", head: true })
    .gt("attempts", 0)
    .not("source", "in", "(calendar,page)") // no model involved, or a limit of its own
    .gte("updated_at", new Date(Date.now() - 86_400_000).toISOString());
  if (error) throw new Error(`intake_items count: ${error.message}`);
  return count ?? 0;
}

/** How many items one source delivered in the last 24 hours. */
export async function itemsToday(source: string): Promise<number> {
  const { count, error } = await createAdminClient()
    .from("intake_items")
    .select("id", { count: "exact", head: true })
    .eq("source", source)
    .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if (error) throw new Error(`intake_items count: ${error.message}`);
  return count ?? 0;
}
