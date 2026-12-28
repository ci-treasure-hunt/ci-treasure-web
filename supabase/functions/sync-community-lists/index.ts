import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { escapeHtml, toFlag } from '../_shared/announce-format.ts'
import { communityDisplayName } from '../_shared/community-name.ts'
import { moveBotLinks } from '../_shared/telegram-bot.ts'

// I-029 stage 3: Steve maintains the Telegram community lists (topic 13) and chat-link lists
// (topic 30) himself. Renders every list from the communities table, compares it with the text he
// last posted (tg_list_messages), and posts or edits only what changed. A bot can only edit its own
// messages, so the lists are posted by Steve once and edited in place from then on, which keeps
// their t.me links valid. Spec: ci-treasure-hunt/docs/issues/i-029-tg-community-lists.md.
//
// POST body: {"target": "preview" | "live"}
//   preview: the admin group's mock topics (communities 913, chats 915), for dry runs
//   live:    the public group's topics 13 and 30
// Auth: the same bearer secret as the announce functions.
//
// Community topic (13): Steve owns the overview too, since 2026-12-21 (Jan's 13/14 was deleted by
// accident the day US & Canada split into two parts). A bot can only post at the bottom of a topic,
// so whenever a community list needs a new part (or on {"rebuild": true}) Steve rebuilds the topic:
// a placeholder overview first, then every list in order, then copies of the "new on the list"
// notifications still live, then he deletes all older messages of his there and fills the overview
// with links to the lists. Messages others posted in the topic stay; Steve can't see them.
//
// Chat topic (30): the overview 30/64 stays Jan's (linked from the welcome message). When a chat
// list message is posted for the first time, Steve sends Jan the updated chat overview to paste.

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN')!
const WEBHOOK_SECRET = Deno.env.get('ANNOUNCE_WEBHOOK_SECRET')!
const PUBLIC_CHAT_ID = Deno.env.get('TELEGRAM_PUBLIC_CHAT_ID')!
const ADMIN_CHAT_ID = Deno.env.get('TELEGRAM_ADMIN_CHAT_ID')!
const ADMIN_PASTE_THREAD_ID = Number(Deno.env.get('TELEGRAM_ADMIN_PASTE_THREAD_ID')!)

const TARGETS = {
  live: { chatId: PUBLIC_CHAT_ID, communities: 13, chats: 30, linkBase: 'https://t.me/citreasurehunt' },
  preview: { chatId: ADMIN_CHAT_ID, communities: 913, chats: 915, linkBase: 'https://t.me/c/3802325852' },
} as const

// Steve's overview message is stored in tg_list_messages as list_key 'overview'.
const OVERVIEW_KEY = 'overview'
const OVERVIEW_TITLE = '🗺 THE CI TREASURE LIST - OVERVIEW'
const CHAT_OVERVIEW = 'https://t.me/citreasurehunt/30/64'
const RULE = '——————————————————————-'

// Telegram drops formatting after 100 entities in one message, and every link is one. A list is
// split into parts at country boundaries before that; WARN_LINKS warns Jan early.
const MAX_LINKS = 95
const WARN_LINKS = 85
const MAX_CHARS = 3900

// ---------------------------------------------------------------------------------------------
// Lists. `countries` fixes the order of country sections; countries of a list's `regions` that
// aren't named are appended alphabetically, so a community from a new country still lands
// somewhere sensible. `areas` are city values of multi-country groups shown at the top
// ("CI Latinoamérica", city "Latin America"). Decided with Jan 2026-10-15.
type ListDef = {
  key: string
  title: string
  globe: string
  group: 'AMERICAS' | 'EUROPE, MIDDLE EAST & AFRICA' | 'ASIA-PACIFIC'
  countries: string[]
  regions?: string[]
  areas?: string[]
  alphabetical?: boolean
}

