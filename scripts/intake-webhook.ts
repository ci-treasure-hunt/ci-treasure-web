/**
 * I-209: connects the intake bot to the website, or disconnects it for local tests.
 *
 * Run:  npx tsx --env-file=.env.local scripts/intake-webhook.ts [--on | --off]     (no option: show state)
 */
import { callTelegram, webhookSecret } from "@/lib/intake/telegram";
import { SITE_URL } from "@/lib/site";

async function main() {
  if (process.argv.includes("--on")) {
    await callTelegram("setWebhook", {
      url: `${SITE_URL}/api/intake/telegram`,
      secret_token: webhookSecret(),
      allowed_updates: ["message"],
      max_connections: 5,
    });
  } else if (process.argv.includes("--off")) await callTelegram("deleteWebhook", {});
  const info = await callTelegram<{ url: string; pending_update_count: number; last_error_date?: number; last_error_message?: string }>("getWebhookInfo", {});
  console.log(info.url ? `on: ${info.url}` : "off", `| waiting: ${info.pending_update_count}`);
  if (info.last_error_message) console.log("last error:", new Date((info.last_error_date ?? 0) * 1000).toISOString(), info.last_error_message);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
