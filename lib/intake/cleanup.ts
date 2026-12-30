// I-209: deletes the original text and flyer copies 30 days after a post came in, or after the last of
// its events was published or rejected. The rule itself is in the database (intake_due_for_deletion).
import { createAdminClient } from "@/lib/supabase/admin";

export async function deleteOldContent(): Promise<number> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("intake_due_for_deletion").limit(50);
  if (error) throw new Error(`intake_due_for_deletion: ${error.message}`);
  let deleted = 0;
  for (const item of data as Array<{ id: string; image_paths: string[]; event_ids: string[] }>) {
    // The row is marked last, so anything that fails here is tried again.
    if (item.image_paths.length > 0) {
      const { error: imageError } = await admin.storage.from("intake-images").remove(item.image_paths);
      if (imageError) throw new Error(`intake images: ${imageError.message}`);
    }
    if (item.event_ids.length > 0) {
      const { error: noteError } = await admin.from("event_submissions").update({ pasted_text: null }).in("event_id", item.event_ids);
      if (noteError) throw new Error(`event_submissions: ${noteError.message}`);
    }
    const { error: rowError } = await admin
      .from("intake_items")
      .update({ parts: [], image_paths: [], result: null, sender_key: null, error: null, content_deleted_at: new Date().toISOString() })
      .eq("id", item.id);
    if (rowError) throw new Error(`intake_items: ${rowError.message}`);
    deleted += 1;
  }
  return deleted;
}
