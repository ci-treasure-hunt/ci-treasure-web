// I-209 step 5: turns a checked event into a pending event in the review queue. Nothing here
// publishes. Uses the same validation and saving as the website and the MCP connector.
import { randomUUID } from "node:crypto";

import { findListedEvents, insertSubmittedEvent, type ListedMatch } from "@/lib/event-submit";
import type { Warning } from "@/lib/intake/check";
import type { ReadEvent } from "@/lib/intake/schema";
import { createEmptyOrganizerEventFormData, validateOrganizerEvent, type OrganizerEventFormData } from "@/lib/organizer-events";
import { findPageImage } from "@/lib/rehost-image";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureTitleCards } from "@/lib/title-card-store";
import { storeImageSet } from "@/lib/upload-action";
import { findMatchingVenue } from "@/lib/venue-records";

export type SaveOutcome =
  | { kind: "listed"; match: ListedMatch }
  | { kind: "saved"; eventId: string; similar: ListedMatch | null }
  | { kind: "not_saved"; reason: string };

/** What makes an event unusable for the review queue. Everything else is only a remark. */
const BLOCKING: Partial<Record<Warning, string>> = {
  no_date: "I found no date",
  bad_date: "the date is not possible",
  end_before_start: "it ends before it starts",
  date_passed: "it is already over",
  no_place: "the city or country is missing",
  no_timezone: "it is online and I found no time zone",
};

export function blockingReason(warnings: Warning[]): string | null {
  const found = warnings.find((w) => BLOCKING[w]);
  return found ? BLOCKING[found]! : null;
}

/**
 * True if the match is certainly the same event. The same link alone is not enough: teachers use one
 * homepage for all their workshops. Neither is the same title and day: "Contact Jam" is in many cities.
 */
export function isSameEvent(match: ListedMatch, matchCountry: string | null, event: ReadEvent): boolean {
  if (match.match === "similar_title_nearby" || match.startDate !== event.start_date) return false;
  return !matchCountry || !event.country || matchCountry.toUpperCase() === event.country.toUpperCase();
}

async function findMatches(event: ReadEvent): Promise<{ same: ListedMatch | null; similar: ListedMatch | null }> {
  const [first, ...others] = event.links.map((link) => link.url);
  const matches = await findListedEvents({ sourceUrl: first, title: event.title, startDate: event.start_date, fuzzy: true });
  for (const url of others) {
    for (const match of await findListedEvents({ sourceUrl: url, title: "", startDate: event.start_date })) {
      const known = matches.findIndex((m) => m.shortId === match.shortId);
      if (known === -1) matches.push(match);
      else if (matches[known].match === "similar_title_nearby") matches[known] = match;
    }
  }
  if (matches.length === 0) return { same: null, similar: null };
  const { data, error } = await createAdminClient()
    .from("events")
    .select("short_id, country")
    .in("short_id", matches.map((m) => m.shortId));
  if (error) throw new Error(`events: ${error.message}`);
  const countries = new Map(data.map((row) => [row.short_id as string, row.country as string | null]));
  const same = matches.find((m) => isSameEvent(m, countries.get(m.shortId) ?? null, event)) ?? null;
  // A shared homepage says nothing by itself, so only matches close in time are worth a remark.
  const similar = matches.find((m) => m.match !== "same_link" || m.startDate === event.start_date) ?? null;
  return { same, similar };
}

type Person = ReadEvent["people"][number];

/** Listed people with exactly this full name. A single first name or a name we have twice is not linked. */
async function matchPeople(people: Person[]): Promise<{ linked: Array<Person & { id: string }>; unlisted: Person[] }> {
  const full = people.filter((p) => p.name.trim().includes(" "));
  if (full.length === 0) return { linked: [], unlisted: people };
  const { data, error } = await createAdminClient()
    .from("profiles")
    .select("id, name")
    .eq("visibility", "public")
    .in("name", full.map((p) => p.name.trim()));
  if (error) throw new Error(`profiles: ${error.message}`);
  const linked: Array<Person & { id: string }> = [];
  const unlisted: Person[] = [];
  for (const person of people) {
    const hits = data.filter((row) => row.name === person.name.trim());
    if (hits.length === 1) linked.push({ ...person, id: hits[0].id as string });
    else unlisted.push(person);
  }
  return { linked, unlisted };
}

