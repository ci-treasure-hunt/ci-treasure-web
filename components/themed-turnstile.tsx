"use client";

import type { ComponentProps } from "react";
import { Turnstile as BaseTurnstile } from "@marsidev/react-turnstile";

import { useTheme } from "@/components/theme-toggle";

// Turnstile in the site's own light/dark mode (its "auto" follows the device, not our switch).
export function Turnstile({ options, ...props }: ComponentProps<typeof BaseTurnstile>) {
  const theme = useTheme();
  return <BaseTurnstile {...props} options={{ ...options, theme }} />;
}
