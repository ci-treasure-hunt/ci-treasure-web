"use server";

import { revalidatePath } from "next/cache";

import { requireAdminUser } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";

// I-155: hands on the publish queue (I-201). A row there means the event is approved; the
// publish-queue-tick job in the database releases it. Rows already released are never touched.

function eventIdFrom(formData: FormData) {
  const id = String(formData.get("eventId") ?? "");
  if (!id) throw new Error("Missing event id.");
  return id;
}

function refresh() {
  // The layout too: the header counts change with the queue.
  revalidatePath("/admin", "layout");
}

export async function moveToFront(formData: FormData) {
  await requireAdminUser();
  const eventId = eventIdFrom(formData);
  const db = createAdminClient();
  const { data: first, error: readError } = await db
    .from("event_publish_queue")
    .select("position")
    .is("published_at", null)
    .not("position", "is", null)
    .order("position", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  const { error } = await db
    .from("event_publish_queue")
    .update({ position: first ? (first.position as number) - 1 : 1 })
    .eq("event_id", eventId)
    .is("published_at", null);
  if (error) throw new Error(error.message);
  refresh();
}

export async function restoreAutomaticOrder(formData: FormData) {
  await requireAdminUser();
  const { error } = await createAdminClient()
    .from("event_publish_queue")
    .update({ position: null })
    .eq("event_id", eventIdFrom(formData))
    .is("published_at", null);
  if (error) throw new Error(error.message);
  refresh();
}

/** The event stays pending and shows up under New events again. */
export async function removeFromQueue(formData: FormData) {
  await requireAdminUser();
  const { error } = await createAdminClient()
    .from("event_publish_queue")
    .delete()
    .eq("event_id", eventIdFrom(formData))
    .is("published_at", null);
  if (error) throw new Error(error.message);
  refresh();
}

export async function putBack(formData: FormData) {
  await requireAdminUser();
  const { error } = await createAdminClient()
    .from("event_publish_queue")
    .update({ skipped_at: null, skip_reason: null })
    .eq("event_id", eventIdFrom(formData))
    .is("published_at", null);
  if (error) throw new Error(error.message);
  refresh();
}
