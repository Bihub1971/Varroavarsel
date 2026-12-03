import { useEffect, useRef, useState } from "react";
import { applyNorwegianLabels, maplibregl, MAP_STYLE_URL as STYLE_URL } from "../lib/maplibre";
import type { GeoJSONSource, Map as MlMap, MapMouseEvent } from "maplibre-gl";
import type { FeatureCollection, Polygon } from "geojson";
import { supabase } from "../lib/supabase";
import { cellRing, cellsInBounds } from "../lib/h3";
import { formatDate, REPORTERS_LABELS, STATUS_COLORS, STATUS_DESCRIPTIONS, STATUS_LABELS } from "../lib/labels";
import type { CellStatus, PublicCell } from "../lib/types";
import Legend from "../components/Legend";


// Grey grid is only drawn when zoomed in enough to keep the cell count small.
const GRID_MIN_ZOOM = 7;

type FC = FeatureCollection<Polygon, Record<string, unknown>>;

function statusFeatures(cells: PublicCell[]): FC {
  return {
    type: "FeatureCollection",
    features: cells.map((c) => ({
      type: "Feature",
      properties: { ...c },
      geometry: { type: "Polygon", coordinates: [cellRing(c.h3_cell)] },
    })),
  };
}

function gridFeatures(map: MlMap, known: Set<string>): FC {
  const empty: FC = { type: "FeatureCollection", features: [] };
  if (map.getZoom() < GRID_MIN_ZOOM) return empty;
  const b = map.getBounds();
  const cells = cellsInBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
  if (!cells) return empty;
  return {
    type: "FeatureCollection",
    features: cells
      .filter((c) => !known.has(c))
      .map((c) => ({
        type: "Feature",
        properties: { h3_cell: c },
        geometry: { type: "Polygon", coordinates: [cellRing(c)] },
      })),
  };
}

function popupHtml(status: CellStatus, cell?: PublicCell) {
  const color = STATUS_COLORS[status];
  const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  let html = `<div style="max-width:240px;font-family:inherit">
    <div style="display:flex;align-items:center;gap:6px;font-weight:600">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${color}"></span>
      ${esc(STATUS_LABELS[status])}
    </div>
    <p style="margin:6px 0 0;color:#57534e;font-size:13px">${esc(STATUS_DESCRIPTIONS[status])}</p>`;
  if (cell) {
    html += `<p style="margin:6px 0 0;font-size:13px">${esc(REPORTERS_LABELS[cell.reporters] ?? cell.reporters)}</p>`;
    if (cell.reinvasion_flag) {
      html += `<p style="margin:6px 0 0;font-size:13px;color:#b45309">⚠ Tegn på reinvasjon etter behandling</p>`;
    }
    html += `<p style="margin:6px 0 0;font-size:12px;color:#78716c">Siste telling: ${esc(formatDate(cell.updated_at))}</p>`;
  }
  return html + "</div>";
}

export default function MapPage() {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGridHint, setShowGridHint] = useState(true);

  useEffect(() => {
    if (!container.current) return;

    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      bounds: [
        [4.5, 57.8],
        [31.5, 71.2],
      ], // mainland Norway
      minZoom: 3,
      maxZoom: 11, // never zoom closer than a cell is meaningful
      attributionControl: { compact: true },
      cooperativeGestures: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const known = new Set<string>();
    const byId = new Map<string, PublicCell>();

    // Fetch in parallel with the style.
    const dataPromise = supabase.rpc("public_cell_status", { window_days: 28 });

    const refreshGrid = () => {
      const src = map.getSource("grid") as GeoJSONSource | undefined;
      src?.setData(gridFeatures(map, known));
      setShowGridHint(map.getZoom() < GRID_MIN_ZOOM);
    };

    // style.load fires before tiles are loaded, so cells can be drawn as early as possible.
    map.once("style.load", async () => {
      applyNorwegianLabels(map);
      map.addSource("grid", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "grid-fill",
        type: "fill",
        source: "grid",
        paint: { "fill-color": STATUS_COLORS.insufficient, "fill-opacity": 0.15 },
      });
      map.addLayer({
        id: "grid-line",
        type: "line",
        source: "grid",
        paint: { "line-color": "#6b7280", "line-width": 0.5, "line-opacity": 0.4 },
      });

      map.addSource("cells", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "cells-fill",
        type: "fill",
        source: "cells",
        paint: {
          "fill-color": [
            "match",
            ["get", "status"],
            "green", STATUS_COLORS.green,
            "orange", STATUS_COLORS.orange,
            "red", STATUS_COLORS.red,
            STATUS_COLORS.insufficient,
          ],
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.8, 9, 0.55],
        },
      });
      map.addLayer({
        id: "cells-line",
        type: "line",
        source: "cells",
        // No outlines when zoomed out: they would hide the colours of tiny cells.
        paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0, 8, 1] },
      });

      const { data, error: rpcError } = await dataPromise;
      if (rpcError) {
        setError("Kunne ikke hente kartdata. Prøv å laste siden på nytt.");
      } else {
        const cells = (data ?? []) as PublicCell[];
        for (const c of cells) {
          known.add(c.h3_cell);
          byId.set(c.h3_cell, c);
        }
        (map.getSource("cells") as GeoJSONSource).setData(statusFeatures(cells));
        map.once("render", () => performance.mark("cells-rendered"));
      }
      refreshGrid();
    });

    map.on("moveend", refreshGrid);

    map.on("click", (e: MapMouseEvent) => {
      const hits = map.queryRenderedFeatures(e.point, { layers: ["cells-fill", "grid-fill"] });
      const hit = hits[0];
      if (!hit) return;
      const id = hit.properties?.h3_cell as string;
      const cell = byId.get(id);
      new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
        .setLngLat(e.lngLat)
        .setHTML(popupHtml(cell ? cell.status : "insufficient", cell))
        .addTo(map);
    });
    for (const layer of ["cells-fill", "grid-fill"]) {
      map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
    }

    return () => map.remove();
  }, []);

  return (
    <div className="relative h-full min-h-[400px]">
      {/* Inline style: maplibre-gl.css sets position: relative on the map container. */}
      <div ref={container} style={{ position: "absolute", inset: 0 }} aria-label="Kart over varroastatus" />
      <div className="pointer-events-none absolute bottom-6 left-2 right-2 sm:right-auto sm:max-w-xs">
        <Legend compactHint={showGridHint ? "Zoom inn for å se rutenettet. Områder uten farge har for få innmeldinger." : undefined} />
      </div>
      {error && (
        <div className="absolute left-1/2 top-4 -translate-x-1/2 rounded bg-red-50 px-4 py-2 text-sm text-red-800 shadow">
          {error}
        </div>
      )}
    </div>
  );
}
