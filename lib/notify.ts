// Admin Telegram notifications that are called from server code only.
//
// I-166 F3: this deliberately has NO "use server" directive. Every exported async function in a
// "use server" module becomes a callable HTTP endpoint that anyone who learns its action id can
// POST to, and the authorization of whatever calls it internally does not protect it.
// notifyAdminTeacherAdded lived in app/events/actions.ts, which is such a module. It takes five
// caller-supplied strings and posts them into the admin group, interpolating one into a URL that
// Telegram auto-links, so as a reachable endpoint it would have been an unauthenticated way to put
// arbitrary text and arbitrary links into a channel we trust.
//
// It was not actually reachable, because Next.js only registers an action as an endpoint when it
// is referenced from a client boundary and this one is only ever called server-side (checked
// against the build's server-reference-manifest.json: 44 registered actions, this not among them).
// The problem was that it would have armed itself silently the first time anyone imported it into
// a client component. Living here, it cannot.
//
// Anything added to this file must stay server-only. If a notification ever genuinely needs to be
// triggered from the browser, it needs its own authorization check, not a move back into an
// actions module.

import { availabilityOptionLabel, type EventAvailability } from "@/lib/event-availability";

const EVENT_THREAD_ID = Number(process.env.TELEGRAM_EVENT_THREAD_ID ?? 685);

export async function notifyAdminTeacherAdded(
  organizerName: string,
  teacherName: string,
  role: string,
  eventTitle: string,
  shortId: string,
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const text = `👥 ${organizerName} added ${teacherName} as ${role} to ${eventTitle} — https://citreasurehunt.com/events/${shortId}`;

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      message_thread_id: EVENT_THREAD_ID,
      text,
      link_preview_options: { is_disabled: true },
    }),
  });
}

// Organizer credit is at least as sensitive as a teacher credit: "co-organized by <well-known
// name>" lends an event borrowed credibility, and nothing about adding it is visible to that
// person otherwise. addOrganizer shipped without this (2026-09-19) while addTeacher had it from
// the start, so the quieter of the two was the one worth watching.
export async function notifyAdminOrganizerAdded(
  actorName: string,
  organizerName: string,
  eventTitle: string,
  shortId: string,
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const text = `👥 ${actorName} added ${organizerName} as organizer of ${eventTitle} — https://citreasurehunt.com/events/${shortId}`;

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      message_thread_id: EVENT_THREAD_ID,
      text,
      link_preview_options: { is_disabled: true },
    }),
  });
}

// I-171: an organizer added dates to their series from /dashboard/series. Same topic and same
// no-personal-data rule as the new-event notifier in app/events/actions.ts. Only called for
// organizers who are not trusted; a trusted organizer's dates publish straight away.
export async function notifyAdminSeriesDatesAdded(seriesTitle: string, count: number) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const text = [
    `🆕 ${count} new ${count === 1 ? "date" : "dates"} submitted for the series: ${seriesTitle}`,
    `Review: https://citreasurehunt.com/admin/events/pending`,
  ].join("\n");

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      message_thread_id: EVENT_THREAD_ID,
      text,
      link_preview_options: { is_disabled: true },
    }),
  });
}

// I-199: an organizer changed the sold-out status of a published event. Live Telegram posts don't
// follow on their own, so this names the short_id for /editannouncement. The save already went
// through, so a failed message must not turn it into an error.
export async function notifyAdminAvailabilityChanged(
  eventTitle: string,
  shortId: string,
  availability: EventAvailability | null,
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const text = [
    `🎟️ Places changed to "${availabilityOptionLabel(availability)}": ${eventTitle}`,
    `https://citreasurehunt.com/events/${shortId}`,
    `Update the Telegram posts: /editannouncement ${shortId}`,
  ].join("\n");

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        message_thread_id: EVENT_THREAD_ID,
        text,
        link_preview_options: { is_disabled: true },
      }),
    });
  } catch (e) {
    console.error(`[notify] availability change: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// I-200: an organizer moved published dates of their series. One message per save; live Telegram
// posts keep the old date until edited, so those are named. Never fails the save.
export async function notifyAdminSeriesDatesMoved(
  seriesTitle: string,
  moved: number,
  removed: number,
  postedShortIds: string[],
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const text = [
    `📅 Dates changed in the series: ${seriesTitle} (${moved} moved, ${removed} removed)`,
    ...(postedShortIds.length
      ? ["Telegram posts still showing an old date:", ...postedShortIds.map((id) => `/editannouncement ${id}`)]
      : []),
  ].join("\n");

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        message_thread_id: EVENT_THREAD_ID,
        text,
        link_preview_options: { is_disabled: true },
      }),
    });
  } catch (error) {
    console.error("series dates moved notification failed:", error instanceof Error ? error.message : error);
  }
}

// I-195 C2: someone confirmed email alerts for a country. Country and count only, never the address.
// The signup is already saved, so a failed message must not turn it into an error.
export async function notifyAdminCountryAlertConfirmed(countryLabel: string, confirmedTotal: number | null) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const text = [
    `📬 New email signup for events in ${countryLabel}${confirmedTotal ? ` (${confirmedTotal} so far)` : ""}`,
    "All countries: https://citreasurehunt.com/admin/country-alerts",
  ].join("\n");

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        message_thread_id: EVENT_THREAD_ID,
        text,
        link_preview_options: { is_disabled: true },
      }),
    });
  } catch (e) {
    console.error(`[notify] country alert signup: ${e instanceof Error ? e.message : String(e)}`);
  }
}
