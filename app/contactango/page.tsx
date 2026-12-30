import { PracticePage, practicePageMetadata } from "@/components/practice-page";
import { CONTACTANGO_PAGE } from "@/lib/practice-pages";

export const metadata = practicePageMetadata(CONTACTANGO_PAGE);

// Same backstop as the type pages; the revalidate webhook refreshes it on event and profile writes.
export const revalidate = 86400;

export default function ContactangoPage() {
  return <PracticePage config={CONTACTANGO_PAGE} />;
}
