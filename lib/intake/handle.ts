// I-209: one post through the machine. Used by the webhook (app/api/intake/telegram), the hourly
// retry (app/api/intake/tick) and the local test bot.
import { buildEventSlug } from "@/lib/events";
import { DECISION_TEXT, describeEvent, warningTexts } from "@/lib/intake/answer";
import { linksToOpen, openPage, type Page } from "@/lib/intake/page";
import { prepareImage, readEvents } from "@/lib/intake/read";
import { saveEvent, type SaveOutcome } from "@/lib/intake/save";
import { claimItem, finishItem, itemsToRetry, loadItem, readingsToday, saveEventIds, saveFailure, saveReading, storeImages, storePost } from "@/lib/intake/store";
import { decide, downloadFile, ownEventIds, postFromParts, reply, type TelegramPost } from "@/lib/intake/telegram";
import { SITE_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

/** Paid readings in 24 hours. With Haiku this is at most about 20 cents a day. */
export const DAILY_LIMIT = 60;
export const MAX_ATTEMPTS = 3;

/** Address of the event page if the post links to exactly one published event of ours. */
async function ownEventUrl(text: string): Promise<string | null> {
  const ids = ownEventIds(text);
  if (ids.length !== 1) return null;
  const { data, error } = await createAdminClient()
    .from("events")
    .select("short_id, title")
    .eq("short_id", ids[0])
    .eq("status", "published")
    .maybeSingle();
  if (error) throw new Error(`events: ${error.message}`);
  return data ? `${SITE_URL}/events/${buildEventSlug(data.short_id, data.title)}` : null;
}

/** An error with one event must not lose the others of the same post. */
async function trySave(input: Parameters<typeof saveEvent>[0]): Promise<SaveOutcome> {
  try {
    return await saveEvent(input);
  } catch (error) {
    console.error("[intake] saving failed:", error instanceof Error ? error.message : error);
    return { kind: "not_saved", reason: "there was a technical problem" };
  }
}

/** The events are safe by the time we answer, so a lost answer is no reason to start again. */
async function tryReply(post: TelegramPost, text: string): Promise<void> {
  try {
    await reply(post, text);
  } catch (error) {
    console.error("[intake] answer failed:", error instanceof Error ? error.message : error);
  }
}

/** Takes in a message or album. Returns the id of the stored item, or null if there is nothing to read. */
export async function receivePost(post: TelegramPost): Promise<string | null> {
  const decision = decide(post);
  // Ordinary chat messages are not stored at all.
  if (decision === "ignore") return null;
  if (decision === "unreadable_file") {
    await tryReply(post, DECISION_TEXT.unreadable_file);
    return null;
  }
  return storePost("telegram_group", post);
}

/** Reads a stored item, saves new events as pending and answers. Publishes nothing. Returns a log line. */
export async function processItem(id: string): Promise<string> {
  const item = await loadItem(id);
  if (!item) return "not found";
  const post = postFromParts(item.source_ref, item.parts, item.sent_on);
  if (!item.result && (await readingsToday()) >= DAILY_LIMIT) {
    // It stays "new", and the hourly run reads it when there is room again.
    if (item.status === "new" && item.attempts === 0) await tryReply(post, "The limit for today is reached. I will read this later.");
    return "daily limit";
  }
  if (!(await claimItem(id, item.status, item.attempts))) return "already handled";

  try {
    const ownUrl = await ownEventUrl(post.text);
    if (ownUrl) {
      await finishItem(id, "no_event");
      await tryReply(post, `✅ Already listed: ${ownUrl}\nIf you mean another event, please send it without this link.`);
      return "own event";
    }

    const links = linksToOpen(post.text);
    const opened = await Promise.all(links.map((url) => openPage(url)));
    const pages = opened.filter((page): page is Page => page !== null);
    if (pages.length === 0 && decide(post) === "only_link") {
      await finishItem(id, "no_event");
      await tryReply(post, DECISION_TEXT.only_link);
      return "link not readable";
    }

    const images = await Promise.all(post.fileIds.map(async (fileId) => prepareImage(await downloadFile(fileId))));
    await storeImages(id, images);
    // A second attempt does not pay for the reading again.
    const result = item.result ?? (await readEvents({ text: post.text, images, pages, sentOn: post.sentOn }));
    if (!item.result) await saveReading(id, result);
    const usage = `${result.events.length} events, ${result.tokensIn} tokens in, ${result.tokensOut} out`;
    if (result.events.length === 0) {
      await finishItem(id, "no_event");
      await tryReply(post, `I found no event in this. ${result.noEventReason}`);
      return usage;
    }

    // One after the other, so that an event listed twice in the post is found the second time.
    const image = images.length === 1 || result.events.length === 1 ? (images[0] ?? null) : null;
    const pageUrl = result.events.length === 1 ? (pages[0]?.url ?? null) : null;
    const answers: string[] = [];
    const eventIds: string[] = [];
    for (const { event, warnings } of result.events) {
      const outcome = await trySave({ event, warnings, remarks: warningTexts(warnings), sourceText: post.text, image, pageUrl });
      if (outcome.kind === "saved") {
        eventIds.push(outcome.eventId);
        await saveEventIds(id, eventIds);
      }
      answers.push(describeEvent(event, warnings, outcome, SITE_URL));
    }
    await finishItem(id, "done");
    const closed = links.filter((_, i) => opened[i] === null).map((url) => new URL(url).hostname);
    if (closed.length > 0) answers.push(`🌐 I could not open: ${closed.join(", ")}. A screenshot helps if details are missing.`);
    await tryReply(post, answers.join("\n\n"));
    return `${usage}, ${pages.length} pages, ${eventIds.length} saved`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await saveFailure(id, message);
    const last = item.attempts + 1 >= MAX_ATTEMPTS;
    if (last) await tryReply(post, "I could not read this post. Please send it again or add the event by hand.");
    else if (item.attempts === 0) await tryReply(post, "Something went wrong. I will try again within the hour.");
    return `failed: ${message}`;
  }
}

/** Posts that got stuck: a crash, a provider that was down, or the daily limit. */
export async function retryItems(): Promise<string[]> {
  const lines: string[] = [];
  for (const id of await itemsToRetry()) lines.push(await processItem(id));
  return lines;
}
