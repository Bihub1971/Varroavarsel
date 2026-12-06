import { useEffect, useMemo, useRef, useState } from "react";
import { closeInfo, isInfoClosed, mapInfoKind } from "../lib/mapInfo";
import { applyLocalizedLabels, maplibregl, MAP_STYLE_URL as STYLE_URL } from "../lib/maplibre";
import type { GeoJSONSource, Map as MlMap, MapMouseEvent } from "maplibre-gl";
import type { FeatureCollection, Point, Polygon } from "geojson";
import { supabase } from "../lib/supabase";
import { cellCenter, cellCountry, cellFor, cellRing, cellsInBounds, cellOnLand, coveringCells, isLargerArea } from "../lib/h3";
import { cellToCenterChild, getResolution } from "h3-js";
import { cellsBounds, FIT_MAX_ZOOM, fitPadding } from "../lib/fitView";
import { formatDate, formatMonth, formatMonthShort, formatNumber, STATUS_COLORS, todayIso } from "../lib/labels";
import {
  cellHistory,
  cellsForMonth,
  completedMonths,
  currentSeasonYear,
  defaultPosition,
  fallbackMonth,
  NOW,
  positions as timelinePositions,
  seasonMonths,
  seasonYears,
  type HistoryRow,
  type Position,
} from "../lib/history";
import TimeSlider from "../components/TimeSlider";
import { nextPublication, publishedPeriods, type SeasonPeriod } from "../lib/seasons";
import type { CellStatus, PublicCell, PublicLossCell, Threshold } from "../lib/types";
import { hasThresholdBetween } from "../lib/mySide";
import Legend from "../components/Legend";
import { t } from "../i18n";
import { APP_COUNTRY, COUNTRY_BOUNDS } from "../config";

// Grey grid is only drawn when zoomed in enough to keep the cell count small.
const GRID_MIN_ZOOM = 7;

export type MapMode = { kind: "mites" } | ({ kind: "losses" } & SeasonPeriod);
type AnyCell = PublicCell | PublicLossCell;

type FC = FeatureCollection<Polygon, Record<string, unknown>>;

// Larger pooled cells first, so 6 km cells inside them are drawn on top (and hit first on click).
const bySizeDesc = (cells: AnyCell[]) =>
  [...cells].sort((a, b) => getResolution(a.h3_cell) - getResolution(b.h3_cell));

