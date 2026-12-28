import { PracticePage, practicePageMetadata } from "@/components/practice-page";
import { AXIS_SYLLABUS_PAGE } from "@/lib/practice-pages";

export const metadata = practicePageMetadata(AXIS_SYLLABUS_PAGE);

// Same backstop as the type pages; the revalidate webhook refreshes it on event and profile writes.
export const revalidate = 86400;

export default function AxisSyllabusPage() {
  return <PracticePage config={AXIS_SYLLABUS_PAGE} />;
}
