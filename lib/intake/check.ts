// Checks our code makes on what the model read. The model's own confidence is not used (I-209).
import { normalizePhoneNumber } from "@/lib/phone-contacts";
import { WEEKDAYS, type ReadEvent } from "@/lib/intake/schema";
import { safeExternalUrl } from "@/lib/url-safety";

export type Warning =
  | "no_date"
  | "bad_date"
  | "end_before_start"
  | "date_passed"
  | "far_future"
  | "weekday_mismatch"
  | "year_not_stated"
  | "no_time"
  | "no_place"
  | "no_timezone"
  | "timezone_assumed"
  | "no_price"
  | "no_link"
  | "link_removed"
  | "link_not_in_text"
  | "contact_in_text"
  | "contact_unusable"
  | "contact_not_in_text";

const FAR_FUTURE_DAYS = 550;

/** Midnight UTC of a YYYY-MM-DD date, or null if there is no such day. */
function parseDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value) ? day : null;
}

const cleanTime = (value: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : "");

/** An IANA name such as Europe/Berlin, or "". Abbreviations such as EST ignore summer time. */
function cleanTimezone(value: string): string {
  const name = value.trim();
  if (name !== "UTC" && !name.includes("/")) return "";
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return name;
  } catch {
    return "";
  }
}

/** A phone number or email address. Dates such as 2027-01-15 are not phone numbers. */
function hasContact(text: string): boolean {
  return /\+?\d[\d ()-]{8,}\d/.test(text.replace(/\d{4}-\d{2}-\d{2}/g, "date")) || /[\w.+-]+@[\w-]+\.\w/.test(text);
}

/** Drops values that are not usable and says what an editor has to look at. */
export function checkEvent(event: ReadEvent, sentOn: string, sourceText: string): { event: ReadEvent; warnings: Warning[] } {
  const warnings = new Set<Warning>();
  const checked: ReadEvent = {
    ...event,
    start_time: cleanTime(event.start_time),
    end_time: cleanTime(event.end_time),
    end_date: event.end_date || event.start_date,
    // For an event at a place, saving works out the time zone from the place.
    timezone: event.format === "online" ? cleanTimezone(event.timezone) : "",
  };

  const start = parseDay(checked.start_date);
  const end = parseDay(checked.end_date);
  if (!checked.start_date) warnings.add("no_date");
  else if (!start || !end) warnings.add("bad_date");
  else {
    const sent = parseDay(sentOn);
    if (end < start) warnings.add("end_before_start");
    if (sent && end < sent) warnings.add("date_passed");
    if (sent && start.getTime() - sent.getTime() > FAR_FUTURE_DAYS * 86_400_000) warnings.add("far_future");
    if (event.start_weekday && WEEKDAYS[start.getUTCDay()] !== event.start_weekday) warnings.add("weekday_mismatch");
    if (event.end_weekday && WEEKDAYS[end.getUTCDay()] !== event.end_weekday) warnings.add("weekday_mismatch");
    if (!event.year_stated && !event.recurring) warnings.add("year_not_stated");
  }
  if (!checked.start_time) warnings.add("no_time");
  if (checked.format === "in_person" && (!checked.city || !checked.country)) warnings.add("no_place");
  if (checked.format === "online") {
    if (!checked.timezone) warnings.add("no_timezone");
    else if (!event.timezone_stated) warnings.add("timezone_assumed");
  }

  checked.prices = event.prices.filter((p) => p.amount >= 0 && /^[A-Za-z]{3}$/.test(p.currency));
  if (checked.prices.length === 0) warnings.add("no_price");

  checked.links = [];
  for (const link of event.links) {
    const url = safeExternalUrl(link.url);
    if (!url) {
      warnings.add("link_removed");
      continue;
    }
    // A link read from an image can contain a reading mistake, so the editor has to open it.
    const host = new URL(url).hostname.replace(/^www\./, "");
    if (!sourceText.toLowerCase().includes(host)) warnings.add("link_not_in_text");
    checked.links.push({ ...link, url });
  }
  if (checked.links.length === 0) warnings.add("no_link");
  if (hasContact(`${event.title} ${event.description} ${event.price_notes} ${event.notes}`)) warnings.add("contact_in_text");

  // Contacts go into the protected fields. A digit or letter misread from an image reaches a stranger.
  const digits = sourceText.replace(/\D/g, "");
  const email = event.contact_email.trim();
  checked.contact_email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
  if (email && !checked.contact_email) warnings.add("contact_unusable");
  if (checked.contact_email && !sourceText.toLowerCase().includes(email.toLowerCase())) warnings.add("contact_not_in_text");
  checked.contact_phones = [];
  for (const phone of event.contact_phones) {
    const number = normalizePhoneNumber(phone.number);
    if (!number) {
      warnings.add("contact_unusable");
      continue;
    }
    if (!digits.includes(number)) warnings.add("contact_not_in_text");
    checked.contact_phones.push({ channel: phone.channel, number: `+${number}` });
  }

  return { event: checked, warnings: [...warnings] };
}
