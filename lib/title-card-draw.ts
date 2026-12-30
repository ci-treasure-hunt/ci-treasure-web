import { createHash } from "crypto";
import { readFile } from "fs/promises";
import { join } from "path";

import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";

import type { TitleCardText } from "@/lib/title-card";

// Drawn on a canvas and not with next/og: that one renders an SVG through sharp, and lib/sharp.ts
// blocks SVG in the whole process for security.

const WIDTH = 1600;
const HEIGHT = 1200;
const LEFT = 130;
const TEXT_WIDTH = WIDTH - 2 * LEFT;
const WHITE = "#ffffff";
const LAVENDER = "#e2d5f0";

const FONTS = { title: "Fraunces-600", names: "Fraunces-400", kicker: "Manrope-600", body: "Manrope-400" } as const;
type FontKey = keyof typeof FONTS;

let fontsReady: Promise<void> | null = null;

export function loadFonts(): Promise<void> {
  fontsReady ??= Promise.all(
    Object.values(FONTS).map(async (name) => {
      const data = await readFile(join(process.cwd(), "assets/title-card", `${name}.ttf`));
      if (!GlobalFonts.register(data, `card-${name}`)) throw new Error(`Font ${name} could not be loaded`);
    }),
  ).then(() => undefined);
  fontsReady.catch(() => {
    fontsReady = null;
  });
  return fontsReady;
}

// Our two fonts have Latin letters only and the server has no others, so a Greek, Cyrillic or
// Japanese title would come out as empty boxes. Get just those letters from Google Fonts. Without
// them the card is not made, which is better than one with boxes.
const OUTSIDE_FONTS = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}\s]/gu;
const fallbacks = new Map<string, string>();

async function fallbackFont(text: string): Promise<string | null> {
  const letters = [...new Set(text.match(OUTSIDE_FONTS) ?? [])].sort().join("");
  if (!letters) return null;
  const known = fallbacks.get(letters);
  if (known) return known;
  const family = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(letters)
    ? "Noto Serif JP"
    : /\p{Script=Hangul}/u.test(letters)
      ? "Noto Serif KR"
      : /\p{Script=Hebrew}/u.test(letters)
        ? "Noto Serif Hebrew"
        : /\p{Script=Arabic}/u.test(letters)
          ? "Noto Naskh Arabic"
          : /\p{Script=Thai}/u.test(letters)
            ? "Noto Serif Thai"
            : "Noto Serif";
  const signal = AbortSignal.timeout(8000);
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@500&text=${encodeURIComponent(letters)}`,
    { signal },
  ).then((r) => r.text());
  const url = /src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/.exec(css)?.[1];
  if (!url) throw new Error("No font found for the letters in this title");
  const name = `card-extra-${fallbacks.size}`;
  const file: ArrayBuffer = await (await fetch(url, { signal })).arrayBuffer();
  const data = Buffer.from(file);
  if (!GlobalFonts.register(data, name)) throw new Error("The extra font could not be loaded");
  fallbacks.set(letters, name);
  return name;
}

export function wrapText(text: string, width: (line: string) => number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const trial = line ? `${line} ${word}` : word;
    if (line && width(trial) > max) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  return line ? [...lines, line] : lines;
}

type Block = { font: string; size: number; lines: string[]; fits: boolean };

export async function drawTitleCard(text: TitleCardText): Promise<Buffer> {
  await loadFonts();
  const extra = await fallbackFont(Object.values(text).join(""));
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");
  const css = (key: FontKey, size: number) => `${size}px "card-${FONTS[key]}"${extra ? `, "${extra}"` : ""}`;

  // The biggest size at which the text fits, cut with "…" if even the smallest is too big.
  const fit = (value: string, key: FontKey, from: number, to: number, step: number, maxLines: number): Block => {
    const width = (line: string) => ctx.measureText(line).width;
    let lines: string[] = [];
    let size = from;
    for (; ; size = Math.max(to, size - step)) {
      ctx.font = css(key, size);
      lines = wrapText(value, width, TEXT_WIDTH);
      if (lines.length <= maxLines && lines.every((l) => width(l) <= TEXT_WIDTH)) return { font: ctx.font, size, lines, fits: true };
      if (size <= to) break;
    }
    const cut = lines.slice(0, maxLines).map((line, i) => {
      if (width(line) <= TEXT_WIDTH && !(i === maxLines - 1 && lines.length > maxLines)) return line;
      let kept = line;
      while (kept && width(`${kept}…`) > TEXT_WIDTH) kept = kept.slice(0, -1).trimEnd();
      return `${kept}…`;
    });
    return { font: ctx.font, size, lines: cut, fits: false };
  };
  const write = (block: Block, y: number, color: string, lineHeight: number) => {
    ctx.font = block.font;
    ctx.fillStyle = color;
    for (const line of block.lines) {
      // y is the top of the line; the letters stand on a line about 80% down their size.
      ctx.fillText(line, LEFT, y + block.size * 0.96);
      y += block.size * lineHeight;
    }
    return y;
  };

  drawBackground(ctx, text.seed);
  write(fit(text.kicker, "kicker", 40, 28, 2, 1), 130, LAVENDER, 1.3);

  // Biggest title size at which title and names together still leave room for the date block.
  let title: Block;
  let names: Block | null;
  for (let size = 170; ; size -= 10) {
    title = fit(text.title, "title", size, size, 10, 4);
    names = text.people ? fit(text.people, "names", Math.max(40, Math.min(72, size - 20)), 36, 4, 2) : null;
    const height = title.lines.length * size * 1.16 + (names ? 12 + names.lines.length * names.size * 1.25 : 0);
    if ((title.fits && height <= 590) || size <= 60) break;
  }
  let y = write(title, 208, WHITE, 1.16);
  if (names) y = write(names, y + 12, LAVENDER, 1.25);

  y = Math.max(y + 50, 790);
  ctx.fillStyle = LAVENDER;
  ctx.fillRect(LEFT, y, 150, 5);
  y = write(fit(text.date, "title", 76, 40, 4, 1), y + 30, WHITE, 1.25);
  if (text.place) write(fit(text.place, "body", 46, 30, 2, 1), y + 14, LAVENDER, 1.3);

  ctx.font = css("title", 34);
  ctx.fillStyle = WHITE;
  ctx.textAlign = "right";
  ctx.fillText("CI Treasure Hunt", WIDTH - 70, HEIGHT - 55);
  return canvas.encode("png");
}

// Two circles touching at exactly one point. The angle depends on the event or its series.
function drawBackground(ctx: SKRSContext2D, seed: string) {
  const gradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  gradient.addColorStop(0, "#1e0c30");
  gradient.addColorStop(0.5, "#472278");
  gradient.addColorStop(1, "#6834b2");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const turn = createHash("md5").update(seed).digest().readUInt32BE(0) % 50;
  const angle = ((turn - 75) * Math.PI) / 180;
  const [r1, r2, x, y] = [310, 195, 1215, 790];
  ctx.fillStyle = "rgba(243, 232, 255, 0.1)";
  ctx.strokeStyle = "rgba(243, 232, 255, 0.33)";
  ctx.lineWidth = 4;
  for (const [cx, cy, r] of [[x, y, r1], [x + (r1 + r2) * Math.cos(angle), y + (r1 + r2) * Math.sin(angle), r2]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
}
