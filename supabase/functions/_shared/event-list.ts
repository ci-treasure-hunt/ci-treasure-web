// I-206: the "Upcoming CI Festivals & Intensives (4+ days)" lists in Telegram topic 174. Pure
// functions: which events are listed, how a line reads, and how months are packed into a fixed
// number of messages. Checked by tests/unit/event-list.check.ts.
// Spec: ci-treasure-hunt/docs/issues/i-206-tg-event-lists.md
import { escapeHtml, isClassSeries, slugify, soldOutText, toFlag } from './announce-format.ts'
import { countEntities, visibleLength } from './tg-lists.ts'

export type ListEvent = {
  short_id: string
  title: string
  type: string
  start_date: string
  end_date: string | null
  country: string | null
  city: string | null
  discipline: string[] | null
  format: string | null
  hide: boolean | null
  cancelled: boolean | null
  availability: string | null
  venue: { name: string; announce_name: string | null; show_in_announce: boolean | null } | null
  // Wording set by hand (tg_event_labels). null = use the rules; place '' = no place.
  label: { title: string | null; place: string | null } | null
}

export const SLOTS = 5
export const MAX_ENTITIES = 95
export const MAX_CHARS = 3900
export const LONG_LABEL = 70
const MAX_RUNNING_DAYS = 31
const RULE = '——————————————————'
const CALENDAR = 'https://citreasurehunt.com/events'
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const heading = (html: string) => `<b><u>${html}</u></b>`
const a = (label: string, url: string) => `<a href="${url}">${escapeHtml(label)}</a>`

function daySpan(start: string, end: string | null): number {
  if (!end) return 1
  return Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1
}

// Same rules as announce-event uses for this topic, plus `hide`: keep the two in step.
export function isListed(e: ListEvent, today: string): boolean {
  const days = daySpan(e.start_date, e.end_date)
  if (days < 4 || (e.end_date ?? e.start_date) < today) return false
  if (e.hide || e.format === 'online' || isClassSeries(e)) return false
  if (e.discipline?.length && !e.discipline.includes('contact_improvisation')) return false
  // Nobody can join a year-long training halfway.
  return !(days > MAX_RUNNING_DAYS && e.start_date < today)
}

// The month heading carries the year. It stays after a season or month, where it belongs to the
// name ("CI Residency Winter 2027").
const YEAR = /(?<!\b(?:Winter|Spring|Summer|Autumn|Fall|January|February|March|April|May|June|July|August|September|October|November|December))\s+20\d\d(?:\s?[/-]\s?(?:20)?\d\d)?(?=$|:|\s+(?:with|w\/)\s)/gi

export function shortTitle(title: string): string {
  let t = title.trim()
    .replace(/\bContact (?:Improvisation|Improvisación|Improvisacion|Improv)(?![\p{L}])/giu, 'CI')
    .replace(/\bContato Improvisa(?:ção|cao)(?![\p{L}])/giu, 'CI')
    .replace(/\bBody-Mind Centering\b/gi, 'BMC')
    .replace(YEAR, '')
    // "Movement Artisans - Module 1: At the Crossroads": the number tells the dates apart.
    .replace(/^(.{3,}?)\s*[—–:-]\s*(Module \d+)\b.*$/i, '$1 $2')
  if (t.length > 40) t = t.replace(/\bwith\b/g, 'w/')
  if (t.length > 45) t = t.replace(/\b(?:International|Internacional)\b/g, 'Intl.')
  if (t.length > 50) {
    const head = t.split(/\s*:\s+|\s+[—–]\s+/)[0]
    if (head.length >= 12) t = head
  }
  return t.trim()
}

export function eventLabel(e: ListEvent): { title: string; place: string } {
  const title = e.label?.title ?? shortTitle(e.title)
  if (e.label?.place != null) return { title, place: e.label.place }
  const place = (e.venue?.show_in_announce ? e.venue.announce_name ?? e.venue.name : e.city) ?? ''
  return { title, place: title.toLowerCase().includes(place.toLowerCase()) ? '' : place }
}

