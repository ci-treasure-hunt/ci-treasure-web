// Telegram reserves usernames ending in "bot" for bots, so the link alone tells. Same rule as
// isTelegramBotUrl() in lib/community-links.ts; tests/unit/community-links.check.ts checks both.
export const isTelegramBotUrl = (url: string) =>
  /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/[a-z0-9_]*bot(?:[/?#]|$)/i.test(url.trim())

type BotFields = {
  telegram_group: string | null; telegram_channel: string | null
  other_resource: string | null; other_resource_label: string | null
}

// A bot is not a group to join. The forms already store one under "Other"; this covers rows written
// another way, so a bot never shows up in the lists of Telegram groups and channels.
export function moveBotLinks<T extends BotFields>(row: T): T {
  const out = { ...row }
  for (const col of ['telegram_group', 'telegram_channel'] as const) {
    const url = out[col]
    if (!url || !isTelegramBotUrl(url)) continue
    out[col] = null
    if (!out.other_resource) {
      out.other_resource = url
      out.other_resource_label = 'Telegram bot'
    }
  }
  return out
}
