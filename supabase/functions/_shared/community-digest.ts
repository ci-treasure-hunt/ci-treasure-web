// I-029 (2026-12-28): new communities are announced together, once a day, instead of one message
// each (21 in one evening). Text only; announce-community does the sending.
import { escapeHtml, toFlag } from './announce-format.ts'

export type DigestEntry = {
  /** Display name, not yet escaped. */
  name: string
  country: string | null
  /** Symbol of a non-general community type, '' for the default. */
  emoji: string
  /** Chat platforms ("WhatsApp"); empty when the community has no chat group. */
  chats: string[]
}

// Telegram's limit is 4096 characters after parsing.
const MAX_CHARS = 3800

const flag = (country: string | null) => (country ? toFlag(country) : '🌐')

/**
 * The messages for one topic: none without entries, the familiar single line for one community, and
 * otherwise a headline with one line per country. Long lists continue in a further message.
 */
export function digestMessages(entries: DigestEntry[], kind: 'communities' | 'chats'): string[] {
  const label = (e: DigestEntry) =>
    escapeHtml(e.name) + (kind === 'chats' ? ` (${e.chats.join(', ')})` : '')
  const list = kind === 'chats' ? entries.filter(e => e.chats.length > 0) : entries
  if (list.length === 0) return []
  if (list.length === 1) {
    return [`✨☝️${flag(list[0].country)}${list[0].emoji} ${label(list[0])} new on the list☝️✨`]
  }

  const byCountry = new Map<string, DigestEntry[]>()
  for (const e of list) byCountry.set(e.country ?? '', [...(byCountry.get(e.country ?? '') ?? []), e])
  // Named countries by code, groups without a country last.
  const countries = [...byCountry.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))

  const messages: string[] = []
  let current = `✨☝️ ${list.length} new ${kind === 'chats' ? 'chat groups' : 'communities'} on the list ☝️✨\n`
  for (const country of countries) {
    const names = byCountry.get(country)!.map(label).sort((a, b) => a.localeCompare(b))
    let line = `\n${flag(country || null)} ${names[0]}`
    for (const name of names.slice(1)) {
      if (current.length + line.length + name.length + 2 > MAX_CHARS) {
        messages.push((current + line).trim())
        current = ''
        line = `${flag(country || null)} ${name}`
      } else line += `, ${name}`
    }
    if (current && current.length + line.length > MAX_CHARS) {
      messages.push(current.trim())
      current = ''
    }
    current += line
  }
  messages.push(current.trim())
  return messages
}
