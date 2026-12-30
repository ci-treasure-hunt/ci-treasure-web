// I-173: how often a link on an event page is used. The number organizers care about, and the one no
// analytics tool gives us, is how many people went on to their registration page.
//
// Two ways in, one row each in event_link_clicks:
//   - On our own pages the link keeps its real address (organizers keep their backlink and see us as
//     the referrer) and the browser reports the click with sendBeacon: components/tracked-link.tsx.
//   - In posts and emails, where nothing of ours runs, use /go/<short_id>?src=telegram. It counts and
//     forwards to the address stored on the event.
//
// Logged: event, link type, source, time. Never an IP address, user agent, account or cookie.

/** Where the click came from. Add a source here before using it; anything else counts as "other". */
export const CLICK_SOURCES = ["web", "telegram", "facebook", "instagram", "newsletter", "other"] as const;
export type ClickSource = (typeof CLICK_SOURCES)[number];

export function clickSource(raw: string | null | undefined): ClickSource {
  return (CLICK_SOURCES as readonly string[]).includes(raw ?? "") ? (raw as ClickSource) : "other";
}

/** Link preview fetchers, crawlers and scripts. Every post makes the app fetch the link once, which is no visitor. */
const BOT_PATTERN =
  /(?<!cu)bot(?:\b|\/)|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|meta-external|whatsapp|skypeuripreview|embedly|vkshare|headless|lighthouse|curl|wget|python|axios|node-fetch|undici|go-http|java\/|okhttp|scanner|proofpoint|barracuda|mimecast/i;

export function isLikelyBot(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT_PATTERN.test(userAgent);
}

export type StoredLink = { type: string; url: string };

/**
 * The stored link a /go address leads to. Without a type: registration, else the website, else the
 * first link. The address itself never carries a destination, so it can't be used to send people
 * somewhere else. Expects the output of normalizeLinkItems (checked URLs).
 */
export function pickLink(links: readonly StoredLink[], type?: string | null): StoredLink | null {
  if (type) return links.find((l) => l.type === type) ?? null;
  return links.find((l) => l.type === "registration") ?? links.find((l) => l.type === "website") ?? links[0] ?? null;
}

/**
 * Adds our name as utm_source, so the organizer's own analytics show the visit. Existing utm tags
 * stay as they are. Left out for form and chat services, which ignore them or, like a signed
 * checkout link, may break on extra parameters.
 */
const NO_UTM_HOSTS = /(^|\.)(forms\.gle|docs\.google\.com|t\.me|wa\.me|chat\.whatsapp\.com|instagram\.com|facebook\.com|fb\.me|stripe\.com|paypal\.(com|me))$/i;

export function withUtm(raw: string, campaign: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  if (NO_UTM_HOSTS.test(url.hostname) || [...url.searchParams.keys()].some((k) => k.toLowerCase().startsWith("utm_"))) return raw;
  // Appended to the text instead of url.toString(), which would re-encode the organizer's own query.
  const [beforeHash, ...hash] = raw.split("#");
  const joiner = beforeHash.includes("?") ? (/[?&]$/.test(beforeHash) ? "" : "&") : "?";
  const tagged = `${beforeHash}${joiner}utm_source=citreasurehunt&utm_medium=referral&utm_campaign=${encodeURIComponent(campaign)}`;
  return hash.length ? `${tagged}#${hash.join("#")}` : tagged;
}

export type ClickRow = { event_id: string; link_type: string; source: string; created_at: string };

export type EventClicks = {
  eventId: string;
  total: number;
  registration: number;
  last30: number;
  bySource: Partial<Record<string, number>>;
};

/** Per event, most registration clicks first. `since30` is an ISO timestamp. */
export function summarizeClicks(rows: readonly ClickRow[], since30: string): EventClicks[] {
  const byEvent = new Map<string, EventClicks>();
  for (const row of rows) {
    const entry = byEvent.get(row.event_id) ?? { eventId: row.event_id, total: 0, registration: 0, last30: 0, bySource: {} };
    entry.total += 1;
    if (row.link_type === "registration") entry.registration += 1;
    if (Date.parse(row.created_at) >= Date.parse(since30)) entry.last30 += 1;
    entry.bySource[row.source] = (entry.bySource[row.source] ?? 0) + 1;
    byEvent.set(row.event_id, entry);
  }
  return [...byEvent.values()].sort((a, b) => b.registration - a.registration || b.total - a.total);
}
