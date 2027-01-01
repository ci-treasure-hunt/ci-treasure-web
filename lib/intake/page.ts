// I-209: opens the web pages a post links to. One plain request per page, no browser and no login, so
// Facebook, Instagram and pages behind a bot check stay closed. The text is used once and not stored.
import { fetchFollowingSafeRedirects } from "@/lib/rehost-image";
import { safeExternalUrl } from "@/lib/url-safety";

const MAX_PAGES = 2;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_TEXT = 12_000;
/** Shorter than this is a "please wait" or "enable JavaScript" page. */
const MIN_TEXT = 300;
const USER_AGENT = "Mozilla/5.0 (compatible; CITreasureHunt/1.0; +https://citreasurehunt.com)";

// They need a login, or hold no event details.
const CLOSED_HOSTS =
  /(^|\.)(facebook\.com|fb\.me|fb\.com|instagram\.com|t\.me|telegram\.me|wa\.me|whatsapp\.com|signal\.me|signal\.group|youtube\.com|youtu\.be|citreasurehunt\.com|goo\.gl|maps\.google\.com)$/;

export type Page = { url: string; text: string };

export function canOpen(url: string): boolean {
  return !CLOSED_HOSTS.test(new URL(url).hostname);
}

export function linksToOpen(text: string): string[] {
  // Addresses that are worth opening, in order, without repeats.
  const urls = (text.match(/(?:https?:\/\/|www\.)[^\s<>"'()[\]]+/gi) ?? [])
    .map((raw) => safeExternalUrl(raw.replace(/[.,;:!?]+$/, "")))
    .filter((url): url is string => url !== null && canOpen(url));
  return [...new Set(urls)].slice(0, MAX_PAGES);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", ndash: "-", mdash: "-", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", eacute: "é", egrave: "è" };
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const BLOCK = /^(p|div|li|tr|h[1-6]|br|section|article|header|footer|table|ul|ol|dt|dd|option)$/;
const SKIPPED = ["script", "style", "svg", "noscript", "template"];
const REGISTRATION = /regist|anmeld|book|buch|ticket|sign.?up|inscri|iscri|form/i;

/**
 * The readable text of a page, plus event data for search engines and the addresses of registration
 * links. Walks through the page once: pages are written by strangers, and patterns over the whole
 * page can take minutes on a prepared one. With `base`, the address of the page, every link is kept.
 */
export function htmlToText(html: string, base?: string): string {
  const lower = html.toLowerCase();
  const eventData: string[] = [];
  let out = "";
  let href = "";
  let linkStart = 0;
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open === -1) {
      out += html.slice(at);
      break;
    }
    out += html.slice(at, open);
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open);
      if (end === -1) break;
      at = end + 3;
      continue;
    }
    const close = html.indexOf(">", open);
    if (close === -1) break;
    const tag = html.slice(open + 1, Math.min(close, open + 2000));
    const name = /^\/?([a-z][a-z0-9]*)/i.exec(tag)?.[1].toLowerCase() ?? "";
    at = close + 1;
    if (SKIPPED.includes(name) && tag[0] !== "/") {
      const end = lower.indexOf(`</${name}`, at);
      if (end === -1) break;
      const content = html.slice(at, end);
      if (name === "script" && /ld\+json/i.test(tag) && /"startDate"/.test(content)) eventData.push(content.trim());
      at = end;
      continue;
    }
    if (name === "a") {
      if (tag[0] !== "/") {
        href = /\bhref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1] ?? "";
        linkStart = out.length;
      } else if (href) {
        if (base) {
          const url = /^(#|mailto:|tel:|javascript:)/i.test(href) ? null : absoluteUrl(href, base);
          if (url) out += ` (${url}) `;
        } else if (/^https?:/i.test(href) && REGISTRATION.test(`${out.slice(linkStart).slice(0, 200)} ${href}`)) out += ` (${href}) `;
        href = "";
      }
    }
    if (BLOCK.test(name)) out += "\n";
    else if (name === "td" || name === "th") out += " ";
  }
  const text = decodeEntities(out)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  return eventData.length > 0 ? `Event data of the page: ${eventData.join("\n").slice(0, 4000)}\n\n${text}` : text;
}

function absoluteUrl(href: string, base: string): string | null {
  try {
    return safeExternalUrl(new URL(decodeEntities(href), base).href);
  } catch {
    return null;
  }
}

/** The text of one page, or null if it cannot be read. `list` is for overview pages: longer, with all links. */
export async function openPage(url: string, list?: { maxText: number }): Promise<Page | null> {
  try {
    const result = await fetchFollowingSafeRedirects(url, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", USER_AGENT);
    if ("error" in result) return null;
    const { response } = result;
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.includes("html") || !response.body) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    await reader.cancel().catch(() => {});
    const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? "utf-8";
    const text = htmlToText(new TextDecoder(charset).decode(Buffer.concat(chunks)), list ? url : undefined);
    return text.length >= MIN_TEXT ? { url, text: text.slice(0, list?.maxText ?? MAX_TEXT) } : null;
  } catch {
    return null;
  }
}
