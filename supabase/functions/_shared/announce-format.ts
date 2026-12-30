// Shared rich-caption formatting for the two Telegram announcers that use the photo-card
// format: announce-event-channel (always) and announce-event (2026-07-22 — now also used for
// 2-3 day workshop announcements in their regional group topic, not just the public channel).
// Extracted 2026-07-22 rather than duplicated a second time — this logic has already had one
// real bug fixed in it (qIIy's truncation edge case), and duplicating debugged logic risks the
// two copies drifting apart silently.

export const TYPE_EMOJI: Record<string, string> = {
  jam: '✨', long_jam: '✨', workshop: '✋', training: '🎓', festival: '🎪',
  retreat: '🌿', camp: '⛺', intensive: '💫', residency: '🏡', class: '📚',
  lab: '🔬', underscore: '⭕', cdp: '🌀', performance: '🎭', lecture: '🎤', other: '📌',
}

export const LEVEL_LABEL: Record<string, string> = {
  all_levels: 'All levels', mixed: 'Mixed levels', beginner: 'Beginner',
  intermediate: 'Intermediate', advanced: 'Advanced',
}

// Hashtag labels — CamelCase, no spaces (Telegram hashtags break on whitespace/punctuation).
export const TYPE_HASHTAG: Record<string, string> = {
  jam: 'Jam', long_jam: 'LongJam', workshop: 'Workshop', training: 'Training', festival: 'Festival',
  retreat: 'Retreat', camp: 'Camp', intensive: 'Intensive', residency: 'Residency', class: 'Class',
  lab: 'Lab', underscore: 'Underscore', cdp: 'CDP', performance: 'Performance', lecture: 'Lecture',
}

// I-184: a deliberately small subset of events.features (lib/event-features.ts in the web app)
// gets a hashtag, the facts that decide whether someone can go at all. Not all 32 values: posts
// already carry country/type/practice tags. Mirrored in ci-treasure-hunt/scripts/edit_announcement.py.
// #Underscore and #CDP match the old event-type hashtags in TYPE_HASHTAG, so older posts stay findable.
export const FEATURE_HASHTAG: Record<string, string> = {
  residential: 'Residential', work_exchange: 'WorkExchange', scholarships: 'Scholarships',
  childcare: 'Childcare', family_friendly: 'FamilyFriendly', live_music: 'LiveMusic',
  underscore: 'Underscore', contemplative_dance: 'CDP', sauna: 'Sauna',
}

// Every discipline present gets a hashtag, including CI (as #CI) — see the note at the call site
// for why #CI isn't skipped as a "baseline" tag.
export const DISCIPLINE_HASHTAG: Record<string, string> = {
  contact_improvisation: 'CI', somatic_movement: 'SomaticMovement',
  dance_improvisation: 'DanceImprovisation', dance_theatre: 'DanceTheatre',
  authentic_movement: 'AuthenticMovement', bmc: 'BMC', butoh: 'Butoh',
  conscious_dance: 'ConsciousDance', contemporary_dance: 'ContemporaryDance',
  acroyoga: 'AcroYoga', axis_syllabus: 'AxisSyllabus', water_dance: 'WaterDance',
}

// Country names for hashtags — covers every country currently in the DB (checked 2026-07-20) plus
// a handful of likely future ones. Falls back to the raw ISO code for anything not listed here, so
// an unmapped country never breaks a post.
export const COUNTRY_NAME: Record<string, string> = {
  DE: 'Germany', US: 'USA', IT: 'Italy', ES: 'Spain', FR: 'France', CA: 'Canada', GB: 'UK',
  NL: 'Netherlands', PT: 'Portugal', GR: 'Greece', NO: 'Norway', ID: 'Indonesia',
  CH: 'Switzerland', TH: 'Thailand', IN: 'India', PL: 'Poland', AT: 'Austria', MD: 'Moldova',
  UA: 'Ukraine', PE: 'Peru', SK: 'Slovakia', DK: 'Denmark', TR: 'Turkey', HR: 'Croatia',
  SE: 'Sweden', LT: 'Lithuania', CZ: 'Czechia', KR: 'SouthKorea', AU: 'Australia', MX: 'Mexico',
  CN: 'China', HU: 'Hungary', FI: 'Finland', AR: 'Argentina', EC: 'Ecuador', BR: 'Brazil',
  BE: 'Belgium', IE: 'Ireland', RO: 'Romania', BG: 'Bulgaria', SI: 'Slovenia', EE: 'Estonia',
  LV: 'Latvia', IS: 'Iceland', JP: 'Japan', IL: 'Israel', ZA: 'SouthAfrica', NZ: 'NewZealand',
  CO: 'Colombia', CL: 'Chile', UY: 'Uruguay', CR: 'CostaRica', EG: 'Egypt', MY: 'Malaysia',
  TW: 'Taiwan', VN: 'Vietnam', RS: 'Serbia', SG: 'Singapore', PH: 'Philippines', HK: 'HongKong',
  NP: 'Nepal', LK: 'SriLanka', KH: 'Cambodia', CY: 'Cyprus', MT: 'Malta', LU: 'Luxembourg',
  GE: 'Georgia', AM: 'Armenia', MA: 'Morocco', AE: 'UAE', BO: 'Bolivia', GT: 'Guatemala',
  PR: 'PuertoRico', BY: 'Belarus', KZ: 'Kazakhstan', KG: 'Kyrgyzstan', UZ: 'Uzbekistan',
}

