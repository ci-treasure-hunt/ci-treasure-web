/**
 * I-183: the event list for other people's websites. Mostly that no database text can break out of
 * the HTML, and that the parts pasted snippets rely on stay as they are.
 *
 * Run:  npx tsx tests/unit/embed.check.ts        (exits non-zero on failure)
 */
import { renderEventsEmbed, renderUnavailableEmbed } from "@/lib/embed";
import type { EventListItem } from "@/lib/event-display";

let failed = 0;
function check(label: string, ok: boolean) {
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
}

const event = (n: number, extra: Partial<EventListItem> = {}) =>
  ({
    id: `id-${n}`,
    slug: `ab${n}-event`,
    title: `Event ${n}`,
    type: "workshop",
    startDate: `2099-01-${String(n).padStart(2, "0")}`,
    endDate: `2099-01-${String(n).padStart(2, "0")}`,
    city: "Lisbon",
    country: "PT",
    ...extra,
  }) as EventListItem;
const range = (n: number) => Array.from({ length: n }, (_, i) => event(i + 1));
const render = (events: EventListItem[], name = "Jo") =>
  renderEventsEmbed({ name, slug: "jo", profilePath: "/teachers/jo", events });
const cards = (html: string) => html.split('class="card"').length - 1;

const nasty = `</a><script>alert(1)</script>"'&`;
const html = render([event(1, { title: nasty, city: nasty })], nasty);
check("text is escaped", !html.includes("<script>alert(1)") && html.includes("&lt;script&gt;alert(1)"));
check("only our own script tag", html.split("<script").length === 2);
check("only our own script tag, empty list", render([], nasty).split("<script").length === 2);

check("3 events: no see-all link", !render(range(3)).includes("See all"));
check("5 events: see-all for the 3-card mode only", render(range(5)).split("See all 5").length === 2);
check("8 events: 8 cards", cards(render(range(8))) === 8);
check("9 events: 8 cards, see-all in both modes", cards(render(range(9))) === 8 && render(range(9)).split("See all 9").length === 3);
check("empty state links to the profile", render([]).includes("No upcoming events") && render([]).includes("/teachers/jo?from=embed&amp;via=jo"));
check("event links say which embed they came from", render(range(1)).includes("?from=embed&amp;via=jo"));
const gone = renderUnavailableEmbed(nasty);
check("unavailable: friendly text, escaped slug, resizes", gone.includes("not available right now") && !gone.includes("<script>alert(1)") && gone.includes('"cith-embed-height"'));

const weekly = render([1, 2, 3, 4].map((n) => event(n, { recurringSeriesId: "s1" })));
check("weekly series is one card", cards(weekly) === 1 && weekly.includes("Also Jan 2, Jan 3 and 1 more date"));
check("sold out badge", render([event(1, { availability: "sold_out" })]).includes("Sold out"));
check("cancelled badge", render([event(1, { cancelled: true })]).includes("Cancelled"));

// Frozen: scripts already pasted on host sites depend on these exact strings.
check("message types unchanged", html.includes('"cith-embed-height"') && html.includes('"cith-embed-ack"'));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
