import Link from "next/link";

// I-148: the practice pages point to the guide that compares CI with its neighbors.
export function PracticeGuideLink({ className = "" }: { className?: string }) {
  return (
    <p className={`text-sm leading-6 text-slate-600 ${className}`}>
      How does this relate to Contact Improvisation? Our guide{" "}
      <Link
        href="/guides/contact-improvisation-vs-other-practices"
        className="font-medium text-(--color-pine) hover:underline"
      >
        Contact Improvisation vs. other movement practices
      </Link>{" "}
      puts them side by side.
    </p>
  );
}
