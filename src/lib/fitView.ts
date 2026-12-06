// Map view when the map opens on the latest month with data (fallback): fit all coloured cells, clear of the
// panels on top of the map. Pure functions, so they can be tested without a browser.
import { cellRing } from "./h3";

export type Bounds = [[number, number], [number, number]]; // [[west, south], [east, north]]
export type Padding = { top: number; bottom: number; left: number; right: number };

/** Closest zoom when fitting: about a county, so a single cell never fills the screen. */
export const FIT_MAX_ZOOM = 7;
/** Space around the cells, in pixels. */
export const FIT_MARGIN = 40;
/** Width (px) from which the legend and info box sit in a column on the left (Tailwind sm). */
export const WIDE_FROM = 640;
/** The map area that must stay free for the cells, at least (px). */
const MIN_FREE = 120;

/** Bounding box of the cells' outlines, or null without cells. */
export function cellsBounds(cells: string[]): Bounds | null {
  if (cells.length === 0) return null;
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of cells) {
    for (const [lng, lat] of cellRing(c)) {
      w = Math.min(w, lng);
      e = Math.max(e, lng);
      s = Math.min(s, lat);
      n = Math.max(n, lat);
    }
  }
  return [
    [w, s],
    [e, n],
  ];
}

/**
 * Padding for fitBounds, given the map size and what covers it (px from the map's top-left corner):
 *   panelBottom: lower edge of the layer/timeline panel (top left);
 *   overlayTop: upper edge of the info box + legend stack (bottom, full width on narrow screens);
 *   overlayRight: right edge of that stack (a column on the left on wide screens).
 * If the panels leave too little room, the padding shrinks so the free area is at least MIN_FREE.
 */
export function fitPadding(o: { width: number; height: number; panelBottom: number; overlayTop: number; overlayRight: number }): Padding {
  const wide = o.width >= WIDE_FROM;
  const p: Padding = wide
    ? { top: FIT_MARGIN, bottom: FIT_MARGIN, left: o.overlayRight + FIT_MARGIN, right: FIT_MARGIN + 40 } // zoom buttons
    : { top: o.panelBottom + FIT_MARGIN / 2, bottom: o.height - o.overlayTop + FIT_MARGIN / 2, left: FIT_MARGIN / 2, right: FIT_MARGIN / 2 };
  const shrink = (a: keyof Padding, b: keyof Padding, size: number) => {
    const over = p[a] + p[b] - (size - MIN_FREE);
    if (over > 0) {
      const f = Math.max(0, (size - MIN_FREE) / (p[a] + p[b]));
      p[a] = Math.floor(p[a] * f);
      p[b] = Math.floor(p[b] * f);
    }
  };
  shrink("top", "bottom", o.height);
  shrink("left", "right", o.width);
  return p;
}
