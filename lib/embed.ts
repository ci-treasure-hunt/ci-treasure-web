import {
  type EventListItem,
  collapseRecurringSeries,
  formatCardTimeRange,
  formatClassSeriesLabel,
  formatEventDateRange,
  formatMoreDates,
  getEventHref,
  getEventLocation,
  getTypeLabel,
} from "@/lib/event-display";
import { eventStatusBadge } from "@/lib/event-availability";
import { SITE_URL } from "@/lib/site";

// I-183: the event list other people put on their own website in an iframe. A complete HTML document
// from a string, not a React page: a page would inherit the root layout (header, analytics, fonts).
// Everything in here can change at any time; what can't is the snippet already pasted on host sites,
// so keep the URL and the two message types below (see the spec, "What is frozen once pasted").

export const EMBED_MAX_CARDS = 8;
// Shown when the host page has no resize script and the iframe keeps its fixed height.
export const EMBED_FALLBACK_CARDS = 3;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// from=embed and via=<slug> show in our own analytics which embed a click came from, without any
// tracking on the host site.
const link = (path: string, via: string) =>
  escapeHtml(`${SITE_URL}${path}?from=embed&via=${encodeURIComponent(via)}`);

function renderCard(event: EventListItem, via: string): string {
  const badge = eventStatusBadge(event);
  const when = [
    formatEventDateRange(event),
    event.classSeries ? formatClassSeriesLabel(event.classSeries) : "",
    formatCardTimeRange(event),
  ].filter(Boolean).join(" · ");
  const moreDates = formatMoreDates(event.moreDates ?? []);
  return `<li><a class="card" href="${link(getEventHref(event), via)}" target="_blank" rel="noopener">
<span class="top"><span class="type">${escapeHtml(getTypeLabel(event.type))}</span>${
    badge ? `<span class="badge ${badge.tone}">${escapeHtml(badge.label)}</span>` : ""
  }</span>
<span class="title">${escapeHtml(event.title)}</span>
<span class="line when">${escapeHtml(when)}</span>
<span class="line">${escapeHtml(getEventLocation(event))}</span>${
    moreDates ? `\n<span class="line more">${escapeHtml(moreDates)}</span>` : ""
  }
</a></li>`;
}

// Handshake with the host's script: we post our height, it resizes the iframe and answers with an
// ack. Only then do cards 4 to 8 appear. The height is not secret, so "*" is fine as target, and an
// ack can do no more than reveal cards that are already in the page. Repeated because the host
// script may run after the iframe has loaded; WordPress speed plugins hold scripts back until the
// visitor first scrolls or clicks, so keep trying for ten minutes.
const SCRIPT = `(function () {
  if (window.parent === window) { document.body.className = "full"; return; }
  var root = document.getElementById("embed"), last = 0, acked = false;
  function post(force) {
    var height = Math.ceil(root.getBoundingClientRect().height);
    if (!height || (!force && height === last)) return;
    last = height;
    window.parent.postMessage({ type: "cith-embed-height", height: height }, "*");
  }
  window.addEventListener("message", function (e) {
    if (acked || e.source !== window.parent || !e.data || e.data.type !== "cith-embed-ack") return;
    acked = true;
    document.body.className = "full";
    post(true);
    if (window.ResizeObserver) new ResizeObserver(function () { post(false); }).observe(root);
  });
  [0, 250, 500, 1000, 2000].forEach(function (ms) {
    setTimeout(function () { if (!acked) post(true); }, ms);
  });
  var tries = 0, timer = setInterval(function () {
    if (acked || ++tries > 300) clearInterval(timer); else post(true);
  }, 2000);
  window.addEventListener("load", function () { if (!acked) post(true); });
})();`;

// Without the host script the box can't grow, so every line in that mode has a bounded height: titles
// two lines, the rest one line.
const STYLE = `*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font:14px/20px system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#475569}
#embed{padding:12px;background:#faf8fd;border:1px solid #e2d5f0;border-radius:12px}
ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
a{color:#6834b2}
.card{display:block;padding:10px 12px;background:#fff;border:1px solid #e2d5f0;border-radius:10px;text-decoration:none;color:inherit}
.card:hover{border-color:#c4b5fd}
.card:hover .title{color:#6834b2}
a:focus-visible{outline:2px solid #6834b2;outline-offset:2px}
.card>span{display:block}
.card>.top{display:flex;gap:6px;height:18px;align-items:center;overflow:hidden}
.type,.badge{flex:none;font-size:11px;line-height:18px;font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.type{color:#6834b2}
.badge{padding:0 8px;border-radius:9px}
.cancelled{background:#ffe4e6;color:#be123c}
.sold_out{background:#fef3c7;color:#92400e}
.title{margin:2px 0;font-size:16px;line-height:21px;font-weight:700;color:#0f172a;overflow-wrap:anywhere}
.when{color:#5b21b6;font-weight:500}
.more{font-size:12px}
.all{display:block;margin-top:10px;font-weight:600}
.empty{margin:0 0 4px}
body:not(.full) li:nth-child(n+${EMBED_FALLBACK_CARDS + 1}),body.full .all.few,body:not(.full) .all.many{display:none}
body:not(.full) .line{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body:not(.full) .card>.title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}`;

function renderDocument(title: string, content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<div id="embed">
${content}
</div>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

// The profile was hidden or deleted, or the slug in the snippet is wrong. This shows on someone's
// website, so it has to look intended.
export function renderUnavailableEmbed(slug: string): string {
  return renderDocument(
    "Events on CI Treasure Hunt",
    `<p class="empty">This event list is not available right now.</p>
<a href="${link("/", slug)}" target="_blank" rel="noopener">Find events on CI Treasure Hunt</a>`,
  );
}

export function renderEventsEmbed({
  name,
  slug,
  profilePath,
  events,
}: {
  name: string;
  slug: string;
  // e.g. "/teachers/jo-bruhn"
  profilePath: string;
  // Upcoming only, in order.
  events: EventListItem[];
}): string {
  const items = collapseRecurringSeries(events);
  // Two versions of the same link: "few" for the 3-card mode, "many" for the full one.
  const seeAll = (mode: "few" | "many") =>
    `<a class="all ${mode}" href="${link(profilePath, slug)}" target="_blank" rel="noopener">See all ${items.length} upcoming on CI Treasure Hunt</a>`;
  const list = items.length
    ? `<ul>\n${items.slice(0, EMBED_MAX_CARDS).map((event) => renderCard(event, slug)).join("\n")}\n</ul>${
        items.length > EMBED_FALLBACK_CARDS ? seeAll("few") : ""
      }${items.length > EMBED_MAX_CARDS ? seeAll("many") : ""}`
    : `<p class="empty">No upcoming events listed right now.</p>
<a href="${link(profilePath, slug)}" target="_blank" rel="noopener">See ${escapeHtml(name)} on CI Treasure Hunt</a>`;

  return renderDocument(`${name}: upcoming events on CI Treasure Hunt`, list);
}
