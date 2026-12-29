// I-207: light/dark mode. The choice lives in this browser only (localStorage), because pages are
// cached and shared between visitors, so the server can never know it. THEME_INIT_SCRIPT runs
// before the first paint and puts `dark` on <html>; all colors follow from the .dark block in
// app/globals.css.
export type Theme = "light" | "dark";

const STORAGE_KEY = "theme";
const CHANGE_EVENT = "themechange";
const DARK_META_ID = "theme-color-dark";
const DARK_THEME_COLOR = "#130c1d"; // = --background in .dark

// Light for everyone who has not chosen. Step 2 of I-207 is to follow the device setting instead.
// The extra theme-color meta goes first in <head> (browsers use the first match) rather than
// changing the one Next renders, which React may put back.
export const THEME_INIT_SCRIPT = `try{if(localStorage.getItem("${STORAGE_KEY}")==="dark"){document.documentElement.classList.add("dark");var m=document.createElement("meta");m.id="${DARK_META_ID}";m.name="theme-color";m.content="${DARK_THEME_COLOR}";document.head.prepend(m)}}catch(e){}`;

export function getTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.getElementById(DARK_META_ID)?.remove();
  if (theme === "dark") {
    const meta = document.createElement("meta");
    meta.id = DARK_META_ID;
    meta.name = "theme-color";
    meta.content = DARK_THEME_COLOR;
    document.head.prepend(meta);
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage blocked: the switch still works for this page view.
  }
  applyTheme(theme);
}

export function subscribeTheme(onChange: () => void) {
  // "storage" fires in the other open tabs, so they switch along.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) applyTheme(event.newValue === "dark" ? "dark" : "light");
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
