"use client";

import type { ComponentProps } from "react";

/**
 * An outgoing link on an event page that counts its clicks (I-173, lib/link-clicks.ts). The address
 * stays the organizer's own; the count goes out next to it and can fail without anyone noticing.
 */
export function TrackedLink({
  shortId,
  linkType,
  onClick,
  onAuxClick,
  ...props
}: ComponentProps<"a"> & { shortId: string; linkType: string }) {
  function report() {
    try {
      navigator.sendBeacon?.(`/go/${encodeURIComponent(shortId)}?src=web&to=${encodeURIComponent(linkType)}`);
    } catch {
      // Counting is optional, the link is not.
    }
  }

  return (
    <a
      {...props}
      onClick={(e) => {
        report();
        onClick?.(e);
      }}
      // Middle click opens a new tab without a click event.
      onAuxClick={(e) => {
        if (e.button === 1) report();
        onAuxClick?.(e);
      }}
    />
  );
}