function statusFeatures(cells: AnyCell[]): FC {
  return {
    type: "FeatureCollection",
    features: bySizeDesc(cells).map((c) => ({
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
      // Not where the cell is shown itself or as part of a larger pooled cell.
      .filter((c) => !coveringCells(c).some((id) => known.has(id)) && cellOnLand(c))
      .map((c) => ({
        type: "Feature",
        properties: { h3_cell: c },
        geometry: { type: "Polygon", coordinates: [cellRing(c)] },
      })),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const para = (text: string, style = "font-size:13px") => `<p style="margin:6px 0 0;${style}">${esc(text)}</p>`;

/** noThreshold: Denmark only, the selected period has no Danish threshold (so it can have no colour). */
type Timeline = { position: Position; history: HistoryRow[] | null; months: string[]; noThreshold?: boolean };

/** name="value" for HTML strings; value must already be escaped. */
const htmlAttr = (name: string, value: string) => `${name}="${value}"`;

/** Status per completed month for one cell: small squares with month and status as text. */
function monthStripHtml(timeline: Timeline, h3: string | undefined) {
  if (!h3 || !timeline.history || timeline.months.length === 0) return "";
  const items = cellHistory(timeline.history, h3, timeline.months);
  const squares = items
    .map((m) => {
      const label = esc(`${formatMonth(m.month)}: ${t.status.labels[m.status]}`);
      const ring = m.month === timeline.position ? "box-shadow:0 0 0 2px #fff,0 0 0 4px #1c1917;" : "";
      return `<li ${htmlAttr("title", label)} style="display:flex;flex-direction:column;align-items:center;width:30px">
        <span style="display:flex;align-items:center;justify-content:center;width:26px;height:18px;border-radius:3px;font-size:11px;
          background:${STATUS_COLORS[m.status]};border:1px solid rgba(28,25,23,.6);${ring}">${m.reinvasion ? "⚠" : ""}</span>
        <span aria-hidden="true" style="font-size:10px;color:#57534e">${esc(formatMonthShort(m.month))}</span>
        <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">${label}</span></li>`;
    })
    .join("");
  return `<p style="margin:8px 0 2px;font-size:12px;font-weight:600">${esc(t.timeline.historyTitle)}</p>
    <ol style="display:flex;flex-wrap:wrap;gap:3px;margin:0;padding:0;list-style:none">${squares}</ol>`;
}

function popupHtml(mode: MapMode, cell: AnyCell | undefined, timeline: Timeline, h3?: string) {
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
    if (isLargerArea(c.h3_cell)) html += para(t.map.largerArea, "font-size:12px;color:#57534e");
    html += para(t.lossMap.varroaShare(c.varroa_share_pct));
    html += para(t.reporters[c.reporters] ?? c.reporters);
    return html + "</div>";
  }
  if (timeline.position !== NOW) html += para(formatMonth(timeline.position), "font-size:12px;color:#78716c");
  const description =
    status === "insufficient" && timeline.position !== NOW ? t.timeline.insufficientMonth : t.status.descriptions[status];
  html += para(description, "font-size:13px;color:#57534e");
  if (!cell && timeline.noThreshold) html += para(t.map.noThresholdDk, "font-size:12px;color:#57534e");
  if (cell) {
    const c = cell as PublicCell;
    if (isLargerArea(c.h3_cell)) html += para(t.map.largerArea, "font-size:12px;color:#57534e");
    html += para(t.reporters[c.reporters] ?? c.reporters);
    if (c.reinvasion_flag) html += para(`⚠ ${t.map.reinvasion}`, "font-size:13px;color:#b45309");
    html += para(t.map.lastCount(formatDate(c.updated_at)), "font-size:12px;color:#78716c");
  }
  return html + monthStripHtml(timeline, h3) + "</div>";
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
  // Timeline (mites only): completed months of the season + "now".
  const [months, setMonths] = useState<number[] | null>(null);
  const [thresholds, setThresholds] = useState<Threshold[]>([]);
  const [year, setYear] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [position, setPosition] = useState<Position>(NOW);
  // Set when the map opened on the latest month with colours because the default position was empty.
  const [fallback, setFallback] = useState<string | null>(null);
  const autoDefault = useRef<Position | null>(null);
  // The fallback month whose cells the view should be fitted to (once, when the map first opens on it).
  const fitPending = useRef<string | null>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const timelineRef = useRef<Timeline>({ position: NOW, history: null, months: [] });
  const panel = useRef<HTMLDivElement>(null);
  const [panelHeight, setPanelHeight] = useState(120);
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
      // A dot (zoomed out) stands for its whole cell; otherwise the place clicked decides, so the month strip
      // follows it through months where it is shown in cells of different sizes.
      const hitId = hit.properties?.h3_cell as string;
      const place = hit.layer.id === "cells-dot" ? cellToCenterChild(hitId, 6) : cellFor(e.lngLat.lat, e.lngLat.lng);
      // The cell is the one drawn where the user clicked (H3 parents do not follow child edges exactly).
      const cell = byId.current.get(hitId);
      new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
        .setLngLat(e.lngLat)
        .setHTML(popupHtml(modeRef.current, cell, timelineRef.current, place))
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

  // Season months (= months with thresholds) decide the timeline positions.
  useEffect(() => {
    supabase
      .from("thresholds")
      .select("country, method, month, green_below, red_above, week_from, week_to")
      .eq("country", APP_COUNTRY)
      .then(({ data }) => {
        setThresholds((data ?? []) as Threshold[]);
        const m = seasonMonths(data ?? [], APP_COUNTRY);
        setMonths(m);
        setYear(currentSeasonYear(today, m));
      });
  }, [today]);
  const years = useMemo(() => (months ? seasonYears(today, months) : []), [months, today]);
  const monthList = useMemo(() => (months && year ? completedMonths(year, months, today) : []), [months, year, today]);
  const pos = useMemo(() => (months && year ? timelinePositions(year, months, today) : [NOW]), [months, year, today]);
  // Default position whenever the season changes: "now" in the season, else its last month.
  useEffect(() => {
    if (!months || year === null) return;
    setPlaying(false);
    setFallback(null);
    const current = year === currentSeasonYear(today, months);
    const p = current ? defaultPosition(pos, months, today) : pos[pos.length - 2] ?? NOW;
    // Only the current season's default may move to an earlier month (and only once, see below).
    autoDefault.current = current ? p : null;
    setPosition(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [months, year]);
  useEffect(() => {
    if (year === null) return;
    let cancelled = false;
    setHistory(null);
    supabase.rpc("public_cell_status_history", { season_year: year }).then(({ data, error: rpcError }) => {
      if (cancelled) return;
      if (rpcError) setError(t.map.loadError);
      setHistory((data ?? []) as HistoryRow[]);
    });
    return () => {
      cancelled = true;
    };
  }, [year]);
  // Denmark: say so when the selected period has no Danish threshold at all (it can then have no colour).
  const noThreshold = useMemo(() => {
    if (APP_COUNTRY !== "DK" || !thresholds.length || mode.kind !== "mites") return false;
    const [from, to] =
      position === NOW
        ? [new Date(Date.parse(`${today}T12:00:00Z`) - 27 * 864e5).toISOString().slice(0, 10), today]
        : [position, new Date(Date.UTC(Number(position.slice(0, 4)), Number(position.slice(5, 7)), 0)).toISOString().slice(0, 10)];
    return !hasThresholdBetween(thresholds, "DK", from, to);
  }, [thresholds, position, today, mode.kind]);
  timelineRef.current = { position, history, months: monthList, noThreshold };

  // Playback: one month every 1.5 s, stops at "now".
  useEffect(() => {
    if (!playing) return;
    const i = pos.indexOf(position);
    if (i < 0 || i >= pos.length - 1) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setPosition(pos[i + 1]), 1500);
    return () => clearTimeout(id);
  }, [playing, position, pos]);
  const togglePlay = () => {
    if (playing) return setPlaying(false);
    autoDefault.current = null;
    fitPending.current = null;
    if (pos.indexOf(position) >= pos.length - 1) setPosition(pos[0]);
    setPlaying(true);
  };

  // The legend starts below the top panel, whatever its height.
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPanelHeight(el.offsetTop + el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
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

  // An empty default ("now" without fresh counts, or an empty last month): open on the latest month with colours.
  useEffect(() => {
    const def = autoDefault.current;
    if (def === null || mode.kind !== "mites" || position !== def) return;
    if (def === NOW && cells === null) return;
    if (history === null) return;
    autoDefault.current = null; // decided once per season; the user's own choice of "now" is kept
    // Only cells in the country of the language count: the Danish map never opens on Norwegian cells (or v.v.).
    const here = (cell: string) => cellCountry(cell) === APP_COUNTRY;
    const month = fallbackMonth(
      def,
      def === NOW ? cells?.filter((c) => here(c.h3_cell)).length ?? null : null,
      history.filter((r) => here(r.h3_cell)),
      monthList,
    );
    if (month) {
      setPosition(month);
      setFallback(month);
      fitPending.current = month;
    }
  }, [cells, history, position, mode.kind, monthList]);

  // What the map shows: the live layer, or one completed month from the history.
  const shown: AnyCell[] | null = useMemo(() => {
    if (mode.kind === "losses" || position === NOW) return cells;
    return history ? cellsForMonth(history, position) : null;
  }, [mode.kind, position, cells, history]);

  // Draw when both the style and the data are ready.
  useEffect(() => {
    const map = mapRef.current;
    const cells = shown;
    if (!map || !styleReady || !cells) return;
    known.current = new Set(cells.map((c) => c.h3_cell));
    byId.current = new Map(cells.map((c) => [c.h3_cell, c]));
    (map.getSource("cells") as GeoJSONSource).setData(statusFeatures(cells));
    (map.getSource("cell-centers") as GeoJSONSource).setData(centerFeatures(cells));
    (map.getSource("reinvasion") as GeoJSONSource).setData(reinvasionFeatures(cells));
    (map.getSource("grid") as GeoJSONSource).setData(gridFeatures(map, known.current));
    if (modeRef.current.kind === "mites" && timelineRef.current.position === NOW) {
      map.once("render", () => performance.mark("cells-rendered"));
    }
  }, [shown, styleReady]);

  // Fallback month: fit the view to its coloured cells once, after the panels have their final size.
  useEffect(() => {
    const map = mapRef.current;
    const month = fitPending.current;
    if (!map || !styleReady || !shown || month === null || position !== month) return;
    const bounds = cellsBounds(shown.map((c) => c.h3_cell).filter((c) => cellCountry(c) === APP_COUNTRY));
    if (!bounds) return;
    const frame = requestAnimationFrame(() => {
      if (fitPending.current !== month) return;
      fitPending.current = null;
      const box = map.getContainer().getBoundingClientRect();
      const items = [...(overlay.current?.children ?? [])].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0);
      const padding = fitPadding({
        width: box.width,
        height: box.height,
        panelBottom: (panel.current?.getBoundingClientRect().bottom ?? box.top) - box.top,
        overlayTop: (items.length ? Math.min(...items.map((r) => r.top)) : box.bottom) - box.top,
        overlayRight: (items.length ? Math.max(...items.map((r) => r.right)) : box.left) - box.left,
      });
      map.fitBounds(bounds, { padding, maxZoom: FIT_MAX_ZOOM, duration: 0 });
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, styleReady, position]);

  // Info box when the map is (almost) empty: off season, or few coloured cells in the selected period.
  // The public functions only return coloured cells (never those under MIN_REPORTERS).
  const coloured = shown ? shown.length : null;
  const infoKind = mapInfoKind({ mites: mode.kind === "mites", now: position === NOW, today, coloured });
  const [closedInfo, setClosedInfo] = useState(() => ({ sparse: isInfoClosed("sparse"), offseason: isInfoClosed("offseason") }));
  const showInfo = infoKind && !closedInfo[infoKind] ? infoKind : null;

  const select = (value: string) => {
    if (value === "mites") return setMode({ kind: "mites" });
    // Only published periods can be chosen (never the greyed-out placeholder).
    const sp = published.find((x) => modeKey({ kind: "losses", ...x }) === value);
    if (sp) setMode({ kind: "losses", ...sp });
  };

  return (
    <div className="relative h-full min-h-0">
      {/* Inline style: maplibre-gl.css sets position: relative on the map container. */}
      <div ref={container} style={{ position: "absolute", inset: 0 }} aria-label={t.map.ariaLabel} />
      <div ref={panel} className="absolute left-2 top-2 z-10 w-72 max-w-[calc(100%-4rem)] rounded-lg bg-white/95 p-2 text-sm shadow-md">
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
            {/* Always listed: greyed out until the first loss period is published. */}
            {published.length === 0 && (
              <option value="losses-soon" disabled>
                {t.lossMap.layerSoon(formatDate(upcoming.published))}
              </option>
            )}
          </select>
        </label>
        {mode.kind === "mites" && pos.length > 1 && (
          <TimeSlider
            positions={pos}
            value={position}
            onChange={(p) => {
              setPlaying(false);
              setFallback(null);
              autoDefault.current = null;
              fitPending.current = null;
              setPosition(p);
            }}
            playing={playing}
            onTogglePlay={togglePlay}
            years={years}
            year={year ?? 0}
            onYear={setYear}
          />
        )}
        {mode.kind === "mites" && fallback !== null && position === fallback && (
          <p className="mt-1 text-xs text-stone-600">{t.map.fallbackMonth(formatMonth(fallback))}</p>
        )}
        {noThreshold && <p className="mt-1 text-xs text-stone-600">{t.map.noThresholdDk}</p>}
      </div>
      {/* Between the layer selector and the attribution; the legend scrolls inside if it is too tall. */}
      <div
        ref={overlay}
        className="pointer-events-none absolute bottom-9 left-2 right-2 flex flex-col items-start justify-end sm:right-auto sm:w-80"
        style={{ top: panelHeight + 8 }}
      >
        {showInfo && (
          <div
            role="note"
            className="pointer-events-auto mb-2 flex w-full shrink-0 items-start gap-2 rounded-lg border border-honey-100 bg-honey-50/95 p-3 text-sm text-stone-800 shadow-md"
          >
            <span aria-hidden className="mt-px">ℹ</span>
            <p className="flex-1">{t.mapInfo[showInfo]}</p>
            <button
              type="button"
              aria-label={t.mapInfo.close}
              title={t.mapInfo.close}
              className="-m-1 rounded p-1 leading-none text-stone-500 hover:bg-white hover:text-stone-800"
              onClick={() => {
                closeInfo(showInfo);
                setClosedInfo((c) => ({ ...c, [showInfo]: true }));
              }}
            >
              ✕
            </button>
          </div>
        )}
        <Legend
          mode={mode.kind}
          monthView={mode.kind === "mites" && position !== NOW}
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