// Hashtag form of a country: the map above, else the English name from Intl with spaces and
// punctuation dropped (SG once posted as "#SG", 2026-10-21), else the raw code.
const intlRegionNames = new Intl.DisplayNames(['en'], { type: 'region' })
export function countryHashtag(code: string): string {
  if (COUNTRY_NAME[code]) return COUNTRY_NAME[code]
  try {
    const name = intlRegionNames.of(code)?.replace(/[^A-Za-z]/g, '')
    if (name) return name
  } catch { /* invalid code: fall through */ }
  return code
}

// Primary teaching roles for the headline teacher line — excludes musician/guest/assistant,
// which are secondary credits, not what "🧑‍🏫" signals.
export const TEACHER_ROLES = new Set(['teacher', 'facilitator', 'intensive'])

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Matches slugify() in ci-treasure-web/lib/events.ts (SLUG_CHAR_MAP omitted — NFD-normalize
// already strips ł/ø/đ/ð/þ/å-style diacritics down to their base letter for this purpose).
// The site 301-redirects a bare short_id URL to this full slug, so posting the slug directly
// avoids the extra redirect hop on every click.
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function toFlag(code: string): string {
  return [...code.toUpperCase()].map(c =>
    String.fromCodePoint(c.charCodeAt(0) + 127397),
  ).join('')
}

// Shows the year only when it's not the current year — most events post within the year they
// happen, where a bare "Oct 1-3" reads fine, but a Movement Artisans module announced in 2026 for
// Oct 2027 without a year reads as next month, not next year (I-168).
export function formatDates(start: string, end: string | null): string {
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

type PriceItem = {
  amount?: number
  currency?: string
  description?: string
  // I-211: first and last day the price applies, inclusive, in the event's timezone.
  valid_from?: string
  valid_through?: string
}

const SKIP_KEYWORDS = ['deposit', 'single', 'day pass', 'drop-in', 'work-study']
const MAX_SUFFIX_LEN = 40

// minimumFractionDigits: 0 drops the ".00" on whole amounts (found live: "$420.00–$560.00" reads
// worse than "$420–$560") while still showing real cents when a price genuinely has them.
//
// Intl.NumberFormat throws on a non-ISO-4217 currency string — found live 2026-07-22:
// "Pound"/"pounds" from the self-service form's free-text currency field crashed this whole
// announce function (both announce-event's workshop path and announce-event-channel, since
// both call headlinePrice), silently dropping the announcement entirely. Fall back to a
// plain "123 CODE" label instead of throwing.
function fmtMoney(amountMinor: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2,
    }).format(amountMinor / 100)
  } catch {
    return `${amountMinor / 100} ${currency}`
  }
}

// Truncate defensively regardless of how well the parsing above worked — free-text descriptions
// can't be fully bulletproofed (found via qIIy, whose description has no clean separator and would
// otherwise dump ~190 chars into the caption as a parenthetical).
function shortLabel(description: string): string {
  const label = description.split(' — ')[0].split(':')[0].trim()
  return label.length > MAX_SUFFIX_LEN ? `${label.slice(0, MAX_SUFFIX_LEN).trim()}…` : label
}

