import { useEffect, useMemo, useRef, useState } from "react";
import { applyLocalizedLabels, maplibregl, MAP_STYLE_URL as STYLE_URL } from "../lib/maplibre";
import type { GeoJSONSource, Map as MlMap, MapMouseEvent } from "maplibre-gl";
import type { FeatureCollection, Point, Polygon } from "geojson";
import { supabase } from "../lib/supabase";
import { cellCenter, cellRing, cellsInBounds, cellOnLand } from "../lib/h3";
import { formatDate, formatNumber, STATUS_COLORS, todayIso } from "../lib/labels";
import { nextPublication, publishedPeriods, type SeasonPeriod } from "../lib/seasons";
import type { CellStatus, PublicCell, PublicLossCell } from "../lib/types";
import Legend from "../components/Legend";
import { t } from "../i18n";
import { APP_COUNTRY, COUNTRY_BOUNDS } from "../config";

// Grey grid is only drawn when zoomed in enough to keep the cell count small.
const GRID_MIN_ZOOM = 7;

export type MapMode = { kind: "mites" } | ({ kind: "losses" } & SeasonPeriod);
type AnyCell = PublicCell | PublicLossCell;

type FC = FeatureCollection<Polygon, Record<string, unknown>>;

function statusFeatures(cells: AnyCell[]): FC {
  return {
    type: "FeatureCollection",
    features: cells.map((c) => ({
      type: "Feature",
      properties: { h3_cell: c.h3_cell, status: c.status },
      geometry: { type: "Polygon", coordinates: [cellRing(c.h3_cell)] },
    })),
  };
}

function reinvasionFeatures(cells: AnyCell[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: cells
      .filter((c) => "reinvasion_flag" in c && c.reinvasion_flag)
      .map((c) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: cellCenter(c.h3_cell) } })),
  };
}

