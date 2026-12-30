// I-209: Telegram side of the event intake machine. Turns messages into posts the reader
// understands, and sends the answers. Server only: needs TELEGRAM_INTAKE_BOT_TOKEN.

import { createHmac } from "node:crypto";

export type TelegramMessage = {
  message_id: number;
  date: number;
  chat: { id: number };
  from?: { is_bot?: boolean };
  media_group_id?: string;
  text?: string;
  caption?: string;
  entities?: Entity[];
  caption_entities?: Entity[];
  photo?: Array<{ file_id: string; width: number; height: number }>;
  document?: { file_id: string; mime_type?: string; file_size?: number };
  forward_origin?: { date: number };
};
type Entity = { type: string; offset: number; length: number; url?: string };

export type TelegramPost = {
  /** The same for every delivery of the same post, so it is handled only once. */
  ref: string;
  chatId: number;
  messageId: number;
  text: string;
  fileIds: string[];
  /** What is stored of each message. */
  parts: Array<{ id: number; text: string; file_id: string | null }>;
  /** Day the post was first sent, YYYY-MM-DD. For a forwarded post that is the original day. */
  sentOn: string;
  hasUnreadableFile: boolean;
};

const MAX_IMAGES = 10; // a full Telegram album
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const READABLE = ["image/jpeg", "image/png", "image/webp"];

/** Day in Berlin of a Telegram timestamp. */
function dayOf(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}

/** The text with the addresses of links that are hidden behind words. */
function textWithLinks(message: TelegramMessage): string {
  const text = message.text ?? message.caption ?? "";
  const hidden = (message.entities ?? message.caption_entities ?? [])
    .filter((e) => e.type === "text_link" && e.url)
    .map((e) => `${text.slice(e.offset, e.offset + e.length)}: ${e.url}`);
  return hidden.length > 0 ? `${text}\n\nLinks behind words in the text:\n${hidden.join("\n")}` : text;
}

/** Joins the messages of an album into one post. Telegram sends every image as its own message. */
export function toPosts(messages: TelegramMessage[]): TelegramPost[] {
  const groups = new Map<string, TelegramMessage[]>();
  for (const message of messages) {
    if (message.from?.is_bot) continue;
    const ref = message.media_group_id
      ? `tg:${message.chat.id}:album:${message.media_group_id}`
      : `tg:${message.chat.id}:${message.message_id}`;
    groups.set(ref, [...(groups.get(ref) ?? []), message]);
  }
  return [...groups].map(([ref, group]) => {
    group.sort((a, b) => a.message_id - b.message_id);
    const parts: TelegramPost["parts"] = [];
    let hasUnreadableFile = false;
    for (const message of group) {
      const { photo, document } = message;
      let fileId: string | null = null;
      if (photo?.length) fileId = photo.reduce((a, b) => (b.width > a.width ? b : a)).file_id;
      else if (document) {
        const readable = READABLE.includes(document.mime_type ?? "") && (document.file_size ?? 0) <= MAX_FILE_BYTES;
        if (readable) fileId = document.file_id;
        else hasUnreadableFile = true;
      }
      parts.push({ id: message.message_id, text: textWithLinks(message), file_id: fileId });
    }
    const sentOn = dayOf(group[0].forward_origin?.date ?? group[0].date);
    return { ...postFromParts(ref, parts, sentOn), hasUnreadableFile };
  });
}

/** Builds the post from what is stored of its messages, in whatever order they arrived. */
export function postFromParts(ref: string, stored: TelegramPost["parts"], sentOn: string): TelegramPost {
  const parts = [...stored].sort((a, b) => a.id - b.id);
  return {
    ref,
    chatId: Number(ref.split(":")[1]),
    messageId: parts[0]?.id ?? 0,
    text: parts.map((p) => p.text).filter(Boolean).join("\n\n"),
    fileIds: parts.flatMap((p) => (p.file_id ? [p.file_id] : [])).slice(0, MAX_IMAGES),
    parts,
    sentOn,
    hasUnreadableFile: false,
  };
}

/** Short IDs of our own event pages that the post links to. Short IDs are case-sensitive. */
export function ownEventIds(text: string): string[] {
  return [...new Set([...text.matchAll(/citreasurehunt\.com\/events\/([A-Za-z0-9]{4})(?![A-Za-z0-9])/g)].map((m) => m[1]))];
}

export type Decision = "read" | "ignore" | "only_link" | "unreadable_file";

/** Decides without the language model if a post is worth reading. Saves cost on short chat messages. */
export function decide(post: TelegramPost): Decision {
  if (post.fileIds.length > 0) return "read";
  const words = post.text.replace(/https?:\/\/\S+|www\.\S+/g, "").trim();
  if (words.length >= 40) return "read";
  if (post.hasUnreadableFile) return "unreadable_file";
  return words !== post.text.trim() ? "only_link" : "ignore";
}

/** Calls the Telegram bot API. Error messages never contain the address, because it holds the token. */
export async function callTelegram<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const token = process.env.TELEGRAM_INTAKE_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_INTAKE_BOT_TOKEN is not set");
  let answer: { ok: boolean; result: T; description?: string };
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(40_000),
    });
    answer = await response.json();
  } catch {
    throw new Error(`Telegram ${method}: no answer`);
  }
  if (!answer.ok) throw new Error(`Telegram ${method}: ${answer.description}`);
  return answer.result;
}

export async function downloadFile(fileId: string): Promise<Buffer> {
  const file = await callTelegram<{ file_path?: string }>("getFile", { file_id: fileId });
  if (!file.file_path) throw new Error("Telegram getFile: no file");
  let response: Response;
  try {
    response = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_INTAKE_BOT_TOKEN}/${file.file_path}`, {
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error("Telegram file: no answer");
  }
  if (!response.ok) throw new Error(`Telegram file: status ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Proof that a call to our webhook comes from Telegram. Made from the bot token, so there is no second secret to keep. */
export function webhookSecret(): string {
  const token = process.env.TELEGRAM_INTAKE_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_INTAKE_BOT_TOKEN is not set");
  return createHmac("sha256", token).update("intake-webhook").digest("hex");
}

export async function reply(post: TelegramPost, text: string): Promise<void> {
  await callTelegram("sendMessage", {
    chat_id: post.chatId,
    text: text.slice(0, 4000),
    reply_parameters: { message_id: post.messageId, allow_sending_without_reply: true },
    link_preview_options: { is_disabled: true },
  });
}