export function listDates(start: string, end: string | null): string {
  const [, sm, sd] = start.split('-').map(Number)
  const [, em, ed] = (end ?? start).split('-').map(Number)
  if (start.slice(0, 7) === (end ?? start).slice(0, 7)) return `${sd}-${ed}`
  return sm === em ? `${sd}-${MONTHS[em - 1].slice(0, 3)} ${ed}, ${end!.slice(0, 4)}` : `${sd}-${MONTHS[em - 1].slice(0, 3)} ${ed}`
}

export function eventLine(e: ListEvent): string {
  const { title, place } = eventLabel(e)
  const soldOut = soldOutText(e)
  const note = e.cancelled ? ' · ❌ cancelled' : !soldOut ? '' : e.availability === 'waitlist' ? ' · waiting list' : ' · sold out'
  const url = `https://citreasurehunt.com/events/${e.short_id}-${slugify(e.title)}`
  return `${e.country ? toFlag(e.country) + ' ' : ''}${listDates(e.start_date, e.end_date)} — ${a(title, url)}${place ? `, ${escapeHtml(place)}` : ''}${note}`
}

const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`

export type ListLinks = {
  overview: string
  // The posted messages, by slot (0-based); null before the first post.
  slot: (i: number) => string | null
  topics: { international: string; emea: string; americas: string; apac: string }
}
export type RenderedLists = { texts: string[]; used: number; listed: number; left: number; longLabels: { short_id: string; label: string }[] }

type Block = { month: string; continued: boolean; lines: string[] }

// Spreads whole months over the messages, in order, as evenly as possible by number of events, so no
// message stands empty while there are enough months (Jan, 2026-12-30). null = some month or
// combination doesn't fit; the caller then fills the messages from the top.
function spread(blocks: Block[], fits: (slot: number, blocks: Block[]) => boolean): Block[][] | null {
  const parts = Math.min(SLOTS, blocks.length)
  const memo = new Map<string, { cost: number; split: Block[][] } | null>()
  const best = (from: number, slot: number): { cost: number; split: Block[][] } | null => {
    if (slot === parts) return from === blocks.length ? { cost: 0, split: [] } : null
    const key = `${from}#${slot}`
    if (memo.has(key)) return memo.get(key)!
    let found: { cost: number; split: Block[][] } | null = null
    for (let to = from + 1; to <= blocks.length - (parts - slot - 1); to++) {
      const group = blocks.slice(from, to)
      if (!fits(slot, group)) break
      const rest = best(to, slot + 1)
      if (!rest) continue
      const cost = group.reduce((n, b) => n + b.lines.length, 0) ** 2 + rest.cost
      if (!found || cost < found.cost) found = { cost, split: [group, ...rest.split] }
    }
    memo.set(key, found)
    return found
  }
  return blocks.length ? best(0, 0)?.split ?? null : null
}

