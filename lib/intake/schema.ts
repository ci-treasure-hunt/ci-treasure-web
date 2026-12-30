// I-209: what the event intake machine reads from a post or flyer. Field names and option lists are
// those of submit_event (lib/mcp/submit.ts), so a result can go through the same validation and
// saving. Unknown is always "" or [], never null: structured outputs allow few nullable fields.
import { z } from "zod";

import { EVENT_TYPE_OPTIONS, LINK_TYPE_OPTIONS } from "@/lib/admin-events";
import { EVENT_FEATURES } from "@/lib/event-features";
import { LEVEL_OPTIONS } from "@/lib/organizer-events";
import { PHONE_CONTACT_CHANNELS } from "@/lib/phone-contacts";
import { SELF_SELECTABLE_PRACTICES } from "@/lib/practices";

type Options = [string, ...string[]];

export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
const PRINTED_WEEKDAY = z.enum(["", ...WEEKDAYS]);

export const readEventSchema = z.object({
  title: z.string(),
  type: z.enum(EVENT_TYPE_OPTIONS as unknown as Options),
  start_date: z.string().describe("YYYY-MM-DD, or empty if no day is stated."),
  end_date: z.string().describe("Last day, YYYY-MM-DD. Same as start_date for a one-day event."),
  start_weekday: PRINTED_WEEKDAY.describe("Weekday the source itself names for the first day. Empty if it names none. Never work it out."),
  end_weekday: PRINTED_WEEKDAY.describe("Weekday the source itself names for the last day. Empty if it names none."),
  year_stated: z.boolean().describe("True only if the source states the year of the event."),
  recurring: z.boolean().describe("True for a regular drop-in jam or class, e.g. every Tuesday."),
  start_time: z.string().describe("HH:MM, 24-hour, on the first day. Empty if not stated."),
  end_time: z.string().describe("HH:MM, 24-hour, on the last day. Empty if not stated."),
  format: z.enum(["in_person", "online"]),
  timezone: z
    .string()
    .describe("Only for online events: IANA name of the time zone the times are given in, e.g. Europe/Berlin. Otherwise empty."),
  timezone_stated: z.boolean().describe("True only if the source itself names the time zone, e.g. CET, EST or Berlin time."),
  city: z.string().describe("English name of the city. Empty if not stated."),
  country: z.string().describe("ISO code, e.g. DE. May follow from a city that is clearly identifiable. Otherwise empty."),
  venue_name: z.string(),
  venue_address: z.string(),
  practices: z.array(z.enum(SELF_SELECTABLE_PRACTICES)),
  description: z.string(),
  prices: z.array(
    z.object({
      amount: z.number().describe("In normal units, e.g. 350 for 350 EUR."),
      currency: z.string().describe("ISO code, e.g. EUR."),
      description: z.string().describe("What this price is for. Dates go in valid_from and valid_through."),
      valid_from: z.string().describe("YYYY-MM-DD, only if stated, otherwise empty."),
      valid_through: z.string().describe("YYYY-MM-DD, only if stated, otherwise empty."),
    }),
  ),
  price_notes: z.string(),
  links: z.array(z.object({ type: z.enum(LINK_TYPE_OPTIONS), url: z.string() })),
  features: z.array(z.enum(EVENT_FEATURES.map((f) => f.slug) as Options)),
  level: z.enum(LEVEL_OPTIONS as unknown as Options),
  languages: z.array(z.string()).describe("ISO 639-1 codes of the teaching languages, only if the source names them."),
  people: z.array(
    z.object({ name: z.string(), role: z.enum(["teacher", "musician", "facilitator", "guest", "organizer"]) }),
  ),
  contact_email: z.string().describe("Email address the source gives for registration or questions. Empty if none."),
  contact_phones: z
    .array(
      z.object({
        channel: z.enum(PHONE_CONTACT_CHANNELS).describe("phone, unless the source names WhatsApp, Telegram or Signal for this number."),
        number: z.string().describe("As written, with the country code only if the source has it."),
      }),
    )
    .describe("Numbers the source gives for registration or questions."),
  notes: z.string().describe("For the reviewer, in English: what is unclear or contradictory. Empty if nothing is."),
});

export const readResultSchema = z.object({
  events: z.array(readEventSchema),
  no_event_reason: z.string().describe("If events is empty: why, in one short sentence. Otherwise empty."),
});

export type ReadEvent = z.infer<typeof readEventSchema>;
export type ReadResult = z.infer<typeof readResultSchema>;
