import { renderEventsEmbed, renderUnavailableEmbed } from "@/lib/embed";
import { getTeacherBySlug, getTeacherEvents, resolveTeacherSlugRedirect } from "@/lib/teachers";

// I-183: a teacher's or organizer's upcoming events, for an iframe on their own website. This URL is
// pasted into other people's sites and must keep working forever. The framing, CSP and noindex
// headers for /embed are in next.config.ts.
//
// Cached like the teacher page (I-175): per URL on first request, refreshed by the revalidate webhook,
// which mirrors every /teachers path to /embed. The fetchers throw on errors, so a failed rebuild
// keeps the old copy.
export const dynamic = "force-static";
export const revalidate = 604800;

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const teacher = await getTeacherBySlug(slug);

  if (!teacher) {
    const currentSlug = await resolveTeacherSlugRedirect(slug);
    if (currentSlug) {
      return new Response(null, { status: 308, headers: { Location: `/embed/teachers/${currentSlug}` } });
    }
    return new Response(renderUnavailableEmbed(slug), {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  const { upcoming } = await getTeacherEvents(teacher.id);
  const html = renderEventsEmbed({
    name: teacher.name,
    slug: teacher.slug,
    profilePath: `/teachers/${teacher.slug}`,
    events: upcoming,
  });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