// Always returns SLOTS texts, each with "Last updated: {DATE}". When a month is over the later ones
// move up by editing and nothing is posted again.
export function renderEventLists(all: ListEvent[], today: string, links: ListLinks): RenderedLists {
  const events = all.filter(e => isListed(e, today)).sort((x, y) =>
    x.start_date.localeCompare(y.start_date) || (x.end_date ?? '').localeCompare(y.end_date ?? '') || x.title.localeCompare(y.title))
  const months = new Map<string, string[]>()
  for (const e of events) {
    const ym = e.start_date.slice(0, 7)
    months.set(ym, [...(months.get(ym) ?? []), eventLine(e)])
  }

  const jump = [...months.keys()]
  const head = (i: number, slotOf: Map<string, number>) => {
    const lines = [heading(`🏕 Upcoming CI Festivals &amp; Intensives (4+ days)${i ? ` (continued, ${i + 1})` : ''}`), 'Last updated: {DATE}',
      `back to ${a('🗺 THE CI TREASURE LIST - OVERVIEW', links.overview)}`]
    if (i === 0) {
      const t = links.topics
      lines.push(RULE, 'Want to share an event? Post it here:',
        `4+ days → ${a('International', t.international)}`,
        `2-3 days → ${a('EMEA', t.emea)} | ${a('Americas', t.americas)} | ${a('Asia-Pacific', t.apac)}`)
      // Only months in a later message need a link.
      const later = jump.filter(m => (slotOf.get(m) ?? 0) > 0)
      if (later.length) {
        lines.push(RULE, `Jump to: ${later.map(m => {
          const url = links.slot(slotOf.get(m)!)
          return url ? a(monthName(m), url) : monthName(m)
        }).join(' · ')}`)
      }
    }
    return lines.join('\n')
  }
  const foot = (left: number) => `${RULE}\n${left ? `+ ${left} later event${left === 1 ? '' : 's'}: ` : ''}${a('Full calendar on the website', CALENDAR)}`
  const blockText = (b: Block) => `${RULE}\n${heading(`${monthName(b.month)}${b.continued ? ' (continued)' : ''}`)}\n${b.lines.join('\n')}`
  const compose = (i: number, blocks: Block[], slotOf: Map<string, number>, end: string) =>
    [head(i, slotOf), ...blocks.map(blockText), ...(end ? [end] : [])].join('\n')

  // Room is measured with every month linked in the first message and the longest footer.
  const worst = new Map(jump.map(m => [m, 1]))
  const fits = (i: number, blocks: Block[]) => {
    const text = compose(i, blocks, worst, foot(999))
    // A month link not posted yet still needs its place.
    const unlinked = i === 0 && !links.slot(1) ? jump.length : 0
    return countEntities(text) + unlinked <= MAX_ENTITIES && visibleLength(text) <= MAX_CHARS
  }

  const even = spread([...months].map(([month, lines]) => ({ month, continued: false, lines })), fits)
  const slots: Block[][] = even ?? [[]]
  let left = 0
  for (const [month, lines] of even ? [] : months) {
    if (left) { left += lines.length; continue }
    const whole: Block = { month, continued: false, lines }
    const cur = () => slots[slots.length - 1]
    if (fits(slots.length - 1, [...cur(), whole])) { cur().push(whole); continue }
    if (cur().length && slots.length < SLOTS) slots.push([])
    if (fits(slots.length - 1, [...cur(), whole])) { cur().push(whole); continue }
    // A month too big for one message runs on into the next.
    let block: Block = { month, continued: false, lines: [] }
    for (let i = 0; i < lines.length; i++) {
      if (!fits(slots.length - 1, [...cur(), { ...block, lines: [...block.lines, lines[i]] }])) {
        if (block.lines.length) cur().push(block)
        if (slots.length === SLOTS) { left = lines.length - i; block = { ...block, lines: [] }; break }
        slots.push([])
        block = { month, continued: block.continued || block.lines.length > 0, lines: [] }
      }
      block.lines.push(lines[i])
    }
    if (block.lines.length) cur().push(block)
  }

  const slotOf = new Map<string, number>()
  slots.forEach((bs, i) => bs.forEach(b => { if (!slotOf.has(b.month)) slotOf.set(b.month, i) }))
  const texts = Array.from({ length: SLOTS }, (_, i) => i < slots.length
    ? compose(i, slots[i], slotOf, i === slots.length - 1 ? foot(left) : '')
    : [head(i, slotOf), RULE, `Later months will appear here. ${a('Full calendar on the website', CALENDAR)}`].join('\n'))

  const longLabels = events.map(e => {
    const { title, place } = eventLabel(e)
    return { short_id: e.short_id, label: place ? `${title}, ${place}` : title }
  }).filter(l => l.label.length > LONG_LABEL)
  return { texts, used: slots.length, listed: events.length - left, left, longLabels }
}
