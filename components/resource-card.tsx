import Link from "next/link";
import { ExternalLink } from "lucide-react";

// Card at the bottom of the practice pages: a method, style or school, its own site, and
// optionally a link to something of ours about it.
export function ResourceCard({
  href,
  name,
  description,
  link,
}: {
  href: string;
  name: string;
  description: string;
  link?: { href: string; label: string; ariaLabel?: string };
}) {
  const linkClass = "mt-auto self-start pt-3 text-sm font-medium text-(--color-pine) hover:underline";
  return (
    <li className="flex flex-col rounded-xl border border-(--color-sand-strong) bg-card p-5">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 self-start font-serif text-lg text-slate-900 hover:underline"
      >
        {name}
        <ExternalLink className="size-4 text-slate-400" aria-hidden="true" />
      </a>
      <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
      {link &&
        (link.href.startsWith("#") ? (
          // A plain anchor: WaterEvents listens for the hashchange event.
          <a href={link.href} aria-label={link.ariaLabel} className={linkClass}>
            {link.label} →
          </a>
        ) : (
          <Link href={link.href} aria-label={link.ariaLabel} className={linkClass}>
            {link.label} →
          </Link>
        ))}
    </li>
  );
}
