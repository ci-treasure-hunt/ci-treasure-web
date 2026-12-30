import { createCanvas, Path2D } from "@napi-rs/canvas";

import { loadFonts, wrapText } from "@/lib/title-card-draw";

// I-148: one preview card per text, for messengers, social networks and search results. Same violet
// family as the country cards (app/[slug]/og-shared.tsx), with a small line drawing per topic so two
// links in one chat can be told apart. On a canvas and not with next/og, for the reason given in
// lib/title-card-draw.ts. A new text gets a card without extra work, and its own drawing once it is
// added to DRAWINGS.
export const GUIDE_CARD_SIZE = { width: 1200, height: 630 };

const ring = (cx: number, cy: number, r: number) => `M${cx + r} ${cy} A${r} ${r} 0 1 1 ${cx - r} ${cy} A${r} ${r} 0 1 1 ${cx + r} ${cy} Z`;

function around(count: number, radius: number, r: number): string {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI - Math.PI / 2;
    return ring(150 + radius * Math.cos(angle), 150 + radius * Math.sin(angle), r);
  }).join(" ");
}

// Two bodies, one point of contact.
const TWO_CIRCLES = `${ring(100, 185, 80)} ${ring(208, 95, 60.6)}`;

// SVG paths on a 300 x 300 field, outlines only.
const DRAWINGS: Record<string, string> = {
  "what-is-contact-improvisation": TWO_CIRCLES,
  // The opening circle.
  "contact-improvisation-jam-etiquette": around(9, 110, 24),
  "what-to-wear-for-contact-improvisation":
    "M105 45 L40 80 L62 135 L88 122 L88 255 L212 255 L212 122 L238 135 L260 80 L195 45 Q150 95 105 45 Z",
  "how-to-find-ci-where-you-live": `M150 270 C95 195 65 160 65 115 A85 85 0 0 1 235 115 C235 160 205 195 150 270 Z ${ring(150, 115, 32)}`,
  "how-to-find-ci-while-traveling": `${ring(55, 240, 24)} ${ring(245, 60, 24)} M79 240 C195 240 105 60 221 60`,
  "first-ci-festival-prep": "M150 55 L275 245 L25 245 Z M100 245 L150 135 L200 245",
  glossary:
    "M150 85 C120 60 75 55 30 65 L30 235 C75 225 120 230 150 255 C180 230 225 225 270 235 L270 65 C225 55 180 60 150 85 Z M150 85 L150 255",
  "contact-improvisation-vs-other-practices": `${ring(105, 150, 85)} ${ring(195, 150, 85)}`,
  // It starts small and grows.
  "how-to-start-a-ci-jam": `${ring(150, 150, 25)} ${ring(150, 150, 72)} ${ring(150, 150, 120)}`,
  "how-to-become-a-ci-teacher": `${ring(150, 150, 50)} ${around(6, 115, 24)}`,
};

export async function drawGuideCard(card: { slug: string; heading: string; kicker: string }): Promise<Buffer> {
  await loadFonts();
  const { width, height } = GUIDE_CARD_SIZE;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#1e0c30");
  gradient.addColorStop(0.5, "#472278");
  gradient.addColorStop(1, "#6834b2");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#e2d5f0";
  ctx.font = '30px "card-Manrope-600"';
  ctx.fillText(card.kicker, 72, 104);

  // The biggest size at which the heading fits next to the drawing in four lines.
  let size = 76;
  let lines: string[] = [];
  for (; size >= 40; size -= 4) {
    ctx.font = `${size}px "card-Fraunces-600"`;
    lines = wrapText(card.heading, (line) => ctx.measureText(line).width, 700);
    if (lines.length <= 4 && lines.every((line) => ctx.measureText(line).width <= 700)) break;
  }
  ctx.fillStyle = "#ffffff";
  const lineHeight = size * 1.16;
  let y = height / 2 + 10 - (lines.length * lineHeight) / 2 + size * 0.9;
  for (const line of lines) {
    ctx.fillText(line, 72, y);
    y += lineHeight;
  }

  ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
  ctx.font = '28px "card-Fraunces-600"';
  ctx.fillText("CI Treasure Hunt", 72, height - 64);

  ctx.translate(828, height / 2 - 150);
  ctx.strokeStyle = "#cdb4ec";
  ctx.lineWidth = 7;
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D(DRAWINGS[card.slug] ?? TWO_CIRCLES));
  return canvas.encode("png");
}
