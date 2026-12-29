"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

import { getTheme, setTheme, subscribeTheme, type Theme } from "@/lib/theme";

export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, getTheme, () => "light");
}

// Icon only (desktop header), or a text row for the mobile menu.
export function ThemeToggle({ variant }: { variant: "icon" | "row" }) {
  const next: Theme = useTheme() === "dark" ? "light" : "dark";
  const label = next === "dark" ? "Dark mode" : "Light mode";
  const Icon = next === "dark" ? Moon : Sun;

  if (variant === "row") {
    return (
      <button
        type="button"
        onClick={() => setTheme(next)}
        className="flex items-center gap-1.5 transition hover:text-(--color-pine)"
      >
        <Icon className="size-4" aria-hidden="true" />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${label.toLowerCase()}`}
      title={label}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-slate-700 transition hover:bg-(--color-pine)/10 hover:text-(--color-pine)"
    >
      <Icon className="size-4.5" aria-hidden="true" />
    </button>
  );
}
