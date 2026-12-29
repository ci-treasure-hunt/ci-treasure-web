// I-195 C2: email signup per country ("tell me when something is listed in Nepal").
// Server-only, deliberately no "use server" (same reasoning as lib/newsletter.ts): requestCountryAlert
// takes any address, so only app/country-alerts/actions.ts may call it, after its own checks.
//
// Double opt-in is ours here, not EmailOctopus's: a row without confirmed_at never gets an alert and
// is deleted after seven days. Sending: supabase/functions/country-alerts, daily.

import { COUNTRIES } from "@/lib/countries";
import { sendEmail } from "@/lib/email";
import { getCountryLabel } from "@/lib/event-display";
import { notifyAdminCountryAlertConfirmed } from "@/lib/notify";
import { SITE_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

// Where the box is offered (Jan, 2026-12-28): places people travel to and ask about, and small
// scenes. Hand-picked, not by listing count: few listings here does not mean little CI there
// (Argentina, Japan). It stays when a country gets busy. Planned next: every country page.
const COUNTRY_ALERT_ISOS = new Set(["NP", "LK", "PH", "MA", "CY", "ZA", "NZ", "IE", "IS", "EG", "LV", "PE", "EC", "MD", "AL", "BO", "LA", "GT", "AE", "CU", "DO", "KH"]);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A second submit within this time is a double click, not a lost email.
const RESEND_AFTER_MS = 10 * 60_000;
// Unconfirmed countries one address may have waiting, so nobody can flood someone else's inbox.
const MAX_UNCONFIRMED = 3;

// Off until COUNTRY_ALERTS=on is set in the environment. Country pages are static, so switching
// takes a redeploy.
export function countryAlertsEnabled() {
  return process.env.COUNTRY_ALERTS === "on";
}

export function hasCountryAlerts(iso: string) {
  return countryAlertsEnabled() && COUNTRY_ALERT_ISOS.has(iso);
}

// The "Your country is missing?" box on /countries: any country without a page. Russia is left out
// because we do not list events there, so the email would never come.
const NOT_REQUESTABLE = new Set(["RU"]);

export function isRequestableCountry(iso: string) {
  return countryAlertsEnabled() && !NOT_REQUESTABLE.has(iso) && COUNTRIES.some((c) => c.code === iso);
}

export type CountryAlertResult = "pending" | "invalid" | "error";

export type CountryAlert = {
  email: string;
  countryLabel: string;
  countrySlug: string;
  confirmed: boolean;
};

export function confirmationEmail(countryLabel: string, token: string) {
  return {
    subject: `Please confirm: Contact Improvisation in ${countryLabel}`,
    text: [
      "Hi,",
      "",
      `You asked us to email you when a new Contact Improvisation event is listed in ${countryLabel}.`,
      "To confirm, open this page and press the button:",
      `${SITE_URL}/country-alerts/${token}`,
      "",
      "After that, you will hear from us when something new is listed, at most once a week.",
      "",
      "If this was not you, you can ignore this email. Without your confirmation we delete the address after about seven days.",
      "",
      "Jan, CI Treasure Hunt",
      SITE_URL,
    ].join("\n"),
  };
}

// The answer is the same whether or not the address is already on the list, so the form does not
// tell strangers who signed up.
export async function requestCountryAlert(
  email: string,
  country: { iso: string; label: string; slug: string },
): Promise<CountryAlertResult> {
  const address = email.trim().toLowerCase();
  if (!EMAIL.test(address) || address.length > 254) return "invalid";

  const supabase = createAdminClient();
  const { data: rows, error } = await supabase
    .from("country_alert_subscribers")
    .select("id, iso, token, confirmed_at, confirmation_sent_at")
    .eq("email", address);
  if (error) {
    console.error("country alerts: lookup failed", error.message);
    return "error";
  }

  const existing = (rows ?? []).find((r) => r.iso === country.iso);
  if (existing?.confirmed_at) return "pending";
  if (existing?.confirmation_sent_at && Date.now() - Date.parse(existing.confirmation_sent_at) < RESEND_AFTER_MS) {
    return "pending";
  }
  if (!existing && (rows ?? []).filter((r) => !r.confirmed_at).length >= MAX_UNCONFIRMED) return "pending";

  let row: { id: string; token: string } | undefined = existing;
  if (!row) {
    const { data: created, error: insertError } = await supabase
      .from("country_alert_subscribers")
      .insert({ email: address, iso: country.iso, country_label: country.label, country_slug: country.slug })
      .select("id, token")
      .single();
    // 23505: the same signup arrived twice at once; the other request sends the email.
    if (insertError?.code === "23505") return "pending";
    if (insertError || !created) {
      console.error("country alerts: insert failed", insertError?.message);
      return "error";
    }
    row = created;
  }

  const sent = await sendEmail({ to: address, ...confirmationEmail(country.label, row.token) });
  if (!sent.ok) {
    console.error("country alerts: confirmation email failed", sent.error);
    return "error";
  }
  // Asking again restarts the seven days, so the link in the new email works for as long as it says.
  const now = new Date().toISOString();
  await supabase
    .from("country_alert_subscribers")
    .update({ confirmation_sent_at: now, created_at: now })
    .eq("id", row.id);
  return "pending";
}

export async function findCountryAlert(token: string): Promise<CountryAlert | null> {
  if (!UUID.test(token)) return null;
  const { data, error } = await createAdminClient()
    .from("country_alert_subscribers")
    .select("email, country_label, country_slug, confirmed_at")
    .eq("token", token)
    .maybeSingle();
  // Thrown, not null: "this link no longer works" would be wrong when only the lookup failed.
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    email: data.email,
    countryLabel: data.country_label,
    countrySlug: data.country_slug,
    confirmed: Boolean(data.confirmed_at),
  };
}

