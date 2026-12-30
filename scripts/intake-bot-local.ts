/**
 * I-209: runs the intake bot from this computer for testing. Reads new posts in the test group and
 * answers. Writes to the live database: new events are saved as pending. Stops by itself.
 *
 * Run:  npx tsx --env-file=.env.local scripts/intake-bot-local.ts --chat=-100123 [--minutes 30]
 */
import { parseArgs } from "node:util";

import { processItem, receivePost } from "@/lib/intake/handle";
import { callTelegram, toPosts, type TelegramMessage } from "@/lib/intake/telegram";

const ALBUM_WAIT_MS = 2500;

async function main() {
  const { values } = parseArgs({
    options: { chat: { type: "string" }, minutes: { type: "string", default: "30" } },
  });
  const chat = Number(values.chat);
  if (!chat) throw new Error("--chat is missing");
  const stopAt = Date.now() + Number(values.minutes) * 60_000;
  type Update = { update_id: number; message?: TelegramMessage };
  let offset = 0;
  const fetchUpdates = async (timeout: number) => {
    const updates = await callTelegram<Update[]>("getUpdates", { offset, timeout, allowed_updates: ["message"] });
    if (updates.length > 0) offset = updates[updates.length - 1].update_id + 1;
    return updates.flatMap((u) => (u.message && u.message.chat.id === chat ? [u.message] : []));
  };

  // Telegram delivers to one place only.
  const webhook = await callTelegram<{ url: string }>("getWebhookInfo", {});
  if (webhook.url) throw new Error("The bot is live on the website. Run scripts/intake-webhook.ts --off first.");

  console.log(`listening until ${new Date(stopAt).toLocaleTimeString("de-DE")}`);
  while (Date.now() < stopAt) {
    try {
      const messages = await fetchUpdates(20);
      if (messages.some((m) => m.media_group_id)) {
        await new Promise((resolve) => setTimeout(resolve, ALBUM_WAIT_MS));
        messages.push(...(await fetchUpdates(0)));
      }
      await Promise.all(
        toPosts(messages).map(async (post) => {
          const id = await receivePost(post);
          console.log(post.ref, `${post.fileIds.length} images:`, id ? await processItem(id) : "nothing to read");
        }),
      );
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
  await fetchUpdates(0); // confirms the last messages, so they are not delivered again
  console.log("stopped");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
