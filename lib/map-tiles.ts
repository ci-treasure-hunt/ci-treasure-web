import type * as Leaflet from "leaflet";

import { getTheme, subscribeTheme } from "@/lib/theme";

// CARTO requires a free API key as of 2026-08 (carto.com/basemaps/apikey): without it tiles still
// load but get an "API key required" watermark.
const LIGHT_STYLES = {
  voyager: "rastertiles/voyager",
  voyager_nolabels: "rastertiles/voyager_nolabels",
  light_all: "light_all",
} as const;

const DARK_STYLES = {
  voyager: "dark_all",
  voyager_nolabels: "dark_nolabels",
  light_all: "dark_all",
} as const;

type TileStyle = keyof typeof LIGHT_STYLES;

function tileUrl(style: TileStyle) {
  const path = (getTheme() === "dark" ? DARK_STYLES : LIGHT_STYLES)[style];
  return `https://{s}.basemaps.cartocdn.com/${path}/{z}/{x}/{y}{r}.png?key=${process.env.NEXT_PUBLIC_CARTO_API_KEY}`;
}

/** Adds the CARTO base map and keeps it in the site's light/dark mode until the map is removed. */
export function addBaseTiles(L: typeof Leaflet, map: Leaflet.Map, style: TileStyle, maxZoom = 19) {
  const layer = L.tileLayer(tileUrl(style), {
    maxZoom,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  }).addTo(map);
  const unsubscribe = subscribeTheme(() => layer.setUrl(tileUrl(style)));
  map.on("unload", unsubscribe);
}
