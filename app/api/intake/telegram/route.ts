import { timingSafeEqual } from "node:crypto";

import { after, NextResponse, type NextRequest } from "next/server";

import { processItem, receivePost } from "@/lib/intake/handle";
import { partCount } from "@/lib/intake/store";
import { toPosts, webhookSecret, type TelegramMessage } from "@/lib/intake/telegram";

// I-209: Telegram calls this for every message in the intake group. We store the message, answer
// Telegram at once, and read the post afterwards. If storing fails, Telegram sends it again.
export const maxDuration = 300;

/** The images of an album arrive as separate calls within about a second. */
const ALBUM_WAIT_MS = 4000;

function isTelegram(request: NextRequest): boolean {
  const given = Buffer.from(request.headers.get("x-telegram-bot-api-secret-token") ?? "");
  const expected = Buffer.from(webhookSecret());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: NextRequest) {
  const group = Number(process.env.TELEGRAM_INTAKE_CHAT_ID);
  if (!process.env.TELEGRAM_INTAKE_BOT_TOKEN || !group) return NextResponse.json({ error: "not configured" }, { status: 503 });
  if (!isTelegram(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { message } = (await request.json()) as { message?: TelegramMessage };
  // Only our group. Private messages to the bot are ignored for now.
  if (!message || message.chat.id !== group) return NextResponse.json({ ok: true });
  const [post] = toPosts([message]);
  if (!post) return NextResponse.json({ ok: true });

  const id = await receivePost(post);
  if (!id) return NextResponse.json({ ok: true });
  const arrived = await partCount(id);
  after(async () => {
    if (message.media_group_id) {
      await new Promise((resolve) => setTimeout(resolve, ALBUM_WAIT_MS));
      // Another image came in after this one, and its call takes over.
      if ((await partCount(id)) !== arrived) return;
    }
    console.log("[intake]", post.ref, await processItem(id));
  });
  return NextResponse.json({ ok: true });
}
