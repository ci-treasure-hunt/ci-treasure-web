/**
 * I-173: the click counter. A /go address must never lead anywhere but a stored link, preview
 * fetchers must not count, and tagging must not break an organizer's address.
 *
 * Run:  npx tsx tests/unit/link-clicks.check.ts        (exits non-zero on failure)
 */
import { clickSource, isLikelyBot, pickLink, summarizeClicks, withUtm } from "@/lib/link-clicks";

let failed = 0;
function check(label: string, ok: boolean) {
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
}

const links = [
  { type: "website", url: "https://a.org/" },
  { type: "registration", url: "https://a.org/book" },
];
check("registration wins without a type", pickLink(links)?.url === "https://a.org/book");
check("website is next", pickLink([{ type: "video", url: "https://v" }, links[0]])?.type === "website");
check("asked type", pickLink(links, "website")?.url === "https://a.org/");
check("unknown type leads nowhere", pickLink(links, "https://evil.com") === null);
check("no links", pickLink([]) === null);

check("known source", clickSource("telegram") === "telegram");
check("unknown source is other", clickSource("<script>") === "other" && clickSource(null) === "other");

const bots = [
  "TelegramBot (like TwitterBot)",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "WhatsApp/2.23.20.0",
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "curl/8.4.0",
  "",
];
check("bots are recognized", bots.every(isLikelyBot));
const people = [
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
  // In-app browsers: real people following a post.
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0",
  "Mozilla/5.0 (Linux; Android 14; CUBOT X70) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36 [FBAN/FB4A;FBAV/440.0]",
];
for (const ua of people) check(`person: ${ua.slice(12, 50)}`, !isLikelyBot(ua));

check("utm added", withUtm("https://a.org/book", "SR27") === "https://a.org/book?utm_source=citreasurehunt&utm_medium=referral&utm_campaign=SR27");
check("utm after a query, before the hash", withUtm("https://a.org/?x=a%20b#top", "Ab") === "https://a.org/?x=a%20b&utm_source=citreasurehunt&utm_medium=referral&utm_campaign=Ab#top");
check("own utm stays", withUtm("https://a.org/?utm_source=x", "Ab") === "https://a.org/?utm_source=x");
check("forms untouched", withUtm("https://forms.gle/abc", "Ab") === "https://forms.gle/abc" && withUtm("https://docs.google.com/forms/d/1", "Ab") === "https://docs.google.com/forms/d/1");
check("lookalike host is tagged", withUtm("https://notpaypal.com/x", "Ab").includes("utm_source"));

const row = (event_id: string, link_type: string, source: string, created_at: string) => ({ event_id, link_type, source, created_at });
const sums = summarizeClicks(
  [
    row("a", "website", "web", "2026-12-01T00:00:00+00:00"),
    row("a", "website", "web", "2026-10-01T00:00:00+00:00"),
    row("b", "registration", "telegram", "2026-12-02T00:00:00+00:00"),
  ],
  "2026-11-30T00:00:00.000Z",
);
check("registration clicks lead", sums[0].eventId === "b" && sums[0].registration === 1);
check("30 days", sums[1].total === 2 && sums[1].last30 === 1);
check("by source", sums[1].bySource.web === 2);

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
