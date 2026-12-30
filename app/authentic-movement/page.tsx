import { PracticePage, practicePageMetadata } from "@/components/practice-page";
import { AUTHENTIC_MOVEMENT_PAGE } from "@/lib/practice-pages";

export const metadata = practicePageMetadata(AUTHENTIC_MOVEMENT_PAGE);

// Same backstop as the type pages; the revalidate webhook refreshes it on event and profile writes.
export const revalidate = 86400;

export default function AuthenticMovementPage() {
  return <PracticePage config={AUTHENTIC_MOVEMENT_PAGE} />;
}
