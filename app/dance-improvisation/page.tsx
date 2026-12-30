import { PracticePage, practicePageMetadata } from "@/components/practice-page";
import { DANCE_IMPROVISATION_PAGE } from "@/lib/practice-pages";

export const metadata = practicePageMetadata(DANCE_IMPROVISATION_PAGE);

// Same backstop as the type pages; the revalidate webhook refreshes it on event and profile writes.
export const revalidate = 86400;

export default function DanceImprovisationPage() {
  return <PracticePage config={DANCE_IMPROVISATION_PAGE} />;
}