export function toFormData(event: ReadEvent, venueId: string | null, linked: Array<Person & { id: string }>): OrganizerEventFormData {
  const online = event.format === "online";
  const once = <T extends { profileId: string }>(items: T[]) => items.filter((item, i) => items.findIndex((x) => x.profileId === item.profileId) === i);
  return {
    ...createEmptyOrganizerEventFormData(),
    title: event.title.trim(),
    type: event.type,
    startDate: event.start_date,
    endDate: event.end_date,
    startTime: event.start_time,
    endTime: event.end_time,
    format: event.format,
    timezone: event.timezone,
    city: online ? "" : event.city.trim(),
    country: online ? "" : event.country.trim().toUpperCase(),
    venueId: online ? null : venueId,
    venueName: online ? "" : event.venue_name.trim(),
    venueAddress: online ? "" : event.venue_address.trim(),
    description: event.description.trim(),
    level: event.level,
    languages: event.languages,
    features: event.features,
    discipline: event.practices.length > 0 ? event.practices.slice(0, 3) : ["contact_improvisation"],
    priceItems: event.prices.map((p) => ({
      amount: String(p.amount),
      currency: p.currency.toUpperCase(),
      description: p.description,
      validFrom: p.valid_from,
      validThrough: p.valid_through,
    })),
    priceNotes: event.price_notes,
    // Stored apart from the event and shown to visitors only after a bot check.
    contactEmail: event.contact_email,
    phoneContacts: event.contact_phones.map((p) => ({ ...p, label: "" })),
    linkItems: event.links.map((link) => ({ type: link.type, url: link.url })),
    teachers: once(linked.filter((p) => p.role !== "organizer").map((p) => ({ profileId: p.id, name: "", role: p.role }))),
    organizers: once(linked.filter((p) => p.role === "organizer").map((p) => ({ profileId: p.id, name: "", role: "lead" }))),
  };
}

/** The flyer as the event's image, or a title card if that fails. Never throws. */
async function addImage(eventId: string, image: Buffer): Promise<boolean> {
  try {
    const url = await storeImageSet(image, "event-images", `${randomUUID()}.jpg`);
    const { error } = await createAdminClient().from("events").update({ image_url: url }).eq("id", eventId).is("image_url", null);
    if (error) throw new Error(error.message);
    return true;
  } catch (error) {
    console.error("[intake] event image failed:", error instanceof Error ? error.message : error);
    await ensureTitleCards([eventId]);
    return false;
  }
}

/**
 * Saves one event as pending, unless we have it already or something essential is missing.
 * `image` is the flyer, or null if it is not clear which image belongs to the event.
 */
export async function saveEvent(input: {
  event: ReadEvent;
  warnings: Warning[];
  /** Remarks for the reviewer in words, e.g. "price missing". */
  remarks: string[];
  sourceText: string;
  image: Buffer | null;
  /** The event's web page, if we could open one. Its preview image is used when there is no flyer. */
  pageUrl: string | null;
}): Promise<SaveOutcome> {
  const { event, warnings, image } = input;
  const reason = blockingReason(warnings);
  if (reason) return { kind: "not_saved", reason };

  const { same, similar } = await findMatches(event);
  if (same) return { kind: "listed", match: same };

  const [{ linked, unlisted }, venue] = await Promise.all([
    matchPeople(event.people),
    event.format === "in_person" && event.venue_name.trim()
      ? findMatchingVenue({ name: event.venue_name, city: event.city, country: event.country, lat: null, lng: null })
      : null,
  ]);
  const data = toFormData(event, venue?.id ?? null, linked);
  if (!image && input.pageUrl) data.imageUrl = (await findPageImage(input.pageUrl)) ?? "";
  const invalid = validateOrganizerEvent(data);
  if (invalid) return { kind: "not_saved", reason: invalid };

  const admin = createAdminClient();
  const result = await insertSubmittedEvent(data, {
    db: admin,
    userId: null,
    profile: null,
    roles: [],
    source: "intake",
    forcePending: true,
    deferPublish: image !== null, // only skips the title card, because the flyer follows
  });
  if (!result.ok) return { kind: "not_saved", reason: result.error };
  const hasImage = image ? await addImage(result.eventId, image) : false;

  const notes = [
    event.notes,
    input.remarks.length > 0 && `To check: ${input.remarks.join("; ")}.`,
    similar && `Possible duplicate: ${similar.title}, ${similar.startDate} (${similar.shortId}, ${similar.status}).`,
    event.recurring && "Repeats regularly. Only the next date was saved.",
    linked.length > 0 && `Linked by name, please check: ${linked.map((p) => p.name).join(", ")}.`,
    venue && `Venue linked by name, please check: ${venue.name}.`,
    result.warning,
    input.sourceText && `\nOriginal post:\n${input.sourceText}`,
  ];
  const { error } = await admin.from("event_submissions").insert({
    event_id: result.eventId,
    roles: [],
    source_url: event.links[0]?.url ?? null,
    pasted_text: notes.filter(Boolean).join("\n").slice(0, 5000) || null,
    agent_details: {
      imageSource: hasImage ? "sent" : data.imageUrl ? "page_preview" : "none",
      unlistedPeople: unlisted.length > 0 ? unlisted : undefined,
      unlistedVenue:
        !venue && event.venue_name.trim()
          ? { name: event.venue_name.trim(), address: event.venue_address.trim() || undefined }
          : undefined,
    },
  });
  if (error) console.error("[intake] event_submissions insert failed:", error.message);
  return { kind: "saved", eventId: result.eventId, similar };
}
