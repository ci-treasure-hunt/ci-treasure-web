import { STATUS_BADGE_CLASS, eventStatusBadge } from "@/lib/event-availability";

// "Cancelled" (rose) or "Sold out" (amber), or nothing. See eventStatusBadge() for the rules.
export function EventStatusBadge({
  event,
  size = "md",
}: {
  event: Parameters<typeof eventStatusBadge>[0];
  size?: "sm" | "md";
}) {
  const badge = eventStatusBadge(event);
  if (!badge) return null;
  return (
    <span
      className={`shrink-0 rounded-full py-0.5 font-semibold uppercase tracking-wide ${
        size === "sm" ? "px-2 text-[10px]" : "px-2.5 text-xs"
      } ${STATUS_BADGE_CLASS[badge.tone]}`}
    >
      {badge.label}
    </span>
  );
}
