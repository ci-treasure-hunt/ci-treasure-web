// I-209: what the bot writes back. Plain text, short, and only what the sender has to know.
import { countryName } from "@/lib/countries";
import type { ListedMatch } from "@/lib/event-submit";
import type { Warning } from "@/lib/intake/check";
import type { SaveOutcome } from "@/lib/intake/save";
import type { Decision } from "@/lib/intake/telegram";
import type { ReadEvent } from "@/lib/intake/schema";

const WARNING_TEXT: Record<Warning, string> = {
  no_date: "date missing",
  bad_date: "date is not possible",
  end_before_start: "ends before it starts",
  date_passed: "is already over",
  far_future: "date is very far away",
  weekday_mismatch: "weekday does not fit the date",
  year_not_stated: "year not stated",
  no_time: "time missing",
  no_place: "city or country missing",
  no_timezone: "time zone missing",
  timezone_assumed: "time zone not stated, assumed from where the organizer is based",
  no_price: "price missing",
  no_link: "link missing",
  link_removed: "a link was not usable",
  link_not_in_text: "link read from the image, please open it once",
  contact_in_text: "contains a phone number or email address",
  contact_unusable: "a phone number or email address was not usable, maybe the country code is missing",
  contact_not_in_text: "contact read from the image, please compare",
};

export const DECISION_TEXT: Record<Exclude<Decision, "read" | "ignore">, string> = {
  only_link: "I cannot open this link. Please send the text, the flyer or a screenshot.",
  unreadable_file: "I can only read images (JPG, PNG, WebP) up to 10 MB and text. Please send a screenshot.",
};

function day(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const warningTexts = (warnings: Warning[]): string[] => warnings.map((w) => WARNING_TEXT[w]);

function matchText(match: ListedMatch, siteUrl: string): string {
  return match.status === "published" ? `${siteUrl}/events/${match.slug}` : `${match.title} (waiting for review)`;
}

export function describeEvent(event: ReadEvent, warnings: Warning[], outcome: SaveOutcome, siteUrl: string): string {
  const title = `📅 ${event.title}`;
  if (outcome.kind === "listed") return `${title}\n✅ Already listed: ${matchText(outcome.match, siteUrl)}`;
  if (outcome.kind === "not_saved") {
    const again = warnings.includes("date_passed") ? "" : " Please send the whole post again with the missing details or the flyer, in one post.";
    return `${title}\n⚠️ Not saved: ${outcome.reason.replace(/\.$/, "")}.${again}`;
  }

  const dates =
    event.end_date === event.start_date ? day(event.start_date) : `${day(event.start_date)} to ${day(event.end_date)}`;
  const times = [event.start_time, event.end_time].filter(Boolean).join(" to ");
  const zone = event.timezone && ` (${event.timezone.replace(/_/g, " ")} time)`;
  const place = event.format === "online" ? "Online" : [event.venue_name, event.city, event.country && countryName(event.country)].filter(Boolean).join(", ");
  const prices = event.prices.map((p) => {
    const until = p.valid_through ? ` until ${day(p.valid_through)}` : "";
    return `${p.amount} ${p.currency}${p.description ? ` (${p.description}${until})` : until}`;
  });
  // Only says that there are contacts. The bot does not repeat them.
  const contacts = [event.contact_email && "email", ...event.contact_phones.map((p) => p.channel)].filter(Boolean);
  const lines = [
    title,
    `${event.type.replace("_", " ")}, ${dates}${times ? `, ${times}${zone}` : ""}`,
    place && `📍 ${place}`,
    prices.length > 0 && `💶 ${prices.join(", ")}`,
    event.people.length > 0 && `👥 ${event.people.map((p) => p.name).join(", ")}`,
    ...event.links.map((link) => `🔗 ${link.url}`),
    contacts.length > 0 && `✉️ Contact saved, protected: ${[...new Set(contacts)].join(", ")}`,
    warnings.length > 0 && `⚠️ ${warningTexts(warnings).join("; ")}`,
    event.notes && `💬 ${event.notes}`,
    outcome.similar && `❓ Maybe the same as: ${matchText(outcome.similar, siteUrl)}`,
    `🆕 Saved for review, not published: ${siteUrl}/admin/events/pending/${outcome.eventId}/preview`,
  ];
  return lines.filter(Boolean).join("\n");
}