export async function confirmCountryAlert(token: string): Promise<void> {
  if (!UUID.test(token)) return;
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("country_alert_subscribers")
    .update({ confirmed_at: new Date().toISOString() })
    .eq("token", token)
    .is("confirmed_at", null)
    .select("iso, country_label")
    .maybeSingle();
  if (error) throw new Error(error.message);
  // No row: already confirmed (a second click), so there is nothing new to report.
  if (!data) return;

  const { count } = await supabase
    .from("country_alert_subscribers")
    .select("id", { count: "exact", head: true })
    .eq("iso", data.iso)
    .not("confirmed_at", "is", null);
  await notifyAdminCountryAlertConfirmed(data.country_label, count);
}

export async function removeCountryAlert(token: string): Promise<void> {
  if (!UUID.test(token)) return;
  const { error } = await createAdminClient().from("country_alert_subscribers").delete().eq("token", token);
  if (error) throw new Error(error.message);
}

/** open: the box is on this country's own page. Otherwise it was asked for on /countries. */
export type CountryAlertCount = { iso: string; label: string; open: boolean; confirmed: number; unconfirmed: number; lastSentAt: string | null };

export async function countCountryAlerts(): Promise<CountryAlertCount[]> {
  const { data, error } = await fetchAllRows((from, to) =>
    createAdminClient()
      .from("country_alert_subscribers")
      .select("id, iso, confirmed_at, last_sent_at")
      .order("id")
      .range(from, to),
  );
  if (error) throw new Error(error.message);
  const empty = (iso: string, label: string): CountryAlertCount => ({
    iso,
    label,
    open: COUNTRY_ALERT_ISOS.has(iso),
    confirmed: 0,
    unconfirmed: 0,
    lastSentAt: null,
  });
  // Every open country is listed, also with nobody signed up yet.
  const byIso = new Map([...COUNTRY_ALERT_ISOS].map((iso) => [iso, empty(iso, getCountryLabel(iso))]));
  for (const row of data) {
    const c = byIso.get(row.iso) ?? empty(row.iso, getCountryLabel(row.iso));
    if (row.confirmed_at) c.confirmed += 1;
    else c.unconfirmed += 1;
    if (row.last_sent_at && (!c.lastSentAt || row.last_sent_at > c.lastSentAt)) c.lastSentAt = row.last_sent_at;
    byIso.set(row.iso, c);
  }
  return [...byIso.values()].sort((a, b) => b.confirmed - a.confirmed || a.label.localeCompare(b.label));
}