const LISTS: ListDef[] = [
  // Canada and the US were one list "US & CANADA" until it outgrew one message (2026-12-21).
  { key: 'canada', title: 'CANADA', globe: '🌎', group: 'AMERICAS', countries: ['CA'] },
  { key: 'us', title: 'UNITED STATES', globe: '🌎', group: 'AMERICAS', countries: ['US'], regions: ['North America'] },
  { key: 'latin-america', title: 'LATIN AMERICA & CARIBBEAN', globe: '🌎', group: 'AMERICAS', countries: [], regions: ['Central America & Caribbean', 'South America'], areas: ['Latin America'], alphabetical: true },
  { key: 'nordics-baltics', title: 'NORDICS & BALTICS', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: ['IS', 'NO', 'SE', 'DK', 'FI', 'EE', 'LV', 'LT'], regions: ['Nordics & Baltics'] },
  { key: 'uk-ireland', title: 'UK & IRELAND', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: ['GB', 'IE'] },
  { key: 'france-benelux', title: 'FRANCE & BENELUX', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: ['FR', 'BE', 'NL', 'LU'], regions: ['Western Europe'] },
  { key: 'germany', title: 'GERMANY', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: ['DE'] },
  { key: 'austria-switzerland', title: 'AUSTRIA & SWITZERLAND', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: ['AT', 'CH', 'LI'] },
  { key: 'central-eastern-europe', title: 'CENTRAL & EASTERN EUROPE', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: [], regions: ['Central & Eastern Europe', 'Balkans'], alphabetical: true },
  { key: 'spain-portugal', title: 'SPAIN & PORTUGAL', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: ['ES', 'PT', 'AD'] },
  { key: 'italy-greece-malta', title: 'ITALY, GREECE & MALTA', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: ['IT', 'GR', 'MT', 'SM', 'CY'], regions: ['Southern Europe'] },
  { key: 'russia-caucasus-mideast-africa', title: 'RUSSIA, CAUCASUS, MIDDLE EAST & AFRICA', globe: '🌍', group: 'EUROPE, MIDDLE EAST & AFRICA', countries: ['RU', 'BY', 'GE', 'AM', 'AZ', 'TR', 'IL', 'AE'], regions: ['Russia & Belarus', 'West Asia & Caucasus', 'Africa'] },
  { key: 'asia', title: 'ASIA', globe: '🌏', group: 'ASIA-PACIFIC', countries: [], regions: ['East Asia', 'Southeast Asia', 'South Asia', 'Central Asia'], areas: ['Asia'], alphabetical: true },
  { key: 'australia-nz', title: 'AUSTRALIA & NEW ZEALAND', globe: '🌏', group: 'ASIA-PACIFIC', countries: ['AU', 'NZ'], regions: ['Oceania'] },
]

// Countries wide east-to-west are ordered east to west (Jan's US list runs Boston … LA);
// everywhere else north to south.
const EAST_TO_WEST = new Set(['US', 'CA', 'AU', 'RU'])

// Same symbols as the overview's legend. General gets 🌀 in the community lists (as Jan's do),
// but nothing on chat-list lines.
const TYPE_EMOJI: Record<string, string> = {
  'General CI Community': '🌀', 'Jam Series': '🔄', 'Collective': '👥', 'Network or Association': '🌐', 'Festival': '🎪', 'CI Training': '🎓',
  'Teacher Network or Channel': '👤', 'Studio or Space': '🏠', 'Other': '📦',
}

// Country names as Jan writes them, where Intl differs.
const COUNTRY_NAME: Record<string, string> = {
  GB: 'UK', US: 'United States', CZ: 'Czech Republic', HK: 'Hong Kong (China)', AE: 'UAE', TR: 'Turkey', KR: 'South Korea',
  RU: 'Russia', MD: 'Moldova',
}
const intlNames = new Intl.DisplayNames(['en'], { type: 'region' })
function countryName(iso: string): string {
  if (COUNTRY_NAME[iso]) return COUNTRY_NAME[iso]
  try { return intlNames.of(iso) ?? iso } catch { return iso }
}

// Which chat list section a country falls in.
const AMERICAS = new Set(['AG','AR','BB','BO','BR','BS','BZ','CA','CL','CO','CR','CU','DM','DO','EC','GD','GT','GY','HN','HT','JM','KN','LC','MX','NI','PA','PE','PR','PY','SR','SV','TT','US','UY','VC','VE'])
const APAC = new Set(['AF','BD','BT','IN','LK','MV','NP','PK','BN','ID','KH','LA','MM','MY','PH','SG','TH','TL','VN','CN','HK','JP','KP','KR','MN','MO','TW','KG','KZ','TJ','TM','UZ','AU','FJ','NZ','PG','SB','TO','VU','WS'])
function area(c: Community): 'Americas' | 'Asia-Pacific' | 'EMEA' | 'Worldwide' {
  if (!c.country) {
    const city = norm(c.city ?? '')
    if (city.includes('latin') || city.includes('america')) return 'Americas'
    if (city.includes('asia') || city.includes('pacific')) return 'Asia-Pacific'
    return 'Worldwide'
  }
  if (AMERICAS.has(c.country)) return 'Americas'
  if (APAC.has(c.country)) return 'Asia-Pacific'
  return 'EMEA'
}

// ---------------------------------------------------------------------------------------------
type Community = {
  id: string; slug: string; name: string; type: string | null; city: string | null; country: string | null
  region: string | null; lat: number | null; lng: number | null
  website: string | null; telegram_group: string | null; telegram_channel: string | null; whatsapp_channel: string | null
  facebook_group: string | null; facebook_page: string | null; instagram: string | null; youtube: string | null
  calendar: string | null; newsletter: string | null; other_resource: string | null; other_resource_label: string | null
  invites: { platform: string; url: string; label: string | null }[]
  /** Chat platforms whose invite link expired (broken_since): no link, a request for the new one. */
  expired: string[]
}

function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