function todayIn(timezone: string | null | undefined, now: Date): string {
  try {
    // en-CA writes YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

// Headline price. Two real patterns found in live data (2026-07-20), handled differently:
//
// 1. Sliding scale (`6cmy` Jam on Orcas Island, `MoS4` JamJam Festival) — tiers represent one
//    pay-what-you-can price, not alternative products. "First tier" is the wrong model here in
//    either direction: Orcas lists high-to-low, JamJam lists low-to-high, so picking item[0] would
//    sometimes show the ceiling as if it were the minimum. Detected via a "sliding scale" keyword
//    in the description and rendered as a min-max range instead.
// 2. Everything else — first tier in the array is the intended headline price (checked against 5
//    real live events, organizers consistently list the main/full price first, exceptions after).
//    Skip forward past any tier that looks like an add-on/exception, not the main offer
//    (deposit, single-item, day-pass, drop-in, work-study discount).
//
// I-211: only prices that apply today count, or the coming ones when none does. If all have ended,
// the post shows no price. Same rule as applicablePrices() in lib/price-dates.ts.
export function headlinePrice(
  price: { items?: PriceItem[] } | null,
  timezone?: string | null,
  now = new Date(),
): string | null {
  const today = todayIn(timezone, now)
  const open = (price?.items ?? []).filter(i => !(i.valid_through && i.valid_through < today))
  const current = open.filter(i => !(i.valid_from && i.valid_from > today))
  const items = (current.length ? current : open).filter(
    i => typeof i.amount === 'number' && i.currency,
  ) as (PriceItem & Required<Pick<PriceItem, 'amount' | 'currency'>>)[]
  if (!items.length) return null

  const sliding = items.filter(i => (i.description ?? '').toLowerCase().includes('sliding scale'))
  if (sliding.length >= 2) {
    const currency = sliding[0].currency!
    const amounts = sliding.map(i => i.amount!)
    const lo = fmtMoney(Math.min(...amounts), currency)
    const hi = fmtMoney(Math.max(...amounts), currency)
    return lo === hi ? `${lo} (sliding scale)` : `${lo}–${hi} (sliding scale)`
  }

  const item = items.find(i => !SKIP_KEYWORDS.some(k => (i.description ?? '').toLowerCase().includes(k)))
    ?? items[0]
  if (item.amount === 0) return 'Free'
  const formatted = fmtMoney(item.amount!, item.currency!)
  const suffixParts = [
    item.description ? shortLabel(item.description) : null,
    item.valid_through ? `until ${formatDates(item.valid_through, null)}` : null,
  ].filter(Boolean)
  const suffix = suffixParts.length ? ` (${suffixParts.join(', ')})` : ''
  return `From ${formatted}${suffix}`
}

// Time-of-day for a single-day event, e.g. "10:30-18:00". Multi-day events get nothing: the
// stored pair means "first day's start, last day's end" (I-170), which needs a sentence to
// explain and only has room for one on the event page itself. No timezone either — the caption
// already carries a flag and a location, and a local reader reads a local event in local time
// (same reasoning as formatCardTimeRange in ci-treasure-web/lib/event-display.ts).
//
// Added 2026-09-19, before inviting one-day workshop submissions: a 1-day event is excluded
// from the group by day-span (see announce-event), so this channel card is its only
// announcement, and "Sep 26" alone doesn't say whether it's a morning, an evening or all day.
export function formatTimeOfDay(
  start_date: string,
  end_date: string | null,
  start_time: string | null,
  end_time: string | null,
): string | null {
  if (end_date && end_date !== start_date) return null
  if (!start_time) return null
  const start = start_time.slice(0, 5)
  const end = end_time ? end_time.slice(0, 5) : null
  return end && end !== start ? `${start}-${end}` : start
}

// I-171 DEC-8: a class series booked as a whole is one `class` row spanning weeks, its sessions
// dated segments. Same marker and wording as isClassSeries()/formatClassSeriesLabel() in
// ci-treasure-web/lib/event-display.ts (Deno can't import from there): "12-week class series ·
// Thursdays 19:00-21:00".
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']

export function isClassSeries(event: { type: string; start_date: string; end_date: string | null }): boolean {
  return event.type === 'class' && Boolean(event.end_date) && event.start_date < (event.end_date as string)
}

export function formatClassSeries(event: {
  start_date: string
  end_date: string | null
  start_time?: string | null
  end_time?: string | null
  segments?: { items?: Array<{ start_date?: string }> } | null
}): string {
  const days = new Set<number>()
  const dated = (event.segments?.items ?? []).filter((s) => typeof s.start_date === 'string')
  for (const s of dated.length ? dated : [{ start_date: event.start_date }]) {
    days.add(new Date(`${s.start_date}T12:00:00Z`).getUTCDay())
  }
  const order = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  const mf = order.map((d) => (d + 6) % 7)
  const consecutive = mf.every((d, i) => i === 0 || d === mf[i - 1] + 1)
  const dayText =
    order.length === 1
      ? WEEKDAY_PLURAL[order[0]]
      : consecutive && order.length >= 3
        ? `${WEEKDAY_SHORT[order[0]]}-${WEEKDAY_SHORT[order[order.length - 1]]}`
        : `${order.slice(0, -1).map((d) => WEEKDAY_SHORT[d]).join(', ')} & ${WEEKDAY_SHORT[order[order.length - 1]]}`
  const spanDays =
    Math.round((Date.parse(`${event.end_date}T00:00:00Z`) - Date.parse(`${event.start_date}T00:00:00Z`)) / 86400000) + 1
  const weeks = Math.ceil(spanDays / 7)
  const start = event.start_time ? event.start_time.slice(0, 5) : null
  const end = event.end_time ? event.end_time.slice(0, 5) : null
  const time = start ? (end && end !== start ? `${start}-${end}` : start) : ''
  return `${weeks > 1 ? `${weeks}-week class series` : 'Class series'} · ${dayText}${time ? ` ${time}` : ''}`
}

// I-199: null when open/unknown or cancelled. Mirrored in ci-treasure-hunt/scripts/edit_announcement.py.
export function soldOutText(event: { availability?: string | null; cancelled?: boolean | null }): string | null {
  if (event.cancelled) return null
  if (event.availability === 'sold_out') return 'Sold out'
  if (event.availability === 'waitlist') return 'Sold out, waiting list open'
  return null
}

export type RichCaptionEvent = {
  type: string
  title: string
  short_id: string
  // null for an online program (I-191); format says which.
  country: string | null
  format?: string | null
  // I-191: an online course without dates; its start/end are only the listing period.
  self_paced?: boolean | null
  start_date: string
  end_date: string | null
  start_time?: string | null
  end_time?: string | null
  price: { items?: PriceItem[] } | null
  timezone?: string | null
  level: string | null
  discipline: string[] | null
  features?: string[] | null
  segments?: { items?: Array<{ start_date?: string }> } | null
  availability?: string | null
  cancelled?: boolean | null
}

// Builds the photo-card caption shared by announce-event-channel and announce-event's
// (2026-07-22) 2-3 day workshop path. `location` and `teacherNames` are resolved by the caller
// (venue-name-vs-city and event_teachers differ slightly by call site).
export function buildRichCaption(event: RichCaptionEvent, teacherNames: string[], location: string): string {
  const eventUrl = `https://citreasurehunt.com/events/${event.short_id}-${slugify(event.title)}`

  const timeOfDay = formatTimeOfDay(
    event.start_date,
    event.end_date,
    event.start_time ?? null,
    event.end_time ?? null,
  )

  const lines: string[] = [
    `${TYPE_EMOJI[event.type] ?? '📌'} <a href="${eventUrl}">${escapeHtml(event.title)}</a>`,
    event.format === 'online' || !event.country
      ? `💻 ${escapeHtml(location)}`
      : `${toFlag(event.country)} ${escapeHtml(location)}`,
    event.self_paced
      ? '📅 Self-paced, start anytime'
      : isClassSeries(event)
      ? `📅 ${formatDates(event.start_date, event.end_date)} · ${escapeHtml(formatClassSeries(event))}`
      : `📅 ${formatDates(event.start_date, event.end_date)}${timeOfDay ? ` · ${timeOfDay}` : ''}`,
  ]

  const soldOut = soldOutText(event)
  if (soldOut) lines.push(`🎟️ ${soldOut}`)

  const price = headlinePrice(event.price, event.timezone)
  const level = event.level ? LEVEL_LABEL[event.level] ?? event.level : null
  if (price || level) {
    lines.push([price ? `🏷️ ${escapeHtml(price)}` : null, level ? `📶 ${level}` : null].filter(Boolean).join(' · '))
  }

  if (teacherNames.length) {
    const shown = teacherNames.slice(0, 3)
    const rest = teacherNames.length - shown.length
    lines.push(`🧑‍🏫 ${escapeHtml(shown.join(', '))}${rest > 0 ? ` +${rest} more` : ''}`)
  }

  // I-191: online programs are tagged #Online in place of a country.
  const hashtags: string[] = [
    event.format === 'online' || !event.country ? '#Online' : `#${countryHashtag(event.country)}`,
  ]
  if (TYPE_HASHTAG[event.type]) hashtags.push(`#${TYPE_HASHTAG[event.type]}`)
  for (const d of (event.discipline ?? [])) {
    if (DISCIPLINE_HASHTAG[d]) hashtags.push(`#${DISCIPLINE_HASHTAG[d]}`)
  }
  // In FEATURE_HASHTAG's order, so posts read consistently whatever order the array is stored in.
  const features = event.features ?? []
  for (const [slug, tag] of Object.entries(FEATURE_HASHTAG)) {
    if (features.includes(slug)) hashtags.push(`#${tag}`)
  }

  return `${lines.join('\n')}\n\n${hashtags.join(' ')}`
}
