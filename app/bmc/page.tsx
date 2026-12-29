import { PracticePage, practicePageMetadata } from "@/components/practice-page";
import { BMC_PAGE } from "@/lib/practice-pages";

export const metadata = practicePageMetadata(BMC_PAGE);

// Same backstop as the type pages; the revalidate webhook refreshes it on event and profile writes.
export const revalidate = 86400;

export default function BmcPage() {
  return <PracticePage config={BMC_PAGE} />;
}
