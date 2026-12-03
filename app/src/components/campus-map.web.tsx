import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MarkerClusterGroup } from "leaflet.markercluster";
import { useEffect, useRef } from "react";

import type { Pin } from "@/components/map-pins";

export type CampusMapProps = { pins: Pin[]; selectedKey: string | null; onSelect: (key: string | null) => void };

const CAMPUS: L.LatLngExpression = [37.4275, -122.1697];

const CSS = `
.tc-pin { border-radius: 50%; border: 2px solid #fff; box-shadow: 0 1px 3px rgba(0,0,0,.35); box-sizing: border-box; transition: transform .15s; }
.tc-pin.event { border-radius: 50%; }
.tc-pin.resource { border-radius: 4px; transform: rotate(45deg); }
.tc-pin.selected { outline: 3px solid rgba(140,21,21,.35); outline-offset: 2px; }
.leaflet-marker-icon:hover .tc-pin.event { transform: scale(1.25); }
.tc-cluster { display:flex; align-items:center; justify-content:center; border-radius:50%; color:#fff; font: 600 12px/1 -apple-system, system-ui, sans-serif;
  background: rgba(140,21,21,.88); border: 3px solid rgba(255,255,255,.9); box-shadow: 0 1px 4px rgba(0,0,0,.3); }
.tc-cluster.has-res { background: conic-gradient(rgba(140,21,21,.9) 0 var(--ev), rgba(23,94,84,.92) var(--ev) 100%); }
.leaflet-container { font-family: -apple-system, system-ui, sans-serif; background: #F3F1ED; }
.leaflet-tooltip.tc-tip { font: 500 12px/1.3 -apple-system, system-ui, sans-serif; border-radius: 8px; border: 0; box-shadow: 0 2px 8px rgba(0,0,0,.18); padding: 6px 8px; max-width: 240px; white-space: normal; }
.tc-tiles { filter: saturate(0.45) brightness(1.04) contrast(0.95); }
`;

function pinIcon(p: Pin, selected: boolean) {
  const size = p.kind === "resource" ? 16 : 13;
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="tc-pin ${p.kind}${selected ? " selected" : ""}" style="width:${size}px;height:${size}px;background:${p.color}"></div>`,
  });
}

export function CampusMap({ pins, selectedKey, onSelect }: CampusMapProps) {
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<MarkerClusterGroup | null>(null);
  const markers = useRef(new Map<string, { marker: L.Marker; pin: Pin }>());
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!el.current || map.current) return;
    const markerMap = markers.current;
    if (!document.getElementById("tc-map-css")) {
      const style = document.createElement("style");
      style.id = "tc-map-css";
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    const m = L.map(el.current, { center: CAMPUS, zoom: 15, zoomControl: true, attributionControl: true, minZoom: 11, maxZoom: 19 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      className: "tc-tiles",
    }).addTo(m);
    const group = new MarkerClusterGroup({
      maxClusterRadius: 42,
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      iconCreateFunction: (cluster) => {
        const children = cluster.getAllChildMarkers() as L.Marker[];
        const n = children.length;
        const res = children.filter((c) => (c.options as { tcKind?: string }).tcKind === "resource").length;
        const size = n < 10 ? 32 : n < 50 ? 40 : 48;
        const ev = Math.round(((n - res) / n) * 100);
        return L.divIcon({
          className: "",
          iconSize: [size, size],
          html: `<div class="tc-cluster${res ? " has-res" : ""}" style="width:${size}px;height:${size}px;--ev:${ev}%">${n}</div>`,
        });
      },
    });
    m.addLayer(group as unknown as L.Layer);
    m.on("click", () => onSelectRef.current(null));
    map.current = m;
    layer.current = group;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
      layer.current = null;
      markerMap.clear();
    };
  }, []);

  // Sync markers with pins.
  useEffect(() => {
    const group = layer.current;
    if (!group) return;
    group.clearLayers();
    markers.current.clear();
    const add: L.Marker[] = [];
    for (const p of pins) {
      const marker = L.marker([p.lat, p.lng], { icon: pinIcon(p, p.key === selectedKey), keyboard: true, title: p.label, tcKind: p.kind } as L.MarkerOptions);
      marker.bindTooltip(`${p.kind === "resource" ? "◆ " : ""}${escapeHtml(p.label)}`, { className: "tc-tip", direction: "top", offset: [0, -8] });
      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        onSelectRef.current(p.key);
      });
      markers.current.set(p.key, { marker, pin: p });
      add.push(marker);
    }
    group.addLayers(add);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins]);

  // Highlight + reveal the selected pin.
  const prevSel = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevSel.current && markers.current.get(prevSel.current);
    if (prev) prev.marker.setIcon(pinIcon(prev.pin, false));
    prevSel.current = selectedKey;
    const cur = selectedKey && markers.current.get(selectedKey);
    if (cur && layer.current) {
      cur.marker.setIcon(pinIcon(cur.pin, true));
      layer.current.zoomToShowLayer(cur.marker, () => map.current?.panTo(cur.marker.getLatLng(), { animate: true }));
    }
  }, [selectedKey, pins]);

  return <div ref={el} style={{ position: "absolute", inset: 0 }} data-testid="campus-map" />;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
