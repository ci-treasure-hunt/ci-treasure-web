// Helpers shared by the functions that keep Telegram list messages up to date by editing them in
// place: sync-community-lists (I-029) and sync-event-lists (I-206).

export type TgResult = { ok: boolean; result?: { message_id: number }; description?: string; error_code?: number; parameters?: { retry_after?: number } }

// Syncs started at the same moment send the same text twice, and Telegram refuses the second one:
// the list is up to date, not an error.
export const isNotModified = (r: TgResult) => !r.ok && (r.description ?? '').includes('message is not modified')
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export function tgClient(token: string) {
  return async function tg(method: string, body: Record<string, unknown>): Promise<TgResult> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const data: TgResult = await res.json()
      // A community rebuild sends ~20 messages in a row; Telegram allows about 20 a minute in one group.
      if (!data.ok && data.error_code === 429 && attempt < 3) {
        await sleep(((data.parameters?.retry_after ?? 5) + 1) * 1000)
        continue
      }
      if (!data.ok && !isNotModified(data)) console.error(`${method} failed:`, JSON.stringify(data))
      return data
    }
  }
}

export const countLinks = (s: string) => (s.match(/<a href=/g) ?? []).length
// Everything Telegram counts towards its 100 formatted items per message.
export const countEntities = (s: string) => (s.match(/<(?:a href=|b>|u>)/g) ?? []).length
// Length as Telegram counts it: tags don't count, each entity counts as one character. Only a
// count, never rendered, so entities collapse to a placeholder in one pass.
export const visibleLength = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&(?:amp|lt|gt|quot);/g, '_').length

// The date line alone is no change: compare with it blanked.
export const DATE_LINE = /^Last updated: .*$/m
export const sameList = (posted: string, rendered: string) =>
  posted.replace(DATE_LINE, '') === rendered.replace(DATE_LINE, '')

// I-206: brings the 4+ day event list up to date after an announcement. Never throws: the message
// is already out, and the scheduled run repairs a missed sync within 6 hours.
export async function syncEventLists(): Promise<void> {
  try {
    const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/sync-event-lists`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('ANNOUNCE_WEBHOOK_SECRET')}` },
      body: JSON.stringify({ target: 'live' }),
    })
    if (!res.ok) console.error('event list sync failed:', res.status, await res.text())
  } catch (e) {
    console.error('event list sync failed:', e)
  }
}
