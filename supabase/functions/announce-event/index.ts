import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { buildRichCaption, isClassSeries, soldOutText, TEACHER_ROLES, slugify } from '../_shared/announce-format.ts'
import { sameSiblingAlreadyAnnounced } from '../_shared/series-guard.ts'
import { reportLostPost, sendPhoto, type TelegramResult } from '../_shared/send-photo.ts'
import { syncEventLists } from '../_shared/tg-lists.ts'

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN')!
const CHAT_ID   = Deno.env.get('TELEGRAM_PUBLIC_CHAT_ID')!
const WEBHOOK_SECRET = Deno.env.get('ANNOUNCE_WEBHOOK_SECRET')!
const ADMIN_CHAT_ID = Deno.env.get('TELEGRAM_ADMIN_CHAT_ID')
const ADMIN_PASTE_THREAD_ID = Number(Deno.env.get('TELEGRAM_ADMIN_PASTE_THREAD_ID') ?? 0)
const FESTIVAL_THREAD_ID  = Number(Deno.env.get('TELEGRAM_PUBLIC_THREAD_ID')!)
const WORKSHOP_THREAD_IDS: Record<string, number> = {
  americas: Number(Deno.env.get('TELEGRAM_WORKSHOP_AMERICAS_THREAD_ID')!),
  emea:     Number(Deno.env.get('TELEGRAM_WORKSHOP_EMEA_THREAD_ID')!),
  apac:     Number(Deno.env.get('TELEGRAM_WORKSHOP_APAC_THREAD_ID')!),
}
// Festivals' full rich-card post lives in its own topic, separate from FESTIVAL_THREAD_ID
// (which stays the terse running index — t.me/citreasurehunt/174). This is that dedicated
// full-post topic (t.me/citreasurehunt/426), the festival equivalent of a regional workshop
// topic. Decided 2026-09-14.
const FESTIVAL_CARD_THREAD_ID = Number(Deno.env.get('TELEGRAM_FESTIVAL_CARD_THREAD_ID')!)

// I-197: events without a CI tag (Axis Syllabus, water dance, BMC, dance improvisation, ...) have one
// topic of their own, "Beyond CI" (t.me/citreasurehunt/3480). Without the secret they skip the group.
const NEIGHBORS_THREAD_ID = Number(Deno.env.get('TELEGRAM_NEIGHBORS_THREAD_ID') ?? 0)

// Same three business regions as lib/continents.ts's CONTINENT_COUNTRIES — duplicated here
// because edge functions run standalone in Deno and can't import from lib/. Keep in sync if
// that list changes.
const CONTINENT_COUNTRIES: Record<string, string[]> = {
  americas: [
    "AG","AR","BB","BO","BR","BS","BZ","CA","CL","CO","CR","CU","DM","DO","EC","GD",
    "GT","GY","HN","HT","JM","KN","LC","MX","NI","PA","PE","PR","PY","SR","SV","TT",
    "US","UY","VC","VE",
  ],
  emea: [
    "AD","AL","AT","BA","BE","BG","BY","CH","CY","CZ","DE","DK","EE","ES","FI","FR",
    "GB","GR","HR","HU","IE","IS","IT","LI","LT","LU","LV","MC","MD","ME","MK","MT",
    "NL","NO","PL","PT","RO","RS","SE","SI","SK","SM","UA","XK",
    "AM","AZ","GE","RU",
    "TR",
    "AE","BH","IQ","IR","IL","JO","KW","LB","OM","PS","QA","SA","SY","YE",
    "AO","BF","BI","BJ","BW","CD","CF","CG","CI","CM","CV","DJ","DZ","EG","ER","ET",
    "GA","GH","GM","GN","GQ","GW","KE","KM","LR","LS","LY","MA","MG","ML","MR","MU",
    "MW","MZ","NA","NE","NG","RW","SC","SD","SL","SN","SO","SS","ST","SZ","TD","TG",
    "TN","TZ","UG","ZA","ZM","ZW",
  ],
  apac: [
    "AF","BD","BT","IN","LK","MV","NP","PK",
    "BN","ID","KH","LA","MM","MY","PH","SG","TH","TL","VN",
    "CN","HK","JP","KP","KR","MN","MO","TW",
    "KG","KZ","TJ","TM","UZ",
    "AU","FJ","NZ","PG","SB","TO","VU","WS",
  ],
}

