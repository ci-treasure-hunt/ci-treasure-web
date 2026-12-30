// I-209 step 2: a post or flyer in, events in our format out. The only place that calls a language
// model. The model gets no tools and nothing is saved here. Server only: needs ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import { guessLinkType } from "@/lib/event-submit";
import { checkEvent, type Warning } from "@/lib/intake/check";
import type { Page } from "@/lib/intake/page";
import { systemPrompt } from "@/lib/intake/prompt";
import { readResultSchema, type ReadEvent } from "@/lib/intake/schema";
import sharp from "@/lib/sharp";
import { safeExternalUrl } from "@/lib/url-safety";

export const DEFAULT_MODEL = "claude-haiku-5-5";
const MAX_TEXT = 20_000;
const MAX_IMAGE_SIDE = 2000;
const MAX_IMAGE_PIXELS = 50_000_000;

export type IntakeInput = {
  text?: string;
  /** From prepareImage. */
  images?: Buffer[];
  /** Web pages the post links to. */
  pages?: Page[];
  /** Day the post was sent, YYYY-MM-DD. "Next Saturday" counts from here. */
  sentOn: string;
};

export type IntakeResult = {
  events: Array<{ event: ReadEvent; warnings: Warning[] }>;
  noEventReason: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
};

/** Smaller, upright and as JPEG. This also removes hidden photo data such as the GPS position. */
export async function prepareImage(image: Buffer): Promise<Buffer> {
  return sharp(image, { limitInputPixels: MAX_IMAGE_PIXELS })
    .rotate()
    .resize(MAX_IMAGE_SIDE, MAX_IMAGE_SIDE, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 88 })
    .toBuffer();
}

export async function readEvents(input: IntakeInput, model: string = DEFAULT_MODEL): Promise<IntakeResult> {
  const text = (input.text ?? "").slice(0, MAX_TEXT).trim();
  const images = input.images ?? [];
  const pages = input.pages ?? [];
  if (!text && images.length === 0) throw new Error("Nothing to read: no text and no image");

  const weekday = new Date(`${input.sentOn}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  const client = new Anthropic({ timeout: 90_000, maxRetries: 2 });
  const response = await client.messages.parse({
    model,
    max_tokens: 16_000,
    system: systemPrompt(),
    output_config: { effort: "medium", format: zodOutputFormat(readResultSchema) },
    messages: [
      {
        role: "user",
        content: [
          ...images.map((data) => ({
            type: "image" as const,
            source: { type: "base64" as const, media_type: "image/jpeg" as const, data: data.toString("base64") },
          })),
          {
            type: "text",
            text: `The post was sent on ${weekday}, ${input.sentOn}.\n\n${text ? `Text of the post, as JSON string:\n${JSON.stringify(text)}` : "The post has no text, only the image."}`,
          },
          ...pages.map((page) => ({
            type: "text" as const,
            text: `Web page the post links to, as JSON:\n${JSON.stringify(page)}`,
          })),
        ],
      },
    ],
  });
  if (response.stop_reason !== "end_turn" || !response.parsed_output) {
    throw new Error(`The model gave no usable answer (${response.stop_reason})`);
  }

  const { events, no_event_reason } = response.parsed_output;
  return {
    events: events.map((event) => {
      // The page we read is the source an editor opens first.
      const [page] = pages;
      const links =
        events.length === 1 && page && !event.links.some((link) => safeExternalUrl(link.url) === page.url)
          ? [{ type: guessLinkType(page.url) as ReadEvent["links"][number]["type"], url: page.url }, ...event.links]
          : event.links;
      return checkEvent({ ...event, links }, input.sentOn, [text, ...pages.flatMap((p) => [p.url, p.text])].join("\n"));
    }),
    noEventReason: events.length === 0 ? no_event_reason : "",
    model,
    tokensIn: response.usage.input_tokens,
    tokensOut: response.usage.output_tokens,
  };
}
