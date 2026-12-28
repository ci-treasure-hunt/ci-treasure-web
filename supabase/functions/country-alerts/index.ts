import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { countryAlertEmail, type AlertEvent } from '../_shared/country-alert-email.ts'

// I-195 C2 (2026-12-28): emails people who asked to hear about new events in a country.
//
// Who gets what is decided in SQL (country_alerts_due(), migration 20261230090000): confirmed
// signups, events first online after they confirmed or were last emailed, at most weekly. This
// function sends the emails and stores the time that came with the list (as_of).
//
// Body {"dryRun": true} reports counts without sending or writing. Scheduled daily at 08:00 UTC by
// pg_cron, same bearer secret as series-renewal-reminders. Reports carry counts, never addresses.

const WEBHOOK_SECRET = Deno.env.get('ANNOUNCE_WEBHOOK_SECRET')!
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN')
const ADMIN_CHAT_ID = Deno.env.get('TELEGRAM_ADMIN_CHAT_ID')
const ADMIN_PASTE_THREAD_ID = Number(Deno.env.get('TELEGRAM_ADMIN_PASTE_THREAD_ID') ?? '')
const SITE = 'https://citreasurehunt.com'
const FROM = 'CI Treasure Hunt <hello@citreasurehunt.com>'
// Stays below Resend's limit on requests per second.
const PAUSE_MS = 600
// The Resend plan allows 100 emails a day, and sign-in codes go through the same account: using them
// up here would lock people out. Whoever is left gets their email the next day (oldest first).
const MAX_PER_RUN = 60

type Due = {
  subscriber_id: string
  email: string
  token: string
  country_label: string
  country_slug: string
  as_of: string
  events: AlertEvent[]
}

async function sendEmail(to: string, subject: string, text: string, token: string): Promise<string | null> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM, to, subject, text,
        headers: { 'List-Unsubscribe': `<${SITE}/country-alerts/${token}>` },
      }),
    })
    return res.ok ? null : `Resend ${res.status}`
  } catch {
    return 'Resend not reachable'
  }
}

async function tgReport(text: string) {
  if (!BOT_TOKEN || !ADMIN_CHAT_ID) return
  const body: Record<string, unknown> = { chat_id: ADMIN_CHAT_ID, text, disable_web_page_preview: true }
  if (Number.isFinite(ADMIN_PASTE_THREAD_ID) && ADMIN_PASTE_THREAD_ID > 0) body.message_thread_id = ADMIN_PASTE_THREAD_ID
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => {})
}

Deno.serve(async (req) => {
  if (!WEBHOOK_SECRET || req.headers.get('Authorization') !== `Bearer ${WEBHOOK_SECRET}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const body = await req.json().catch(() => ({}))
  const dryRun = Boolean(body?.dryRun)
  if (!RESEND_API_KEY && !dryRun) return new Response('RESEND_API_KEY is not set', { status: 500 })

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  if (!dryRun) {
    const { error } = await supabase.rpc('country_alerts_prepare')
    if (error) return new Response(error.message, { status: 500 })
  }
  const { data, error } = await supabase.rpc('country_alerts_due')
  if (error) return new Response(error.message, { status: 500 })

  const results = new Map<string, { events: number; sent: number; failed: string[] }>()
  const all = (data ?? []) as Due[]
  const waiting = Math.max(0, all.length - MAX_PER_RUN)
  for (const due of all.slice(0, MAX_PER_RUN)) {
    const r = results.get(due.country_label) ?? { events: 0, sent: 0, failed: [] }
    results.set(due.country_label, r)
    r.events = Math.max(r.events, due.events.length)
    if (dryRun) { r.sent += 1; continue }

    const mail = countryAlertEmail(due.country_label, due.country_slug, due.token, due.events)
    const failure = await sendEmail(due.email, mail.subject, mail.text, due.token)
    if (failure) r.failed.push(failure)
    else {
      r.sent += 1
      const { error: saveError } = await supabase
        .from('country_alert_subscribers')
        .update({ last_sent_at: due.as_of })
        .eq('id', due.subscriber_id)
      if (saveError) r.failed.push(`sent, but time not saved: ${saveError.message}`)
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
  }

  const summary = [...results].map(([country, r]) => ({ country, ...r }))
  if (!dryRun && summary.length) {
    await tgReport(
      ['📬 Country alerts', ...summary.map((s) =>
        `• ${s.country}: ${s.sent} sent${s.failed.length ? `, ${s.failed.length} problem(s): ${[...new Set(s.failed)].join('; ')}` : ''}`,
      ), ...(waiting ? [`${waiting} more tomorrow (limit ${MAX_PER_RUN} a day)`] : [])].join('\n'),
    )
  }
  return new Response(JSON.stringify({ dryRun, summary, waiting }, null, 2), { headers: { 'Content-Type': 'application/json' } })
})