// Shared with announce-community: add the city only where the name doesn't already say where.
const displayName = (c: Community) => communityDisplayName(c, c.country ? [countryName(c.country)] : [])

// Country-wide groups first: the city is the country itself, or the name carries the country.
function isCountryWide(c: Community): boolean {
  if (!c.country) return true
  const names = [countryName(c.country), intlNames.of(c.country) ?? ''].map(norm).filter(Boolean)
  const city = norm(c.city ?? '')
  if (!city || names.includes(city)) return true
  // A festival happens in one place. A group that names its own town before the country
  // ("Contact Improvisation Corfu, Greece") is local; one that leads with the country
  // ("Contact Improvisation in Netherlands (& Amsterdam)") is the national group.
  if (c.type === 'Festival') return false
  const nameN = ` ${norm(c.name)} `
  const countryAt = Math.min(...names.map(n => nameN.indexOf(` ${n} `)).filter(i => i >= 0))
  if (!Number.isFinite(countryAt)) return false
  const countryWords = names.flatMap(n => n.split(' '))
  const cityWords = city.split(' ').filter(w => w.length >= 4 && !countryWords.includes(w))
  const cityAt = Math.min(...[` ${city} `, ...cityWords.map(w => ` ${w} `)].map(t => nameN.indexOf(t)).filter(i => i >= 0))
  return !(cityAt < countryAt)
}

