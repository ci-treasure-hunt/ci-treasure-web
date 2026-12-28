// I-195 C2: text of the "new in <country>" email. Pure, so tests/unit can check it.
import { slugify } from './announce-format.ts'

export type AlertEvent = {
  shortId: string
  title: string
  startDate: string
  endDate: string
  city: string | null
}

const SITE = 'https://citreasurehunt.com'
const MAX_EVENTS = 8

function formatDates(start: string, end: string) {
  const day = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
    })
  return start === end ? day(start) : `${day(start)} to ${day(end)}`
}

export function countryAlertEmail(country: string, countrySlug: string, token: string, events: AlertEvent[]) {
  const shown = events.slice(0, MAX_EVENTS)
  const more = events.length - shown.length
  const one = events.length === 1
  return {
    subject: one
      ? `New in ${country}: ${events[0].title}`
      : `${events.length} new Contact Improvisation events in ${country}`,
    text: [
      'Hi,',
      '',
      one
        ? `A new Contact Improvisation event is listed in ${country}:`
        : `New Contact Improvisation events are listed in ${country}:`,
      '',
      ...shown.flatMap((e) => [
        e.title,
        [formatDates(e.startDate, e.endDate), e.city].filter(Boolean).join(', '),
        `${SITE}/events/${e.shortId}-${slugify(e.title)}`,
        '',
      ]),
      more > 0 ? `And ${more} more. Everything listed in ${country}:` : `Everything listed in ${country}:`,
      `${SITE}/${countrySlug}`,
      '',
      'Jan, CI Treasure Hunt',
      '',
      `You get this email because you asked to hear about Contact Improvisation in ${country}, at most once a week.`,
      'Stop these emails:',
      `${SITE}/country-alerts/${token}`,
    ].join('\n'),
  }
}
