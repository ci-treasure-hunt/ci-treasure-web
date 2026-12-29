import { cache } from "react";

import { createAdminClient } from "@/lib/supabase/admin";

// What waits for an admin. Shared by the admin header and the start page, counted once per request.
// null = the count failed, which must not look like "nothing to do".
export type ReviewQueue = { href: string; label: string; count: number | null };

type CountResult = PromiseLike<{ count: number | null; error: { message: string } | null }>;

async function count(query: CountResult): Promise<number | null> {
  try {
    const { count: n, error } = await query;
    if (error) {
      console.error("admin count failed:", error.message);
      return null;
    }
    return n ?? 0;
  } catch (e) {
    console.error("admin count failed:", e);
    return null;
  }
}

/** Events approved for timed publishing that have not been released or skipped yet. */
export async function getWaitingQueueIds(): Promise<Set<string>> {
  const { data, error } = await createAdminClient()
    .from("event_publish_queue")
    .select("event_id")
    .is("published_at", null)
    .is("skipped_at", null);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.event_id as string));
}

// Counted in review units, matching the pending queue: a series' pending dates are one card there
// (I-171), so they count once here too. Events already in the publish queue are approved.
async function pendingEvents(): Promise<{ units: number | null; series: number }> {
  try {
    const [{ data, error }, waiting] = await Promise.all([
      createAdminClient().from("events").select("id, series_id").eq("status", "pending"),
      getWaitingQueueIds(),
    ]);
    if (error) throw new Error(error.message);
    const rows = (data ?? []).filter((r) => !waiting.has(r.id as string));
    const seriesIds = new Set(rows.map((r) => r.series_id as string | null).filter(Boolean));
    return { units: rows.filter((r) => !r.series_id).length + seriesIds.size, series: seriesIds.size };
  } catch (e) {
    console.error("admin count failed:", e);
    return { units: null, series: 0 };
  }
}

export const getAdminCounts = cache(async (): Promise<{ queues: ReviewQueue[]; pendingSeries: number }> => {
  const db = createAdminClient();
  const head = { count: "exact", head: true } as const;
  const [events, profiles, claims, eventClaims, photos, communities, edits, communityPhotos, reports] = await Promise.all([
    pendingEvents(),
    // Same filter as getPendingProfiles, which lists people suggested by an organizer too.
    count(
      db.from("profiles").select("id", head).eq("visibility", "shadow").in("source", ["self_submitted", "organizer_submitted"]),
    ),
    count(db.from("profiles").select("id", head).not("claim_pending_user_id", "is", null)),
    count(db.from("event_claims").select("id", head).eq("status", "pending")),
    count(db.from("profiles").select("id", head).eq("image_status", "pending").not("image_url", "is", null)),
    count(db.from("communities").select("id", head).eq("status", "pending").is("deleted_at", null)),
    count(db.from("community_edit_suggestions").select("id", head).eq("status", "open")),
    count(db.from("community_photo_submissions").select("id", head).eq("status", "pending")),
    count(db.from("reports").select("id", head).eq("status", "open")),
  ]);

  return {
    pendingSeries: events.series,
    queues: [
      { href: "/admin/events/pending", label: "New events", count: events.units },
      { href: "/admin/profiles/pending", label: "New profiles", count: profiles },
      { href: "/admin/claims#profile-claims", label: "Profile claims", count: claims },
      { href: "/admin/claims#event-claims", label: "Event claims", count: eventClaims },
      { href: "/admin/profile-photos", label: "Profile photos", count: photos },
      { href: "/admin/communities/pending", label: "New communities", count: communities },
      { href: "/admin/communities/edits", label: "Community edits", count: edits },
      { href: "/admin/communities/photos", label: "Community photos", count: communityPhotos },
      { href: "/admin/reports", label: "Reports", count: reports },
    ],
  };
});