const isMessenger = (u: string) => /messenger\.com|m\.me\//i.test(u)
const withScheme = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)
// escapeHtml leaves '"' alone (fine in text), so an href also escapes it: a quote in a stored URL
// would otherwise end the attribute, and Telegram rejects the whole list message.
const escapeAttr = (s: string) => escapeHtml(s).replace(/"/g, '&quot;')
const a = (label: string, url: string) => `<a href="${escapeAttr(withScheme(url))}">${escapeHtml(label)}</a>`

const PLATFORM_NAME: Record<string, string> = { telegram: 'Telegram', whatsapp: 'WhatsApp', signal: 'Signal', line: 'LINE' }

function communityLine(c: Community): string {
  const inv = (p: string) => c.invites.find(i => i.platform === p)?.url
  const parts: string[] = []
  if (c.website) parts.push(a('Website', c.website))
  const tg = inv('telegram') ?? c.telegram_group
  if (tg && c.telegram_channel) parts.push(a('Telegram Group', tg), a('Telegram Channel', c.telegram_channel))
  else if (tg) parts.push(a('Telegram', tg))
  else if (c.telegram_channel) parts.push(a('Telegram', c.telegram_channel))
  if (inv('whatsapp')) parts.push(a('WhatsApp', inv('whatsapp')!))
  if (c.whatsapp_channel) parts.push(a('WhatsApp Channel', c.whatsapp_channel))
  if (inv('signal')) parts.push(a('Signal', inv('signal')!))
  if (inv('line')) parts.push(a('LINE', inv('line')!))
  if (c.facebook_group && c.facebook_page) parts.push(a('Facebook Group', c.facebook_group), a('Facebook Page', c.facebook_page))
  else if (c.facebook_group || c.facebook_page) parts.push(a('Facebook', (c.facebook_group ?? c.facebook_page)!))
  if (c.instagram) parts.push(a('Instagram', c.instagram))
  if (c.youtube) parts.push(a('Youtube', c.youtube))
  if (c.calendar) parts.push(a('Calendar', c.calendar))
  if (c.newsletter) parts.push(a('Newsletter', c.newsletter))
  if (c.other_resource) {
    parts.push(a(c.other_resource_label ?? (isMessenger(c.other_resource) ? 'Messenger' : 'More'), c.other_resource))
  }
  // An expired invite stays visible as a request, so whoever knows the new link can send it.
  if (c.expired.length > 0) {
    const names = c.expired.map(p => PLATFORM_NAME[p] ?? p).join(' & ')
    parts.push(`${names} link expired, ${a('send us the new one', `https://citreasurehunt.com/communities/${c.slug}#invite`)}`)
  }
  const emoji = TYPE_EMOJI[c.type ?? ''] ?? '🌀'
  return `${emoji} ${escapeHtml(displayName(c))}: ${parts.join(' | ') || '(no links yet)'}`
}

function sortWithinCountry(list: Community[], iso: string | null): Community[] {
  const eastWest = iso ? EAST_TO_WEST.has(iso) : false
  return [...list].sort((x, y) => {
    const wx = isCountryWide(x) ? 0 : 1, wy = isCountryWide(y) ? 0 : 1
    if (wx !== wy) return wx - wy
    if (eastWest) return (Number(y.lng ?? -999)) - (Number(x.lng ?? -999))
    return (Number(y.lat ?? -999)) - (Number(x.lat ?? -999))
  })
}

// Countries of a list in display order.
function countryOrder(def: ListDef, present: Set<string>): string[] {
  const fixed = def.countries.filter(c => present.has(c))
  const rest = [...present].filter(c => !def.countries.includes(c)).sort((x, y) => countryName(x).localeCompare(countryName(y)))
  return def.alphabetical ? [...fixed, ...rest].sort((x, y) => countryName(x).localeCompare(countryName(y))) : [...fixed, ...rest]
}

function listFor(c: Community): ListDef | null {
  if (!c.country) {
    const city = norm(c.city ?? '')
    return LISTS.find(l => (l.areas ?? []).some(ar => norm(ar) === city)) ?? null
  }
  return LISTS.find(l => l.countries.includes(c.country!)) ??
    LISTS.find(l => (l.regions ?? []).includes(c.region ?? '')) ?? null
}

// ---------------------------------------------------------------------------------------------
type Section = { heading: string | null; lines: string[]; label?: string }
// labels: per part, the labels of the sections in it (country names), to name the parts of a split list.
type Rendered = { key: string; parts: string[]; links: number; labels?: string[][] }

const countLinks = (s: string) => (s.match(/<a href=/g) ?? []).length
// Length as Telegram counts it: tags don't count, each entity counts as one character. Only a
// count, never rendered, so entities collapse to a placeholder in one pass.
const visibleLength = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&(?:amp|lt|gt|quot);/g, '_').length

// Packs sections into as few messages as fit the link and length limits. The header goes on the
// first part only; later parts say "(continued)".
function pack(header: (part: number) => string, sections: Section[], labels: string[][] = []): string[] {
  const parts: string[] = []
  let cur = header(1)
  let started = false
  labels.push([])
  const flush = () => { parts.push(cur.trimEnd()); cur = header(parts.length + 1); started = false; labels.push([]) }
  for (const s of sections) {
    // Headings are plain text (country and section names) and need escaping; lines are HTML already.
    const block = [s.heading && escapeHtml(s.heading), ...s.lines].filter(Boolean).join('\n') + `\n${RULE}\n`
    const candidate = cur + block
    if (started && (countLinks(candidate) > MAX_LINKS || visibleLength(candidate) > MAX_CHARS)) flush()
    cur += block
    started = true
    if (s.label) labels[labels.length - 1].push(s.label)
  }
  parts.push(cur.trimEnd())
  return parts
}

const DATE_LINE = /^Last updated: .*$/m
function today(): string {
  return new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' })
}

function renderCommunityLists(all: Community[], overviewUrl: string): Rendered[] {
  const byList = new Map<string, Community[]>()
  const unplaced: Community[] = []
  for (const c of all) {
    if (area(c) === 'Worldwide' && !listFor(c)) continue // worldwide resources live in Jan's overview
    const l = listFor(c)
    if (!l) { unplaced.push(c); continue }
    byList.set(l.key, [...(byList.get(l.key) ?? []), c])
  }
  if (unplaced.length) console.warn('No list for:', unplaced.map(c => `${c.slug} (${c.country}, ${c.region})`).join(', '))

  return LISTS.map(def => {
    const members = byList.get(def.key) ?? []
    const sections: Section[] = []
    const multi = members.filter(c => !c.country)
    if (multi.length) sections.push({ heading: null, lines: multi.map(communityLine), label: 'Region-wide' })
    const present = new Set(members.filter(c => c.country).map(c => c.country!))
    for (const iso of countryOrder(def, present)) {
      const inCountry = sortWithinCountry(members.filter(c => c.country === iso), iso)
      sections.push({ heading: `${toFlag(iso)} ${countryName(iso)}`, lines: inCountry.map(communityLine), label: countryName(iso) })
    }
    const header = (part: number) => [
      `${def.globe} ${escapeHtml(def.title)} – CI COMMUNITIES{PARTLABEL}`,
      '',
      'Last updated: {DATE}',
      a(`back to ${OVERVIEW_TITLE}`, overviewUrl),
      RULE,
      '',
    ].join('\n')
    const labels: string[][] = []
    // A split list names each part by its countries: "FRANCE & BENELUX – CI COMMUNITIES (France)".
    const parts = pack(header, sections, labels).map((p, i, all) =>
      p.replace('{PARTLABEL}', all.length > 1 ? ` (${escapeHtml(labels[i].join(', ') || `part ${i + 1}`)})` : ''))
    return { key: def.key, parts, links: parts.reduce((n, p) => n + countLinks(p), 0), labels }
  })
}

// Chat lists: one line per group, flag + linked name.
function chatLine(c: Community, url: string): string {
  const flag = c.country ? toFlag(c.country) : (area(c) === 'Worldwide' ? '🌐' : '🌎')
  const emoji = c.type && c.type !== 'General CI Community' ? (TYPE_EMOJI[c.type] ?? '') : ''
  // The group's own name where the admin set one (two Bonn groups, JamitHelsinki), else the community.
  const label = c.invites.find(i => i.url === url)?.label?.trim()
  return `${flag}${emoji} ${a(label || displayName(c), url)}`
}

// Same place in the list as the working link would have, asking for the new one instead.
function expiredChatLine(c: Community): string {
  const flag = c.country ? toFlag(c.country) : (area(c) === 'Worldwide' ? '🌐' : '🌎')
  const emoji = c.type && c.type !== 'General CI Community' ? (TYPE_EMOJI[c.type] ?? '') : ''
  return `${flag}${emoji} ${escapeHtml(displayName(c))}: link expired, ${a('send us the new one', `https://citreasurehunt.com/communities/${c.slug}#invite`)}`
}

function orderForChats(list: Community[]): Community[] {
  // Same order as the community lists: list order, then country order, then within country.
  const listIndex = (c: Community) => { const l = listFor(c); return l ? LISTS.indexOf(l) : -1 }
  return [...list].sort((x, y) => {
    const lx = listIndex(x), ly = listIndex(y)
    if (lx !== ly) return lx - ly
    if ((x.country ?? '') !== (y.country ?? '')) {
      const def = LISTS[lx]
      if (!def) return (x.country ?? '').localeCompare(y.country ?? '')
      const order = countryOrder(def, new Set([x.country, y.country].filter(Boolean) as string[]))
      if (!x.country) return -1
      if (!y.country) return 1
      return order.indexOf(x.country) - order.indexOf(y.country)
    }
    return sortWithinCountry([x, y], x.country)[0] === x ? -1 : 1
  })
}

function renderChatLists(all: Community[]): Rendered[] {
  const ordered = orderForChats(all)
  const tgGroup = (c: Community) => c.invites.find(i => i.platform === 'telegram')?.url ?? c.telegram_group
  const inv = (c: Community, p: string) => c.invites.find(i => i.platform === p)?.url
  // Working invite for platform p, or the request for a new one if it expired.
  const has = (c: Community, p: string) => Boolean(inv(c, p)) || c.expired.includes(p)
  const line = (c: Community, p: string) => (inv(c, p) ? chatLine(c, inv(c, p)!) : expiredChatLine(c))

  const back = a('back to overview of CI chat groups', CHAT_OVERVIEW)
  const make = (key: string, title: string, intro: string[], sections: Section[]): Rendered => {
    const header = (part: number) =>
      [`${escapeHtml(title)}${part > 1 ? ` (continued, ${part})` : ''}`, back, RULE, ...intro, 'Last updated: {DATE}', RULE, ''].join('\n')
    const parts = pack(header, sections.filter(s => s.lines.length))
    return { key, parts, links: parts.reduce((n, p) => n + countLinks(p), 0) }
  }

  const tgSection = (ar: string) => ordered.filter(c => area(c) === ar && (tgGroup(c) || c.expired.includes('telegram')))
    .map(c => (tgGroup(c) ? chatLine(c, tgGroup(c)!) : expiredChatLine(c)))
  const telegram = make('chats-telegram', '⚡️ Quick list of CI Telegram groups (TG Channels 👇)', [], [
    { heading: null, lines: tgSection('Worldwide') },
    { heading: 'Telegram Groups Asia-Pacific', lines: tgSection('Asia-Pacific') },
    { heading: 'Telegram Groups Europe, Middle East & Africa', lines: tgSection('EMEA') },
    { heading: 'Telegram Groups Americas', lines: tgSection('Americas') },
    { heading: 'Telegram Channels', lines: ordered.filter(c => c.telegram_channel).map(c => chatLine(c, c.telegram_channel!)) },
  ])

  const privacy = ['⚠️ Privacy notice: WhatsApp groups show all members\' phone numbers to everyone in the group, please join only if you\'re okay with that! ⚠️', RULE]
  const wa = (ar: string) => ordered.filter(c => area(c) === ar && has(c, 'whatsapp')).map(c => line(c, 'whatsapp'))
  const whatsappAmApac = make('chats-whatsapp-americas-apac', '⚡️ Quick list of CI WhatsApp groups (Americas & Asia-Pacific)', privacy, [
    { heading: 'WhatsApp Groups Americas', lines: wa('Americas') },
    { heading: 'WhatsApp Groups Asia-Pacific', lines: wa('Asia-Pacific') },
  ])
  const whatsappEmea = make('chats-whatsapp-emea', '⚡️ Quick list of CI WhatsApp groups (Europe, Middle East & Africa)', privacy, [
    { heading: 'WhatsApp Groups Europe, Middle East & Africa', lines: [...wa('EMEA'), ...wa('Worldwide')] },
  ])

  const other = make('chats-signal-line-messenger', '⚡️ Quick list of CI Signal / LINE / Facebook Messenger groups', [], [
    { heading: 'Signal groups', lines: ordered.filter(c => has(c, 'signal')).map(c => line(c, 'signal')) },
    { heading: 'LINE groups', lines: ordered.filter(c => has(c, 'line')).map(c => line(c, 'line')) },
    { heading: 'Facebook Messenger groups', lines: ordered.filter(c => c.other_resource && isMessenger(c.other_resource)).map(c => chatLine(c, c.other_resource!)) },
  ])
  return [telegram, whatsappAmApac, whatsappEmea, other]
}

// Steve's overview of the community topic: legend, then every list linked, grouped by region. A
// list in several parts links each part. `link(key, part)` gives the message link or null.
function renderOverview(lists: Rendered[], all: Community[], link: (key: string, part: number) => string | null): string {
  const types = new Set(all.map(c => c.type ?? ''))
  // Worldwide groups (Family CI, CI & Acrobatics) belong to no list: they're listed here in full.
  const worldwide = all.filter(c => area(c) === 'Worldwide' && !listFor(c)).sort((x, y) => x.name.localeCompare(y.name)).map(communityLine)
  // Only types that published communities still have (Studio or Space moved to venues).
  const legend = Object.entries(TYPE_EMOJI).filter(([t]) => types.has(t)).map(([t, e]) => `${e} ${escapeHtml(t)}`).join(' · ')
  const groups: string[] = []
  for (const g of ['AMERICAS', 'EUROPE, MIDDLE EAST & AFRICA', 'ASIA-PACIFIC'] as const) {
    const globe = g === 'AMERICAS' ? '🌎' : g === 'ASIA-PACIFIC' ? '🌏' : '🌍'
    const lines = LISTS.filter(l => l.group === g).map(l => {
      const name = l.title.split(' ').map(w => (['&', 'US', 'UK'].includes(w) ? w : w[0] + w.slice(1).toLowerCase())).join(' ')
      const r = lists.find(x => x.key === l.key)
      const first = link(l.key, 1)
      if (!r || r.parts.length < 2) return `→ ${first ? a(name, first) : escapeHtml(name)}`
      // A split list: "→ US & Canada: Canada · United States", each part linked by its countries.
      const named = r.parts.map((_, i) => {
        const label = r.labels?.[i]?.join(', ') || `part ${i + 1}`
        const u = link(l.key, i + 1)
        return u ? a(label, u) : escapeHtml(label)
      })
      return `→ ${escapeHtml(name)}: ${named.join(' · ')}`
    })
    groups.push(`${globe} ${escapeHtml(g)}\n${lines.join('\n')}`)
  }
  return [
    OVERVIEW_TITLE, '', 'Find your CI community!', 'Last updated: {DATE}', RULE, legend, RULE, '',
    ...(worldwide.length ? ['🌐 WORLDWIDE', ...worldwide, ''] : []),
    groups.join('\n\n'), '', RULE, a('Chat groups (Telegram, WhatsApp, Signal …)', CHAT_OVERVIEW),
    a('All communities on the map', 'https://citreasurehunt.com/communities'),
  ].join('\n')
}

// ---------------------------------------------------------------------------------------------
type TgResult = { ok: boolean; result?: { message_id: number }; description?: string; error_code?: number; parameters?: { retry_after?: number } }
// Several communities published together start one run each. The runs that lose the race send the text
// the first one already posted, and Telegram refuses it: the list is up to date, not an error.
const isNotModified = (r: TgResult) => !r.ok && (r.description ?? '').includes('message is not modified')

async function tg(method: string, body: Record<string, unknown>): Promise<TgResult> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const data: TgResult = await res.json()
    // A rebuild sends ~20 messages in a row; Telegram allows about 20 a minute in one group.
    if (!data.ok && data.error_code === 429 && attempt < 3) {
      await sleep(((data.parameters?.retry_after ?? 5) + 1) * 1000)
      continue
    }
    if (!data.ok && !isNotModified(data)) console.error(`${method} failed:`, JSON.stringify(data))
    return data
  }
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const alreadyGone = (r: TgResult) => !r.ok && r.error_code === 400 && /not found/i.test(r.description ?? '')

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${WEBHOOK_SECRET}`) return new Response('unauthorized', { status: 401 })
  const body = await req.json().catch(() => ({}))
  const targetName = body.target === 'live' ? 'live' : 'preview'
  const target = TARGETS[targetName]
  const chatId = Number(target.chatId)
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const { data: rows, error } = await supabase.from('communities')
    .select('id, slug, name, type, city, country, region, lat, lng, website, telegram_group, telegram_channel, whatsapp_channel, facebook_group, facebook_page, instagram, youtube, calendar, newsletter, other_resource, other_resource_label, community_invites(platform, url, label, broken_since)')
    .eq('status', 'published').is('deleted_at', null)
    // I-197: the Telegram group is CI; groups of other practices are listed on the website only.
    .contains('discipline', ['contact_improvisation'])
  if (error) return new Response(`db error: ${error.message}`, { status: 500 })
  type InviteRow = Community['invites'][number] & { broken_since: string | null }
  const all: Community[] = (rows ?? []).map((r: Record<string, unknown>) => {
    const invites = (r.community_invites as InviteRow[] | null) ?? []
    return {
      ...moveBotLinks(r as unknown as Community),
      invites: invites.filter(i => !i.broken_since),
      expired: invites.filter(i => i.broken_since).map(i => i.platform),
    }
  })

  type Stored = { list_key: string; part: number; thread_id: number; message_id: number; posted_text: string }
  const { data: stored } = await supabase.from('tg_list_messages').select('*').eq('chat_id', chatId)
  const storedMap = new Map<string, Stored>((stored ?? []).map((s: Stored) => [`${s.list_key}#${s.part}`, s]))
  const link = (key: string, part = 1) => {
    const s = storedMap.get(`${key}#${part}`)
    const thread = key.startsWith('chats-') ? target.chats : target.communities
    return s ? `${target.linkBase}/${thread}/${s.message_id}` : null
  }

  const log: string[] = []
  const warnings: string[] = []
  const newChatMessages: string[] = []
  const date = today()

  // Rebuild the community topic when asked, or when a list needs a part that has no message yet:
  // a new message can only go to the bottom of the topic, below the notifications.
  let communityLists = renderCommunityLists(all, link(OVERVIEW_KEY) ?? CHAT_OVERVIEW)
  const missingPart = communityLists.some(r => r.parts.some((_, i) => !storedMap.has(`${r.key}#${i + 1}`)))
  const rebuild = body.rebuild === true || missingPart || !storedMap.has(`${OVERVIEW_KEY}#1`)
  const oldCommunityMessages = (stored ?? []).filter((s: Stored) => Number(s.thread_id) === target.communities).map((s: Stored) => s.message_id)
  if (rebuild) {
    const ov = await tg('sendMessage', { chat_id: target.chatId, message_thread_id: target.communities, text: `${OVERVIEW_TITLE}\n\n(being updated)` })
    if (!ov.ok || !ov.result) return new Response(`overview post failed: ${ov.description}`, { status: 500 })
    await supabase.from('tg_list_messages').delete().eq('chat_id', chatId).eq('thread_id', target.communities)
    const row = { list_key: OVERVIEW_KEY, part: 1, chat_id: chatId, thread_id: target.communities, message_id: ov.result.message_id, posted_text: '', link_count: 0 }
    await supabase.from('tg_list_messages').insert(row)
    for (const [k, s] of [...storedMap]) if (Number(s.thread_id) === target.communities) storedMap.delete(k)
    storedMap.set(`${OVERVIEW_KEY}#1`, row)
    communityLists = renderCommunityLists(all, link(OVERVIEW_KEY)!)
    log.push(`♻️ community topic rebuilt${body.rebuild === true ? '' : ' (a list got a new part)'}`)
    await sleep(3000)
  }

  const jobs = [
    ...communityLists.map(r => ({ ...r, thread: target.communities })),
    ...renderChatLists(all).map(r => ({ ...r, thread: target.chats })),
  ]

  for (const job of jobs) {
    if (job.links >= WARN_LINKS * job.parts.length) warnings.push(`${job.key}: ${job.links} links in ${job.parts.length} message(s)`)
    for (let i = 0; i < job.parts.length; i++) {
      const part = i + 1
      const textNoDate = job.parts[i]
      const prev = storedMap.get(`${job.key}#${part}`)
      if (prev && prev.posted_text.replace(DATE_LINE, '') === textNoDate.replace('Last updated: {DATE}', '')) continue
      const text = textNoDate.replace('{DATE}', date)
      const links = countLinks(text)
      if (prev) {
        const r = await tg('editMessageText', { chat_id: target.chatId, message_id: prev.message_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } })
        const same = isNotModified(r)
        if (!r.ok && !same) { log.push(`✗ ${job.key} #${part}: ${r.description}`); continue }
        await supabase.from('tg_list_messages').update({ posted_text: text, link_count: links, updated_at: new Date().toISOString() })
          .eq('list_key', job.key).eq('part', part).eq('chat_id', chatId)
        prev.posted_text = text
        if (!same) log.push(`✎ ${job.key}${job.parts.length > 1 ? ` #${part}` : ''}`)
      } else {
        const r = await tg('sendMessage', { chat_id: target.chatId, message_thread_id: job.thread, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } })
        if (!r.ok || !r.result) { log.push(`✗ ${job.key} #${part}: ${r.description}`); continue }
        const row = { list_key: job.key, part, chat_id: chatId, thread_id: job.thread, message_id: r.result.message_id, posted_text: text, link_count: links }
        await supabase.from('tg_list_messages').insert(row)
        storedMap.set(`${job.key}#${part}`, row)
        log.push(`＋ ${job.key}${job.parts.length > 1 ? ` #${part}` : ''}`)
        if (job.thread === target.chats) newChatMessages.push(job.key)
      }
      await sleep(rebuild ? 3000 : 1500) // stay under Telegram's per-group rate limit
    }
    // A list that shrank by a part: leave the old part, tell Jan (a rebuild drops it by itself).
    for (const [k] of storedMap) {
      const [key, p] = k.split('#')
      if (key === job.key && Number(p) > job.parts.length) warnings.push(`${job.key}: part ${p} is no longer needed, delete it by hand`)
    }
  }

  if (rebuild) {
    // Notifications still live go below the new lists (copies keep their text), then every older
    // message of Steve's in the topic is deleted: the old lists and overview, and the notifications.
    const { data: notes } = await supabase.from('tg_announcements').select('id, message_id, sent_at')
      .eq('chat_id', chatId).eq('thread_id', target.communities).is('deleted_at', null).order('message_id')
    const liveSince = Date.now() - 7 * 24 * 60 * 60 * 1000 // cleanup-tg-messages removes them after 7 days
    let copied = 0, deleted = 0
    for (const n of notes ?? []) {
      if (new Date(n.sent_at).getTime() > liveSince) {
        const c = await tg('copyMessage', { chat_id: target.chatId, from_chat_id: target.chatId, message_id: n.message_id, message_thread_id: target.communities })
        if (c.ok && c.result) {
          await supabase.from('tg_announcements').update({ message_id: c.result.message_id }).eq('id', n.id)
          copied++
          await sleep(3000)
        } else {
          log.push(`✗ notification ${n.message_id} not copied: ${c.description}`)
          continue
        }
      } else {
        await supabase.from('tg_announcements').update({ deleted_at: new Date().toISOString() }).eq('id', n.id)
      }
      const d = await tg('deleteMessage', { chat_id: target.chatId, message_id: n.message_id })
      if (d.ok || alreadyGone(d)) deleted++
    }
    for (const id of oldCommunityMessages) {
      const d = await tg('deleteMessage', { chat_id: target.chatId, message_id: id })
      if (d.ok || alreadyGone(d)) deleted++
      else log.push(`✗ old message ${id} not deleted: ${d.description}`)
    }
    log.push(`♻️ ${copied} notification(s) moved below the lists, ${deleted} old message(s) deleted`)
  }

  // Steve's overview: rendered from the stored message ids, edited when it changed.
  const overview = storedMap.get(`${OVERVIEW_KEY}#1`)
  if (overview) {
    const text = renderOverview(communityLists, all, link)
    if (overview.posted_text.replace(DATE_LINE, '') !== text.replace('Last updated: {DATE}', '')) {
      const dated = text.replace('{DATE}', date)
      const r = await tg('editMessageText', { chat_id: target.chatId, message_id: overview.message_id, text: dated, parse_mode: 'HTML', link_preview_options: { is_disabled: true } })
      const same = isNotModified(r)
      if (r.ok || same) {
        await supabase.from('tg_list_messages').update({ posted_text: dated, link_count: countLinks(dated), updated_at: new Date().toISOString() })
          .eq('list_key', OVERVIEW_KEY).eq('part', 1).eq('chat_id', chatId)
        if (!same) log.push(`✎ overview → ${link(OVERVIEW_KEY)}`)
      } else log.push(`✗ overview: ${r.description}`)
    }
  }

  // Runs every 6 hours: report only when a list changed (warnings ride along then), never "no changes".
  if (log.length || body.report === true) {
    const report: string[] = [`🤖 List sync (${targetName}) · ${date}`, ...(log.length ? log : ['no changes'])]
    if (warnings.length) report.push('', '⚠️ ' + warnings.join('\n⚠️ '))
    await tg('sendMessage', { chat_id: ADMIN_CHAT_ID, message_thread_id: ADMIN_PASTE_THREAD_ID, text: escapeHtml(report.join('\n')), parse_mode: 'HTML' })
  }

  // The chat overview (30/64) is still Jan's: send him the block to paste when a chat list is new.
  if (newChatMessages.length) {
    const chatLinks = [
      ['Telegram', 'chats-telegram'], ['WhatsApp Americas & Asia-Pacific', 'chats-whatsapp-americas-apac'],
      ['WhatsApp Europe, Middle East & Africa', 'chats-whatsapp-emea'], ['Signal & LINE & Facebook Messenger', 'chats-signal-line-messenger'],
    ].map(([label, key]) => { const l = link(key); return l ? `- ${a(label, l)}` : `- ${escapeHtml(label)}` })
    const chatOverview = ['📋 Chat overview, the list of lists:', '', ...chatLinks].join('\n')
    await tg('sendMessage', { chat_id: ADMIN_CHAT_ID, message_thread_id: ADMIN_PASTE_THREAD_ID, text: chatOverview, parse_mode: 'HTML', link_preview_options: { is_disabled: true } })
  }

  return new Response(JSON.stringify({ target: targetName, rebuild, overview: link(OVERVIEW_KEY), log, warnings }), { status: 200, headers: { 'Content-Type': 'application/json' } })
})
