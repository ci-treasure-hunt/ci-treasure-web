import { createAdminClient } from "@/lib/supabase/admin";
import { isTitleCard, titleCardFileName, titleCardText, type TitleCardEvent } from "@/lib/title-card";
import { drawTitleCard } from "@/lib/title-card-draw";
import { removeImageIfUnused, storeImageSet } from "@/lib/upload-action";

type Row = Omit<TitleCardEvent, "venue_name" | "recurrence_rule" | "series_weekday"> & {
  id: string;
  image_url: string | null;
  address: { venue_name?: string } | null;
  venues: { name: string } | null;
  event_series: { recurrence_rule: string | null } | null;
};

const COLUMNS =
  "id, short_id, title, type, discipline, start_date, end_date, start_time, end_time, city, format, self_paced, address, image_url, series_id, venues(name), event_series(recurrence_rule)";

// A weekday most dates share, so one date moved to another day doesn't claim to be the rhythm.
async function commonWeekdays(seriesIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  await Promise.all(
    seriesIds.map(async (id) => {
      const { data } = await createAdminClient().from("events").select("start_date").eq("series_id", id).eq("hide", false);
      const counts = new Array<number>(7).fill(0);
      for (const e of data ?? []) counts[new Date(`${e.start_date}T00:00:00Z`).getUTCDay()] += 1;
      result.set(id, counts.indexOf(Math.max(...counts)));
    }),
  );
  return result;
}

// I-203: every event has a picture. Gives each of these events a title card if it has no image, and
// draws the card again if the title, date, time or place on it is out of date. A picture somebody
// chose is never touched, and an unchanged card costs one lookup. Never throws: a missing picture
// must not stop an event from being saved.
//
// Runs with the admin client, so callers check first that the user may change these events.
export async function ensureTitleCards(eventIds: string[]): Promise<void> {
  const ids = [...new Set(eventIds)];
  if (!ids.length) return;
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from("events").select(COLUMNS).in("id", ids).overrideTypes<Row[], { merge: false }>();
    if (error) throw new Error(error.message);
    const rows = (data ?? []).filter((e) => !e.image_url || isTitleCard(e.image_url));
    if (!rows.length) return;

    const ruled = rows.filter((e) => e.series_id && e.event_series?.recurrence_rule).map((e) => e.series_id!);
    const weekdays = await commonWeekdays([...new Set(ruled)]);

    // Dates of a series that show the same text share one file.
    const cards = new Map<string, { text: ReturnType<typeof titleCardText>; rows: Row[] }>();
    for (const row of rows) {
      const text = titleCardText({
        ...row,
        venue_name: row.venues?.name ?? row.address?.venue_name,
        recurrence_rule: row.event_series?.recurrence_rule,
        series_weekday: row.series_id ? weekdays.get(row.series_id) : null,
      });
      const name = titleCardFileName(text);
      if (row.image_url?.endsWith(`/${name}`)) continue;
      const card = cards.get(name) ?? { text, rows: [] };
      card.rows.push(row);
      cards.set(name, card);
    }

    for (const [name, card] of cards) {
      try {
        const url = await storeImageSet(await drawTitleCard(card.text), "event-images", name, { upsert: true });
        for (const old of new Set(card.rows.map((r) => r.image_url))) {
          const change = admin
            .from("events")
            .update({ image_url: url })
            .in("id", card.rows.filter((r) => r.image_url === old).map((r) => r.id));
          // Only over what was there a moment ago, so a flyer uploaded meanwhile wins.
          const { error: updateError } = await (old ? change.eq("image_url", old) : change.is("image_url", null));
          if (updateError) throw new Error(updateError.message);
          await removeImageIfUnused(old, url);
        }
      } catch (e) {
        console.error("title card failed:", name, e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.error("title cards failed:", e instanceof Error ? e.message : e);
  }
}
