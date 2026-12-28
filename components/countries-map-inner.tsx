"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { CountryIndexEntry } from "@/lib/country-index";
import { countryCounts, listingTotal } from "@/lib/country-counts";
import { escapeHtml } from "@/lib/utils";

// One dot per country, sized by how much is listed there. Purple: has a country page; gray: listings
// only. Rendered client-side only (see countries-map.tsx), so no mounted guard is needed.
export default function CountriesMapInner({ countries }: { countries: CountryIndexEntry[] }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const small = window.innerWidth < 640;
    const map = L.map(containerRef.current, {
      // The page scrolls past the map; zooming is by buttons, pinch or double click.
      scrollWheelZoom: false,
      worldCopyJump: true,
      minZoom: small ? 0 : 1,
      zoomSnap: 0.5,
    }).setView([22, 12], small ? 0.5 : 2);

    L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png?key=${process.env.NEXT_PUBLIC_CARTO_API_KEY}`, {
      maxZoom: 7,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(map);

    // Big dots first, so a small neighbor stays on top and clickable.
    for (const c of [...countries].sort((a, b) => listingTotal(b) - listingTotal(a))) {
      if (!c.point) continue;
      const size = Math.round((small ? 0.7 : 1) * Math.min(34, 10 + 1.7 * Math.sqrt(listingTotal(c))));
      const color = c.hasPage ? "#6834b2" : "#8a8199";
      const marker = L.marker(c.point, {
        alt: c.label,
        icon: L.divIcon({
          className: "",
          html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};opacity:.88;border:2px solid white;box-shadow:0 1px 5px rgba(0,0,0,.3)"></div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          popupAnchor: [0, -size / 2],
        }),
      });
      marker.bindPopup(
        `<div class="p-2 space-y-1 font-sans text-slate-900 min-w-44">
          <h3 class="font-serif text-base font-bold leading-tight text-slate-950">${c.flag} ${escapeHtml(c.label)}</h3>
          <p class="text-xs text-slate-600" style="margin:0">${escapeHtml(countryCounts(c))}</p>
          <a href="${escapeHtml(c.href)}" class="text-xs font-semibold text-violet-600 hover:text-violet-800 inline-block pt-1">${c.hasPage ? "Country page" : "See listings"} &rarr;</a>
        </div>`,
        { closeButton: false, className: "custom-map-popup" },
      );
      marker.bindTooltip(escapeHtml(c.label), { direction: "top", offset: [0, -size / 2] });
      marker.addTo(map);
    }

    return () => {
      map.remove();
    };
  }, [countries]);

  return <div ref={containerRef} className="z-0 h-full w-full" />;
}
