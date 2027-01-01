// I-209 A6: one event from a public calendar, sent by the weekly scan (collector/ in the private repo).
// Calendar entries are structured already, so no language model is involved. They rarely have more than a
// title, days and a place: the rest is added in review. Saves pending events only.
import { createHash, createHmac } from "node:crypto";

import { z } from "zod";

import { guessLinkType } from "@/lib/event-submit";
import { warningTexts } from "@/lib/intake/answer";
import { checkEvent } from "@/lib/intake/check";
import { htmlToText, linksToOpen } from "@/lib/intake/page";
import { findPlace, type Place } from "@/lib/intake/place";
import { saveEvent } from "@/lib/intake/save";
import type { ReadEvent } from "@/lib/intake/schema";
import { claimItem, finishItem, loadItem, saveEventIds, saveFailure, storePart } from "@/lib/intake/store";
import { safeExternalUrl } from "@/lib/url-safety";

const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** One line of ics_events_scraped.json, as the collector writes it. */
export const calendarEntrySchema = z.object({
  title: z.string().trim().min(1).max(300),
  start_date: DAY,
  end_date: DAY,
  location: z.string().max(1000),
  description: z.string().max(5000),
  url: z.string().max(2000),
  source: z.string().min(1).max(200),
  region: z.string().max(200),
  practice: z.string().regex(/^[a-z_]{3,40}$/),
});

export type CalendarEntry = z.infer<typeof calendarEntrySchema>;

export type CalendarOutcome = { outcome: "saved" | "listed" | "not_saved" | "known"; detail: string };

/** Both sides hold the service role key, so there is no extra secret to set up or to lose. */
export function collectorSecret(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createHmac("sha256", key).update("intake-collector").digest("hex");
}

/** The same entry always gets the same name, so it is saved only once. */
export function entryRef(entry: CalendarEntry): string {
  const key = [entry.source, entry.start_date, entry.title.toLowerCase(), entry.location.toLowerCase()].join("|");
  return `calendar:${createHash("sha256").update(key).digest("hex").slice(0, 32)}`;
}

/** "[Utrecht] Weekend workshop" gives the title and the city in front of it. */
export function splitTitle(raw: string): { title: string; place: string } {
  const match = /^\s*\[([^\]]{2,40})\]\s*(.+)$/.exec(raw);
  return match ? { title: match[2].trim(), place: match[1].trim() } : { title: raw.trim(), place: "" };
}

/** A first suggestion from the title. Everything of several days that says nothing else is a workshop. */
export function guessType(title: string): ReadEvent["type"] {
  if (/festival|\bfest\b/i.test(title)) return "festival";
  if (/retreat|residential/i.test(title)) return "retreat";
  if (/intensive|intensiv\b/i.test(title)) return "intensive";
  if (/training|teacher course/i.test(title)) return "training";
  if (/\bcamp\b/i.test(title)) return "camp";
  if (/jam\b/i.test(title) && !/workshop|class/i.test(title)) return "long_jam";
  return "workshop";
}

const ONLINE = /\b(zoom|online|livestream|google meet)\b/i;

export const looksOnline = (entry: CalendarEntry): boolean => ONLINE.test(`${entry.title} ${entry.location}`);

/** The entry's own link, or the first one in its text. */
export function entryLink(entry: CalendarEntry): string | null {
  return safeExternalUrl(entry.url) ?? linksToOpen(entry.description)[0] ?? null;
}

/** "Dance Base, 14 Example Street" is an address, "Dance Base" a name, and "Utrecht" only repeats the city. */
export function venueFields(location: string, city: string): { venue_name: string; venue_address: string } {
  const text = location.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!text || text.split(",")[0].trim().toLowerCase() === city.toLowerCase()) return { venue_name: "", venue_address: "" };
  return /[\d,]/.test(text) ? { venue_name: "", venue_address: text } : { venue_name: text, venue_address: "" };
}

export function toReadEvent(entry: CalendarEntry, place: Place | null): ReadEvent {
  const url = entryLink(entry);
  return {
    title: splitTitle(entry.title).title,
    type: guessType(entry.title),
    start_date: entry.start_date,
    end_date: entry.end_date,
    start_weekday: "",
    end_weekday: "",
    year_stated: true,
    recurring: false,
    start_time: "",
    end_time: "",
    format: "in_person",
    timezone: "",
    timezone_stated: false,
    city: place?.city ?? "",
    country: place?.country ?? "",
    ...venueFields(place?.source === "location" ? entry.location : "", place?.city ?? ""),
    // From our own source list. It can hold practices that the forms do not offer.
    practices: [entry.practice as ReadEvent["practices"][number]],
    // The original text goes into the review notes: it can hold phone numbers and is often not in English.
    description: "",
    prices: [],
    price_notes: "",
    links: url ? [{ type: guessLinkType(url) as ReadEvent["links"][number]["type"], url }] : [],
    features: [],
    level: "",
    languages: [],
    people: [],
    contact_email: "",
    contact_phones: [],
    notes: "",
  };
}

const PLACE_REMARK: Record<Place["source"], string | null> = {
  location: null,
  title: "the city is taken from the title",
  region: "the calendar entry names no city, this is only where the calendar is from",
};

function entryText(entry: CalendarEntry): string {
  return [`Calendar: ${entry.source}`, entry.title, `${entry.start_date} to ${entry.end_date}`, entry.location, entry.url, htmlToText(entry.description)]
    .filter(Boolean)
    .join("\n");
}

/** Saves one calendar entry as a pending event, once. Throws on technical problems, so it can be sent again. */
export async function processEntry(entry: CalendarEntry): Promise<CalendarOutcome> {
  if (looksOnline(entry)) return { outcome: "not_saved", detail: "it seems to be online" };
  const today = new Date().toISOString().slice(0, 10);
  const sourceText = entryText(entry);
  const id = await storePart("calendar", entryRef(entry), today, { id: 1, text: sourceText, file_id: null });
  const item = await loadItem(id);
  if (!item || item.status === "done" || item.status === "no_event") return { outcome: "known", detail: "" };
  if (!(await claimItem(id, item.status, item.attempts))) return { outcome: "known", detail: "being handled" };

  try {
    const place = await findPlace({ location: entry.location, title: splitTitle(entry.title).place, region: entry.region });
    const { event, warnings } = checkEvent(toReadEvent(entry, place), today, sourceText);
    const remark = place && PLACE_REMARK[place.source];
    const outcome = await saveEvent({
      event,
      warnings,
      remarks: ["type guessed from the title", "description missing", ...(remark ? [remark] : []), ...warningTexts(warnings)],
      sourceText,
      image: null,
      pageUrl: entryLink(entry),
    });
    if (outcome.kind === "saved") await saveEventIds(id, [outcome.eventId]);
    await finishItem(id, outcome.kind === "saved" ? "done" : "no_event");
    if (outcome.kind === "saved") return { outcome: "saved", detail: outcome.similar ? `similar to ${outcome.similar.shortId}` : "" };
    if (outcome.kind === "listed") return { outcome: "listed", detail: outcome.match.shortId };
    return { outcome: "not_saved", detail: outcome.reason };
  } catch (error) {
    await saveFailure(id, error instanceof Error ? error.message : String(error));
    throw error;
  }
}
