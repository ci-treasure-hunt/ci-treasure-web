import { PracticePage, practicePageMetadata } from "@/components/practice-page";
import { BUTOH_PAGE } from "@/lib/practice-pages";

export const metadata = practicePageMetadata(BUTOH_PAGE);

// Same backstop as the type pages; the revalidate webhook refreshes it on event and profile writes.
export const revalidate = 86400;

export default function ButohPage() {
  return <PracticePage config={BUTOH_PAGE} />;
}