/** Warning triangle drawn on a canvas (the basemap font has no ⚠ glyph). */
export function warningIcon(size = 44): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const pad = size * 0.08;
  ctx.beginPath();
  ctx.moveTo(size / 2, pad);
  ctx.lineTo(size - pad, size - pad);
  ctx.lineTo(pad, size - pad);
  ctx.closePath();
  ctx.fillStyle = "#facc15";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = size * 0.07;
  ctx.lineJoin = "round";
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#1c1917";
  ctx.font = `bold ${Math.round(size * 0.5)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("!", size / 2, size - pad * 2.2);
  return ctx.getImageData(0, 0, size, size);
}

function centerFeatures(cells: AnyCell[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: cells.map((c) => ({
      type: "Feature",
      properties: { h3_cell: c.h3_cell, status: c.status },
      geometry: { type: "Point", coordinates: cellCenter(c.h3_cell) },
    })),
  };
}

const STATUS_FILL = [
  "match",
  ["get", "status"],
  "green", STATUS_COLORS.green,
  "orange", STATUS_COLORS.orange,
  "red", STATUS_COLORS.red,
  STATUS_COLORS.insufficient,
] as unknown as string;

// Cells are ~6 km across: below this zoom they are drawn as dots so they stay visible.
const DOT_MAX_ZOOM = 7;

function gridFeatures(map: MlMap, known: Set<string>): FC {
  const empty: FC = { type: "FeatureCollection", features: [] };
  if (map.getZoom() < GRID_MIN_ZOOM) return empty;
  const b = map.getBounds();
  const cells = cellsInBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
  if (!cells) return empty;
  return {
    type: "FeatureCollection",
    features: cells
      .filter((c) => !known.has(c) && cellOnLand(c))
      .map((c) => ({
        type: "Feature",
        properties: { h3_cell: c },
        geometry: { type: "Polygon", coordinates: [cellRing(c)] },
      })),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const para = (text: string, style = "font-size:13px") => `<p style="margin:6px 0 0;${style}">${esc(text)}</p>`;

function popupHtml(mode: MapMode, cell?: AnyCell) {
  const status: CellStatus = cell ? cell.status : "insufficient";
  const losses = mode.kind === "losses";
  const title = losses ? t.lossMap.statusLabels[status] : t.status.labels[status];
  let html = `<div style="max-width:240px;font-family:inherit">
    <div style="display:flex;align-items:center;gap:6px;font-weight:600">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${STATUS_COLORS[status]}"></span>
      ${esc(title)}
    </div>`;
  if (losses) {
    html += para(t.periods.label(mode.period, mode.season), "font-size:12px;color:#78716c");
    if (!cell) return html + para(t.lossMap.insufficient, "font-size:13px;color:#57534e") + "</div>";
    const c = cell as PublicLossCell;
    html += para(t.lossMap.lossPct(formatNumber(Number(c.loss_pct))), "font-size:13px;font-weight:600");
    html += para(t.lossMap.varroaShare(c.varroa_share_pct));
    html += para(t.reporters[c.reporters] ?? c.reporters);
    return html + "</div>";
  }
  html += para(t.status.descriptions[status], "font-size:13px;color:#57534e");
  if (cell) {
    const c = cell as PublicCell;
    html += para(t.reporters[c.reporters] ?? c.reporters);
    if (c.reinvasion_flag) html += para(`⚠ ${t.map.reinvasion}`, "font-size:13px;color:#b45309");
    html += para(t.map.lastCount(formatDate(c.updated_at)), "font-size:12px;color:#78716c");
  }
  return html + "</div>";
}

const modeKey = (m: MapMode) => (m.kind === "mites" ? "mites" : `${m.season}|${m.period}`);

export default function MapPage() {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [styleReady, setStyleReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showGridHint, setShowGridHint] = useState(true);
  const [mode, setMode] = useState<MapMode>({ kind: "mites" });
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const known = useRef(new Set<string>());
  const byId = useRef(new Map<string, AnyCell>());

  const today = todayIso();
  const published = useMemo(() => publishedPeriods(today), [today]);
  const upcoming = useMemo(() => nextPublication(today), [today]);

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      bounds: COUNTRY_BOUNDS[APP_COUNTRY],
      minZoom: 3,
      maxZoom: 11, // never zoom closer than a cell is meaningful
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;
    // Dev only: lets local checks move the map (never in production builds).
    if (import.meta.env.DEV) (window as unknown as { __map?: MlMap }).__map = map;

    const refreshGrid = () => {
      (map.getSource("grid") as GeoJSONSource | undefined)?.setData(gridFeatures(map, known.current));
      setShowGridHint(map.getZoom() < GRID_MIN_ZOOM);
    };

    // style.load fires before tiles are loaded, so cells can be drawn as early as possible.
    map.once("style.load", () => {
      applyLocalizedLabels(map);
      // The grey grid goes below the basemap's water, so it only shows over land.
      const water = map
        .getStyle()
        .layers.find((l) => l.type === "fill" && "source-layer" in l && l["source-layer"] === "water")?.id;
      // Coloured cells go below the basemap's labels so place names stay readable.
      const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
      map.addSource("grid", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer(
        {
          id: "grid-fill",
          type: "fill",
          source: "grid",
          paint: { "fill-color": STATUS_COLORS.insufficient, "fill-opacity": 0.1 },
        },
        water,
      );
      map.addLayer(
        {
          id: "grid-line",
          type: "line",
          source: "grid",
          paint: { "line-color": "#a8a29e", "line-width": 0.4, "line-opacity": 0.45 },
        },
        water,
      );
      map.addSource("cells", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "cells-fill",
        type: "fill",
        source: "cells",
        paint: {
          "fill-color": STATUS_FILL,
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.9, 10, 0.75],
        },
      }, firstSymbol);
      map.addLayer({
        id: "cells-line",
        type: "line",
        source: "cells",
        minzoom: DOT_MAX_ZOOM - 1,
        paint: {
          "line-color": "#1c1917",
          "line-opacity": 0.75,
          "line-width": ["interpolate", ["linear"], ["zoom"], DOT_MAX_ZOOM - 1, 0.6, 9, 1.4, 11, 2],
        },
      }, firstSymbol);
      // Zoomed out: a dot per coloured cell (with a dark ring) so no cell disappears.
      map.addSource("cell-centers", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "cells-dot",
        type: "circle",
        source: "cell-centers",
        maxzoom: DOT_MAX_ZOOM,
        paint: {
          "circle-color": STATUS_FILL,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 3, 5, 4, DOT_MAX_ZOOM, 6],
          "circle-stroke-color": "#1c1917",
          "circle-stroke-width": 1,
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], DOT_MAX_ZOOM - 0.6, 1, DOT_MAX_ZOOM, 0],
          "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], DOT_MAX_ZOOM - 0.6, 1, DOT_MAX_ZOOM, 0],
        },
      }, firstSymbol);
      map.addImage("reinvasion", warningIcon(), { pixelRatio: 2 });
      map.addSource("reinvasion", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "reinvasion",
        type: "symbol",
        source: "reinvasion",
        layout: {
          "icon-image": "reinvasion",
          "icon-size": ["interpolate", ["linear"], ["zoom"], 5, 0.6, 9, 1],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true, // never hides place names
          // Beside the dot when zoomed out (so the colour stays visible), centred in the cell when zoomed in.
          "icon-offset": ["interpolate", ["linear"], ["zoom"], DOT_MAX_ZOOM - 1, ["literal", [14, -14]], DOT_MAX_ZOOM, ["literal", [0, 0]]],
        },
      });
      setStyleReady(true);
      refreshGrid();
    });

    map.on("moveend", refreshGrid);

    map.on("click", (e: MapMouseEvent) => {
      const hit = map.queryRenderedFeatures(e.point, { layers: ["cells-dot", "cells-fill", "grid-fill"] })[0];
      if (!hit) return;
      const cell = byId.current.get(hit.properties?.h3_cell as string);
      new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
        .setLngLat(e.lngLat)
        .setHTML(popupHtml(modeRef.current, cell))
        .addTo(map);
    });
    for (const layer of ["cells-dot", "cells-fill", "grid-fill"]) {
      map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Fetch the data for the selected layer (in parallel with the map style).
  const [cells, setCells] = useState<AnyCell[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    setCells(null);
    setError(null);
    const request =
      mode.kind === "mites"
        ? supabase.rpc("public_cell_status", { window_days: 28 })
        : supabase.rpc("public_cell_losses", { season: mode.season, period: mode.period });
    request.then(({ data, error: rpcError }) => {
      if (cancelled) return;
      if (rpcError) setError(t.map.loadError);
      setCells((data ?? []) as AnyCell[]);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeKey(mode)]);

  // Draw when both the style and the data are ready.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || !cells) return;
    known.current = new Set(cells.map((c) => c.h3_cell));
    byId.current = new Map(cells.map((c) => [c.h3_cell, c]));
    (map.getSource("cells") as GeoJSONSource).setData(statusFeatures(cells));
    (map.getSource("cell-centers") as GeoJSONSource).setData(centerFeatures(cells));
    (map.getSource("reinvasion") as GeoJSONSource).setData(reinvasionFeatures(cells));
    (map.getSource("grid") as GeoJSONSource).setData(gridFeatures(map, known.current));
    if (modeRef.current.kind === "mites") map.once("render", () => performance.mark("cells-rendered"));
  }, [cells, styleReady]);

  const select = (value: string) => {
    if (value === "mites") return setMode({ kind: "mites" });
    const [season, period] = value.split("|") as [string, "autumn" | "winter"];
    setMode({ kind: "losses", season, period });
  };

  return (
    <div className="relative h-full min-h-0">
      {/* Inline style: maplibre-gl.css sets position: relative on the map container. */}
      <div ref={container} style={{ position: "absolute", inset: 0 }} aria-label={t.map.ariaLabel} />
      <div className="absolute left-2 top-2 z-10 max-w-[70%] rounded-lg bg-white/95 p-2 text-sm shadow-md">
        <label className="block">
          <span className="sr-only">{t.lossMap.layerTitle}</span>
          <select
            className="w-full rounded border border-stone-300 bg-white px-2 py-1"
            value={modeKey(mode)}
            onChange={(e) => select(e.target.value)}
          >
            <option value="mites">{t.lossMap.mites}</option>
            {published.map((sp) => {
              const key = modeKey({ kind: "losses", ...sp });
              return (
                <option key={key} value={key}>
                  {t.periods.label(sp.period, sp.season)}
                </option>
              );
            })}
          </select>
        </label>
        {published.length === 0 && (
          <p className="mt-1 text-xs text-stone-600">
            {t.lossMap.notYet(t.periods.label(upcoming.period, upcoming.season).toLowerCase(), formatDate(upcoming.published))}
          </p>
        )}
      </div>
      {/* Between the layer selector and the attribution; the legend scrolls inside if it is too tall. */}
      <div className="pointer-events-none absolute bottom-9 left-2 right-2 top-32 flex flex-col items-start justify-end sm:right-auto sm:w-80">
        <Legend
          mode={mode.kind}
          showReinvasion={mode.kind === "mites" && !!cells?.some((c) => "reinvasion_flag" in c && c.reinvasion_flag)}
          compactHint={showGridHint ? t.legend.zoomHint : undefined} />
      </div>
      {error && (
        <div className="absolute left-1/2 top-16 -translate-x-1/2 rounded bg-red-50 px-4 py-2 text-sm text-red-800 shadow">
          {error}
        </div>
      )}
    </div>
  );
}
