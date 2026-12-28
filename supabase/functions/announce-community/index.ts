import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { digestMessages, type DigestEntry } from '../_shared/community-digest.ts'
import { communityDisplayName as displayName } from '../_shared/community-name.ts'

// I-029 (2026-10-15, lists automated 2026-10-17, one message a day since 2026-12-28). Two calls:
//   Webhook, when a community goes live: brings Steve's lists up to date (sync-community-lists).
//     Nothing is announced yet; the database trigger has put the community into
//     community_announce_queue.
//   {"digest": true}, daily from pg_cron: announces everything queued since the last time, in the
//     Communities topic (t.me/citreasurehunt/13) and, for communities with a chat group, in the
//     Chat links topic (t.me/citreasurehunt/30). Nothing new, nothing posted.
//     With "preview": true it goes to the admin topic only and records nothing.
// The lines carry no links; the lists do.

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN')!
const CHAT_ID = Deno.env.get('TELEGRAM_PUBLIC_CHAT_ID')!
const WEBHOOK_SECRET = Deno.env.get('ANNOUNCE_WEBHOOK_SECRET')!
const COMMUNITY_THREAD_ID = Number(Deno.env.get('TELEGRAM_COMMUNITY_THREAD_ID')!)
const CHATS_THREAD_ID = Number(Deno.env.get('TELEGRAM_CHATS_THREAD_ID')!)
const ADMIN_CHAT_ID = Deno.env.get('TELEGRAM_ADMIN_CHAT_ID')!
const ADMIN_PASTE_THREAD_ID = Number(Deno.env.get('TELEGRAM_ADMIN_PASTE_THREAD_ID')!)

// Same symbols as the "Community types & symbols" block of the list overview
// (t.me/citreasurehunt/13/14). General is the default and gets no extra symbol on the
// announcement line ("🇫🇷 Oriu"), only the others do ("🇪🇸👥 Ara en Moviment").
const TYPE_EMOJI: Record<string, string> = {
  'General CI Community': '🌀',
  'Jam Series': '🔄',
  'Collective': '👥',
  'Network or Association': '🌐',
  'Festival': '🎪',
  'CI Training': '🎓',
  'Teacher Network or Channel': '👤',
  'Studio or Space': '🏠',
  'Other': '📦',
}
const DEFAULT_TYPE = 'General CI Community'

const PLATFORM_LABEL: Record<string, string> = {
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  signal: 'Signal',
  line: 'LINE',
}

type Community = {
  id: string
  slug: string
  name: string
  type: string | null
  city: string | null
  country: string | null
  telegram_group: string | null
  telegram_channel: string | null
  community_invites: { platform: string; broken_since: string | null }[]
}

async function send(chatId: string, threadId: number, text: string): Promise<number | null> {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      message_thread_id: threadId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    }),
  })
  const data = await res.json()
  if (!data.ok) {
    console.error('Telegram error:', JSON.stringify(data))
    return null
  }
  return data.result.message_id
}

async function syncLists(): Promise<void> {
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/sync-community-lists`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${WEBHOOK_SECRET}` },
    body: JSON.stringify({ target: 'live' }),
  }).catch(e => { console.error('list sync failed:', e); return null })
  if (res && !res.ok) console.error('list sync failed:', res.status, await res.text())
}

