import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { escapeHtml } from '../_shared/announce-format.ts'
import { type ListEvent, renderEventLists, SLOTS } from '../_shared/event-list.ts'
import { countLinks, isNotModified, sameList, sleep, tgClient } from '../_shared/tg-lists.ts'

// I-206: Steve keeps the list of upcoming CI events of 4+ days in topic 174, in SLOTS messages that
// are posted once and only edited afterwards. The rules are in _shared/event-list.ts.
//
// POST body: {"target": "preview" | "live", "create": true, "dryRun": true}
//   preview: the admin group's mock topic 915 (not 913, which community previews rebuild)
//   live:    the public festival topic. Posts nothing until {"create": true} has run once.
//   dryRun:  returns the texts, sends and stores nothing
// Auth: the same bearer secret as the announce functions.

const tg = tgClient(Deno.env.get('TELEGRAM_BOT_TOKEN')!)
const WEBHOOK_SECRET = Deno.env.get('ANNOUNCE_WEBHOOK_SECRET')!
const PUBLIC_CHAT_ID = Deno.env.get('TELEGRAM_PUBLIC_CHAT_ID')!
const ADMIN_CHAT_ID = Deno.env.get('TELEGRAM_ADMIN_CHAT_ID')!
const ADMIN_PASTE_THREAD_ID = Number(Deno.env.get('TELEGRAM_ADMIN_PASTE_THREAD_ID')!)
const GROUP = 'https://t.me/citreasurehunt'
const LIST_KEY = 'events'

const TARGETS = {
  live: { chatId: PUBLIC_CHAT_ID, thread: Number(Deno.env.get('TELEGRAM_PUBLIC_THREAD_ID')!), linkBase: GROUP },
  preview: { chatId: ADMIN_CHAT_ID, thread: 915, linkBase: 'https://t.me/c/3802325852' },
} as const

const topic = (secret: string) => `${GROUP}/${Deno.env.get(secret)}`
const TOPICS = {
  international: topic('TELEGRAM_FESTIVAL_CARD_THREAD_ID'),
  emea: topic('TELEGRAM_WORKSHOP_EMEA_THREAD_ID'),
  americas: topic('TELEGRAM_WORKSHOP_AMERICAS_THREAD_ID'),
  apac: topic('TELEGRAM_WORKSHOP_APAC_THREAD_ID'),
}

const PAGE = 1000 // the API never returns more rows at once

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${WEBHOOK_SECRET}`) return new Response('unauthorized', { status: 401 })
  const body = await req.json().catch(() => ({}))
  const targetName = body.target === 'live' ? 'live' : 'preview'
  const target = TARGETS[targetName]
  const chatId = Number(target.chatId)
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

  const today = new Date().toISOString().slice(0, 10)
  const events: ListEvent[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('events')
      .select('short_id, title, type, start_date, end_date, country, city, discipline, format, hide, cancelled, availability, venue:venues(name, announce_name, show_in_announce), label:tg_event_labels(title, place)')
      .eq('status', 'published').gte('end_date', today).order('id').range(from, from + PAGE - 1)
    if (error) return json({ error: `db: ${error.message}` }, 500)
    // Both joins are to-one, which the untyped client can't tell.
    events.push(...(data as unknown as ListEvent[]))
    if (data.length < PAGE) break
  }

  type Stored = { list_key: string; part: number; chat_id: number; thread_id: number; message_id: number; posted_text: string }
  const { data: rows, error: storedError } = await supabase.from('tg_list_messages').select('*')
    .in('chat_id', [chatId, Number(PUBLIC_CHAT_ID)]).in('list_key', [LIST_KEY, 'overview'])
  if (storedError) return json({ error: `db: ${storedError.message}` }, 500)
  const overviewRow = (rows as Stored[]).find(r => r.list_key === 'overview' && Number(r.chat_id) === Number(PUBLIC_CHAT_ID))
  const stored = new Map((rows as Stored[]).filter(r => r.list_key === LIST_KEY && Number(r.chat_id) === chatId).map(r => [r.part, r]))

  const render = () => renderEventLists(events, today, {
    overview: overviewRow ? `${GROUP}/${overviewRow.thread_id}/${overviewRow.message_id}` : `${GROUP}/13`,
    slot: (i) => { const s = stored.get(i + 1); return s ? `${target.linkBase}/${s.thread_id}/${s.message_id}` : null },
    topics: TOPICS,
  })

  if (body.dryRun === true) return json({ target: targetName, ...render() })
  if (targetName === 'live' && !stored.size && body.create !== true) return json({ target: targetName, skipped: 'not posted yet' })

  const problems: string[] = []
  // All messages exist before any is filled, so the first one can link to the others.
  for (let part = 1; part <= SLOTS; part++) {
    if (stored.has(part)) continue
    const r = await tg('sendMessage', { chat_id: target.chatId, message_thread_id: target.thread, text: '🏕 (being updated)', disable_notification: true })
    if (!r.ok || !r.result) return json({ error: `post ${part}: ${r.description}` }, 500)
    const row = { list_key: LIST_KEY, part, chat_id: chatId, thread_id: target.thread, message_id: r.result.message_id, posted_text: '' }
    const { error } = await supabase.from('tg_list_messages').insert({ ...row, link_count: 0 })
    if (error) return json({ error: `message ${row.message_id} posted but not stored: ${error.message}` }, 500)
    stored.set(part, row)
    await sleep(1500)
  }

  const before = [...stored.values()].map(s => s.posted_text).join('\n')
  const out = render()
  const date = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' })
  const edited: number[] = []
  for (let i = 0; i < SLOTS; i++) {
    const prev = stored.get(i + 1)!
    if (sameList(prev.posted_text, out.texts[i])) continue
    const text = out.texts[i].replace('{DATE}', date)
    const r = await tg('editMessageText', { chat_id: target.chatId, message_id: prev.message_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } })
    if (!r.ok && !isNotModified(r)) { problems.push(`✗ message ${i + 1}: ${r.description}`); continue }
    const { error } = await supabase.from('tg_list_messages').update({ posted_text: text, link_count: countLinks(text), updated_at: new Date().toISOString() })
      .eq('list_key', LIST_KEY).eq('part', i + 1).eq('chat_id', chatId)
    if (error) problems.push(`✗ message ${i + 1} edited but not stored: ${error.message}`)
    edited.push(i + 1)
    await sleep(1500) // stay under Telegram's per-group rate limit
  }

  if (edited.length) {
    if (out.left) problems.push(`⚠️ all ${SLOTS} messages are full, ${out.left} later event(s) are not listed`)
    // Only events that were not listed before, so each long name is reported once.
    const long = before ? out.longLabels.filter(l => !before.includes(`/events/${l.short_id}-`)) : []
    problems.push(...long.map(l => `✂️ long name, set a shorter label? ${l.short_id}: ${l.label}`))
  }
  // Routine edits stay silent: there are new events almost every day.
  if (problems.length) {
    await tg('sendMessage', { chat_id: ADMIN_CHAT_ID, message_thread_id: ADMIN_PASTE_THREAD_ID, text: escapeHtml([`🤖 Event list (${targetName}) · ${date}`, ...problems].join('\n')).slice(0, 4000), parse_mode: 'HTML' })
  }
  return json({ target: targetName, edited, listed: out.listed, left: out.left, used: out.used, problems })
})