function regionFor(country: string): string | null {
  for (const [region, codes] of Object.entries(CONTINENT_COUNTRIES)) {
    if (codes.includes(country)) return region
  }
  return null
}

// Day-span (inclusive), not nights: Thu-Sun = 4 days = festival topic; Fri-Sun = 3 days =
// regional workshop topic. Decided 2026-07-14.
function daySpan(start: string, end: string | null): number {
  if (!end) return 1
  const s = new Date(start + 'T00:00:00Z')
  const e = new Date(end + 'T00:00:00Z')
  return Math.round((e.getTime() - s.getTime()) / 86400000) + 1
}

Deno.serve(async (req) => {
  // Security review 2026-09-05, fixed 2026-09-10: this function runs with verify_jwt = false
  // (see supabase/config.toml — the database trigger caller sends no user JWT), which previously
  // left it callable by anyone on the internet with a fabricated {record: ...} body — arbitrary
  // content published to the official Telegram group as this project's bot. Require the
  // webhook's own bearer secret, exactly like cleanup-tg-messages; the pg_net trigger function
  // that replaced supabase_functions.http_request sends it from the Vault-stored
  // announce_webhook_secret (migration 20260910120000).
  if (req.headers.get('Authorization') !== `Bearer ${WEBHOOK_SECRET}`) {
    return new Response('unauthorized', { status: 401 })
  }

  const { record: event, old_record, backfill } = await req.json()
  // I-197: beyond_ci_backfill() posts events that were live before the "Beyond CI" topic existed.
  // Silent, into that topic only, and also when the event was posted in a CI topic back then.
  const isBackfill = backfill === true

  // Only fire when status transitions to 'published' for the first time
  if (old_record?.status === 'published' || event?.status !== 'published') {
    return new Response('skip', { status: 200 })
  }

  // Never announce backfilled/past events — this channel is for genuinely new, upcoming
  // events. A publish on something that already happened (e.g. a backfilled series module)
  // would read as "New:" on an event nobody can still attend.
  const today = new Date().toISOString().slice(0, 10)
  if (event.start_date < today) {
    return new Response('skip: past event', { status: 200 })
  }

  // I-191: online programs never reach the group. Its topics (festival index, regional workshop
  // list) are about travelling somewhere; an online program gets the channel post with #Online.
  if (event.format === 'online') {
    return new Response('skip: online event (group excluded)', { status: 200 })
  }

  // 1-day events don't reach the group — its two topics (festival index, regional workshop
  // list) are for things people travel for. A 1-day event still gets the public channel post
  // and the website listing, just not a group thread entry. Decided 2026-09-14.
  const days = daySpan(event.start_date, event.end_date)
  if (days === 1) {
    return new Response('skip: 1-day event (group excluded)', { status: 200 })
  }
  // I-171 DEC-8: a class series spans weeks, which would read as a "4+ day" festival here, but it
  // is a local weekly class. Like a one-day workshop it gets the channel post only.
  if (isClassSeries(event)) {
    return new Response('skip: class series (group excluded)', { status: 200 })
  }

  // The group is a CI community, so only events tagged CI reach its CI topics. All other practices
  // go to the "Beyond CI" topic, dance improvisation included (it counted as CI until 2026-12-28).
  // Untagged events count as CI. Decided 2026-10-10 after a water-only retreat landed in the CI
  // festival topics; supersedes I-073's "announce with a [discipline]
  // marker" rule for the group.
  const disciplines: string[] = event.discipline ?? []
  const isNeighbor = disciplines.length > 0 && !disciplines.includes('contact_improvisation')
  if (isNeighbor && !NEIGHBORS_THREAD_ID) {
    return new Response('skip: no CI discipline (group excluded)', { status: 200 })
  }

  if (isBackfill && !isNeighbor) {
    return new Response('skip: CI event (backfill is for the Beyond CI topic)', { status: 200 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  // Dedup: skip if already announced (e.g. webhook fired twice)
  const { data: existing } = await supabase
    .from('tg_announcements')
    .select('id, thread_id')
    .eq('entity_type', 'event')
    .eq('entity_id', event.id)

  if (existing?.some(row => !isBackfill || row.thread_id === NEIGHBORS_THREAD_ID)) {
    return new Response('already announced', { status: 200 })
  }

  // Series de-dup: same title + same people as an announced sibling -> silent. See
  // _shared/series-guard.ts for the rule and its history (replaced the recurring-only rule
  // 2026-10-14).
  if (await sameSiblingAlreadyAnnounced(supabase, event, 'event')) {
    return new Response('skip: identical series sibling already announced', { status: 200 })
  }

  // Legacy Telegram Markdown treats _ * ` [ as formatting characters — an unescaped one
  // in organizer-controlled text (title, venue name) can break message parsing (send
  // fails) or bleed formatting into surrounding text. [ ] are replaced rather than
  // escaped since they sit inside the link label syntax itself.
  //
  // The backslash MUST be in the escaped set, and in the same single pass as the others
  // (I-165, flagged by CodeQL js/incomplete-sanitization). Without it the escaping is
  // self-defeating: a title of "Contact \_Jam\_ Berlin" escapes to "Contact \\_Jam\\_ Berlin",
  // which Telegram reads as a literal backslash followed by an *unescaped* underscore, so the
  // organizer-controlled text still opens italics. Escaping \ first in a separate .replace()
  // would be wrong too, since the later pass would then double-escape what it just added.
  const escapeMarkdown = (s: string) => s.replace(/\[/g, '(').replace(/\]/g, ')').replace(/([\\_*`])/g, '\\$1')

  // Use "announce_name (if set) or venue name" for known venues; city otherwise. Revised
  // 2026-08-12: restored the ", City" suffix on venue-name locations — dropped 2026-08-10
  // (NLit/Fools' Valley) on the reasoning that a venue flagged show_in_announce is inherently
  // more recognizable than its town, but that broke down for venues like Dance Base/Laban
  // Building whose name alone doesn't place them for readers outside that local CI scene.
  // A famous one-of-a-kind retreat name may not need the city; a generic-sounding venue name
  // reads as ambiguous without it. Erring toward always including the city is safer than
  // re-litigating recognizability per venue.
  let location: string = event.city
  if (event.venue_id) {
    const { data: venue } = await supabase
      .from('venues')
      .select('show_in_announce, name, announce_name')
      .eq('id', event.venue_id)
      .single()
    if (venue?.show_in_announce) {
      location = `${venue.announce_name ?? venue.name}, ${event.city}`
    }
  }

  // 4+ days -> festival topic. Fewer -> regional workshop topic by event.country; falls back
  // to the festival topic if the country isn't in any region bucket (unmapped code) so an
  // event never silently fails to announce.
  // The neighbors topic takes every length and region, with the photo card only.
  const isFestival = !isNeighbor && days >= 4
  const threadId = isNeighbor
    ? NEIGHBORS_THREAD_ID
    : isFestival
    ? FESTIVAL_THREAD_ID
    : WORKSHOP_THREAD_IDS[regionFor(event.country) ?? ''] ?? FESTIVAL_THREAD_ID

  // Full post goes to a different topic for festivals (FESTIVAL_CARD_THREAD_ID) than for
  // workshops (their own regional topic doubles as both index and full post — there's no
  // separate terse line there).
  const cardThreadId = isFestival ? FESTIVAL_CARD_THREAD_ID : threadId

  // Same rich photo-card format as the public channel — price/level/teachers, not just a
  // title. Originally only the 1-3 day workshop path got this (2026-07-22: those days have no
  // equivalent "list" to fall back on), while festivals got just the terse index line below.
  // Festivals now get both: the index line stays in FESTIVAL_THREAD_ID, the card goes to its
  // own topic. Decided 2026-09-14.
  const { data: teacherRows } = await supabase
    .from('event_teachers')
    .select('role, profiles(name)')
    .eq('event_id', event.id)
  // profiles(name) is a to-one join, but the untyped Supabase client infers it as an array —
  // runtime shape is a single object (per the ?.name access), so cast rather than fight it.
  type TeacherRow = { role: string; profiles: { name: string } | null }
  const teacherNames = [...new Set(
    ((teacherRows ?? []) as unknown as TeacherRow[])
      .filter(row => TEACHER_ROLES.has(row.role))
      .map(row => row.profiles?.name)
      .filter(Boolean),
  )]
  const caption = buildRichCaption(event, teacherNames, location)

  // Falls back to a text-only sendMessage with the same caption when there's no image, rather
  // than skipping outright (unlike the channel's photo-first design) — an event with no photo
  // still deserves a real announcement here, since for 1-3 day events this topic is its only
  // group visibility.
  async function sendRichCard(toThreadId: number): Promise<TelegramResult> {
    return event.image_url
      ? sendPhoto(BOT_TOKEN, event.image_url, {
          chat_id: CHAT_ID,
          message_thread_id: toThreadId,
          caption,
          parse_mode: 'HTML',
          disable_notification: isBackfill,
        })
      : (await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: CHAT_ID,
            message_thread_id: toThreadId,
            text: caption,
            parse_mode: 'HTML',
            disable_notification: isBackfill,
            link_preview_options: { is_disabled: true },
          }),
        })).json()
  }

  async function recordAnnouncement(fromThreadId: number, sending: Promise<TelegramResult>): Promise<boolean> {
    const tgData: TelegramResult = await sending.catch((error) => ({ ok: false, description: `${error}` }))
    if (!tgData.ok || !tgData.result) {
      console.error('Telegram error:', JSON.stringify(tgData))
      await reportLostPost(BOT_TOKEN, ADMIN_CHAT_ID, ADMIN_PASTE_THREAD_ID, 'group', event, tgData.description)
      return false
    }
    await supabase.from('tg_announcements').insert({
      entity_type: 'event',
      entity_id:   event.id,
      chat_id:     Number(CHAT_ID),
      thread_id:   fromThreadId,
      message_id:  tgData.result.message_id,
    })
    return true
  }

  if (isFestival) {
    const title = escapeMarkdown(event.title)
    const url   = `https://citreasurehunt.com/events/${event.short_id}-${slugify(event.title)}`
    const isCi = disciplines.includes('contact_improvisation')
    const disciplineTag = !isCi && disciplines.length ? `[${disciplines.join(', ')}] ` : ''
    const soldOut = soldOutText(event)
    const text = `New: ${disciplineTag}${toFlag(event.country)} ${formatDates(event.start_date, event.end_date)} — [${title}](${url}), ${escapeMarkdown(location)}${soldOut ? ` · ${soldOut}` : ''}`

    const listPost = fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        message_thread_id: threadId,
        text,
        parse_mode: 'Markdown',
        link_preview_options: { is_disabled: true },
      }),
    }).then((res) => res.json())
    if (!(await recordAnnouncement(threadId, listPost))) {
      return new Response('telegram error', { status: 500 })
    }

    const cardPosted = await recordAnnouncement(cardThreadId, sendRichCard(cardThreadId))
    // I-206: the event joins Steve's list in the same topic, with or without its card.
    await syncEventLists()
    if (!cardPosted) return new Response('telegram error', { status: 500 })
  } else {
    if (!(await recordAnnouncement(threadId, sendRichCard(threadId)))) {
      return new Response('telegram error', { status: 500 })
    }
  }

  console.log(`Announced: ${event.short_id} — ${event.title}`)
  return new Response('ok', { status: 200 })
})

function toFlag(code: string): string {
  return [...code.toUpperCase()].map(c =>
    String.fromCodePoint(c.charCodeAt(0) + 127397),
  ).join('')
}

// Shows the year only when it's not the current year — most events post within the year they
// happen, where a bare "Oct 1-3" reads fine, but a Movement Artisans module announced in 2026 for
// Oct 2027 without a year reads as next month, not next year (I-168).
function formatDates(start: string, end: string | null): string {
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const currentYear = new Date().getUTCFullYear()
  const s = new Date(start + 'T00:00:00Z')
  const sy = s.getUTCFullYear(), sm = MONTHS[s.getUTCMonth()], sd = s.getUTCDate()
  if (!end || end === start) {
    return sy !== currentYear ? `${sm} ${sd}, ${sy}` : `${sm} ${sd}`
  }
  const e  = new Date(end + 'T00:00:00Z')
  const ey = e.getUTCFullYear(), em = MONTHS[e.getUTCMonth()], ed = e.getUTCDate()
  if (sy !== ey) {
    // Crosses a year boundary — always show both years explicitly, since "Dec 29-Jan 10" alone
    // hides that the span crosses into a different year.
    return `${sm} ${sd}, ${sy}-${em} ${ed}, ${ey}`
  }
  const yearSuffix = sy !== currentYear ? `, ${sy}` : ''
  return s.getUTCMonth() === e.getUTCMonth()
    ? `${sm} ${sd}-${ed}${yearSuffix}`
    : `${sm} ${sd}-${em} ${ed}${yearSuffix}`
}
