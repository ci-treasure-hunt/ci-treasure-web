import { NextResponse, type NextRequest } from "next/server";

import { normalizeLinkItems } from "@/lib/events";
import { clickSource, isLikelyBot, pickLink, withUtm } from "@/lib/link-clicks";
import { createAdminClient } from "@/lib/supabase/admin";
import { SITE_URL } from "@/lib/site";

// I-173: count a click on an event's link. See lib/link-clicks.ts for the whole picture.
//   GET  /go/<short_id>?src=telegram[&to=website]   for posts and emails: count, then forward
//   POST /go/<short_id>?src=web&to=registration     from our own pages: count only
// Counting is best effort: a failed insert never stands between someone and the page they wanted.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ shortId: string }> };

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

async function findEvent(shortId: string) {
  if (!/^[A-Za-z0-9]{1,16}$/.test(shortId)) return null;
  // Exact match: two short_ids can differ in case only (I-176).
  const { data, error } = await createAdminClient()
    .from("events")
    .select("id, short_id, status, links, end_date")
    .eq("short_id", shortId)
    .eq("hide", false)
    .in("status", ["published", "archived"])
    .maybeSingle();
  if (error) console.error("go: event lookup failed:", error.message);
  return data;
}

async function logClick(eventId: string, linkType: string, source: string) {
  try {
    const { error } = await createAdminClient()
      .from("event_link_clicks")
      .insert({ event_id: eventId, link_type: linkType, source });
    if (error) console.error("go: click log failed:", error.message);
  } catch (error) {
    console.error("go: click log failed:", error instanceof Error ? error.message : error);
  }
}

export async function GET(request: NextRequest, { params }: Params) {
  const { shortId } = await params;
  const event = await findEvent(shortId);
  if (!event) return NextResponse.redirect(SITE_URL, { status: 302, headers: NO_STORE });

  const eventPage = `${SITE_URL}/events/${event.short_id}`;
  // A finished event's registration page is often gone; its page here says it has ended.
  const link = event.status === "published" ? pickLink(normalizeLinkItems(event.links), request.nextUrl.searchParams.get("to")) : null;
  if (!link) return NextResponse.redirect(eventPage, { status: 302, headers: NO_STORE });

  if (!isLikelyBot(request.headers.get("user-agent"))) {
    await logClick(event.id, link.type, clickSource(request.nextUrl.searchParams.get("src")));
  }
  return NextResponse.redirect(withUtm(link.url, event.short_id), { status: 302, headers: NO_STORE });
}

export async function POST(request: NextRequest, { params }: Params) {
  const { shortId } = await params;
  const done = new NextResponse(null, { status: 204, headers: NO_STORE });
  // Only our own pages report clicks this way. Not a wall against a determined script, but it keeps
  // other sites and stray crawlers out of the numbers.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return done;
  if (isLikelyBot(request.headers.get("user-agent"))) return done;

  const type = request.nextUrl.searchParams.get("to");
  const event = await findEvent(shortId);
  const link = event && type ? pickLink(normalizeLinkItems(event.links), type) : null;
  if (event && link) await logClick(event.id, link.type, "web");
  return done;
}
