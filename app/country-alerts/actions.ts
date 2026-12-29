"use server";

import { createHash } from "crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  confirmCountryAlert,
  hasCountryAlerts,
  isRequestableCountry,
  removeCountryAlert,
  requestCountryAlert,
  type CountryAlertResult,
} from "@/lib/country-alerts";
import { getCountryPageLink } from "@/lib/country-pages";
import { getCountryLabelWithArticle } from "@/lib/event-display";
import { subscribeToNewsletter } from "@/lib/newsletter";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyTurnstile } from "@/lib/turnstile";

// I-195 C2. Same checks as the newsletter form (app/newsletter/actions.ts), and the same daily
// limit per connection, counted together with it in newsletter_signup_log.
const RATE_LIMIT_PER_DAY = 5;

export type CountryAlertFormResult = CountryAlertResult | "challenge_failed" | "rate_limited";

export async function signUpForCountryAlert(input: {
  email: string;
  iso: string;
  newsletter: boolean;
  token: string;
}): Promise<CountryAlertFormResult> {
  if (typeof input?.email !== "string" || typeof input.iso !== "string") return "invalid";
  if (!hasCountryAlerts(input.iso) && !isRequestableCountry(input.iso)) return "error";
  if (!(await verifyTurnstile(input.token))) return "challenge_failed";

  // The label and slug come from us, not from the browser. A country without a page (the box on
  // /countries) links to the event list filtered to it, which keeps working once it has a page.
  const page = await getCountryPageLink(input.iso);
  if (page ? !hasCountryAlerts(input.iso) : !isRequestableCountry(input.iso)) return "error";

  const headersList = await headers();
  const rawIp = headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const today = new Date().toISOString().slice(0, 10);
  const ipHash = createHash("sha256").update(`${rawIp}:${today}`).digest("hex");
  const supabase = createAdminClient();
  const { count } = await supabase
    .from("newsletter_signup_log")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .gte("created_at", new Date(Date.now() - 86400_000).toISOString());
  if ((count ?? 0) >= RATE_LIMIT_PER_DAY) return "rate_limited";
  await supabase.from("newsletter_signup_log").insert({ ip_hash: ipHash });

  const result = await requestCountryAlert(input.email, {
    iso: input.iso,
    label: getCountryLabelWithArticle(input.iso),
    slug: page?.slug ?? `?country=${input.iso}`,
  });
  // Separate consent, separate list: EmailOctopus sends its own confirmation email. A failure there
  // is logged in lib/newsletter.ts and does not undo the country signup.
  if (result === "pending" && input.newsletter === true) await subscribeToNewsletter(input.email, "country");
  return result;
}

// The two buttons on /country-alerts/<token>. The token from the email is the authorization.
export async function confirmAlert(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  await confirmCountryAlert(token);
  redirect(`/country-alerts/${encodeURIComponent(token)}`);
}

export async function stopAlert(formData: FormData) {
  await removeCountryAlert(String(formData.get("token") ?? ""));
  redirect("/country-alerts/done");
}