// Chat platforms of a community, in a stable order. A public Telegram group or channel on the
// community row counts too, not only invites.
function chatLabels(c: Community): string[] {
  const has = (p: string) => c.community_invites.some(i => i.platform === p && !i.broken_since)
  const platforms = [
    ...(has('telegram') || c.telegram_group || c.telegram_channel ? ['telegram'] : []),
    ...['whatsapp', 'signal', 'line'].filter(has),
  ]
  return platforms.map(p => PLATFORM_LABEL[p])
}

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${WEBHOOK_SECRET}`) {
    return new Response('unauthorized', { status: 401 })
  }

  const body = await req.json()

  if (body.digest !== true) {
    const { record, old_record, type } = body
    // Only the first transition to published, same guard as the trigger.
    if (record?.status !== 'published' || (type === 'UPDATE' && old_record?.status === 'published')) {
      return new Response('skip', { status: 200 })
    }
    // The admin form saves the community row first and its invite links in a second request.
    // pg_net fires after the first commit, so give the invites a moment to land.
    if (type === 'INSERT') await new Promise(r => setTimeout(r, 5000))
    await syncLists()
    return new Response('lists synced', { status: 200 })
  }

  const preview = body.preview === true
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const { data: queued, error: queueError } = await supabase
    .from('community_announce_queue').select('community_id').is('announced_at', null)
  if (queueError) return new Response(`db error: ${queueError.message}`, { status: 500 })
  const queuedIds = (queued ?? []).map(q => q.community_id as string)
  if (!queuedIds.length) return new Response('nothing new', { status: 200 })

  // I-197: the Telegram group is CI; a community of another practice is listed on the website only.
  // Whatever is filtered out here stays queued and is announced if it qualifies later.
  const { data: rows, error } = await supabase.from('communities')
    .select('id, slug, name, type, city, country, telegram_group, telegram_channel, community_invites(platform, broken_since)')
    .in('id', queuedIds).eq('status', 'published').is('deleted_at', null)
    .contains('discipline', ['contact_improvisation'])
  if (error) return new Response(`db error: ${error.message}`, { status: 500 })
  const communities = (rows ?? []) as unknown as Community[]
  if (!communities.length) return new Response('nothing new', { status: 200 })

  const entries: DigestEntry[] = communities.map(c => ({
    name: displayName(c),
    country: c.country,
    emoji: c.type && c.type !== DEFAULT_TYPE ? (TYPE_EMOJI[c.type] ?? '') : '',
    chats: chatLabels(c),
  }))
  const communityTexts = digestMessages(entries, 'communities')
  const chatTexts = digestMessages(entries, 'chats')

  if (preview) {
    for (const text of ['🔍 PREVIEW, the public messages would be:', ...communityTexts, ...chatTexts]) {
      await send(ADMIN_CHAT_ID, ADMIN_PASTE_THREAD_ID, text)
    }
    return new Response(`previewed ${communities.length}`, { status: 200 })
  }

  const failed: string[] = []
  let posted = 0
  const post = async (texts: string[], threadId: number, entityType: string) => {
    for (const text of texts) {
      const messageId = await send(CHAT_ID, threadId, text)
      if (messageId === null) {
        failed.push(text)
        continue
      }
      posted++
      // entity_id stays empty: one message stands for many communities. cleanup-tg-messages deletes
      // it after a week, and a rebuild of the lists moves it below them.
      await supabase.from('tg_announcements').insert({
        entity_type: entityType, entity_id: null, chat_id: Number(CHAT_ID), thread_id: threadId, message_id: messageId,
      })
    }
  }
  await post(communityTexts, COMMUNITY_THREAD_ID, 'community')
  // Nothing went out: leave all of it queued for tomorrow.
  if (posted === 0) {
    await send(ADMIN_CHAT_ID, ADMIN_PASTE_THREAD_ID,
      `⚠️ Daily community post: Telegram refused it, ${communities.length} new communities are not announced yet. It is tried again tomorrow.`)
    return new Response('telegram error', { status: 500 })
  }
  await post(chatTexts, CHATS_THREAD_ID, 'community_chat')

  const { error: markError } = await supabase.from('community_announce_queue')
    .update({ announced_at: new Date().toISOString() }).in('community_id', communities.map(c => c.id))
  if (markError) console.error('not marked as announced:', markError.message)
  if (failed.length || markError) {
    await send(ADMIN_CHAT_ID, ADMIN_PASTE_THREAD_ID, [
      '⚠️ Daily community post:',
      ...(markError ? ['The communities could not be marked as announced and would be posted again tomorrow.'] : []),
      ...(failed.length ? ['Not posted, please check:', ...failed] : []),
    ].join('\n').slice(0, 4000))
  }

  console.log(`Announced ${communities.length} communities`)
  return new Response(`announced ${communities.length}`, { status: 200 })
})
