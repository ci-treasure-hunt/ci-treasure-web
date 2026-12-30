import { drawGuideCard, GUIDE_CARD_SIZE } from "@/lib/guide-card";
import { getGuide, getGuideSlugs, GUIDES_LABEL, guideSectionTitle } from "@/lib/guides";

export const size = GUIDE_CARD_SIZE;
export const contentType = "image/png";
export const alt = "Title card of a text about Contact Improvisation on CI Treasure Hunt";

// Made at build time together with the pages.
export async function generateStaticParams() {
  return (await getGuideSlugs()).map((slug) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = await getGuide(slug);
  if (!guide) return new Response("Not found", { status: 404 });
  const png = await drawGuideCard({
    slug,
    heading: guide.heading,
    kicker: `${GUIDES_LABEL}  ·  ${guideSectionTitle(slug)}`,
  });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": contentType } });
}
