import { cellToBoundary, cellToLatLng, cellToParent, getResolution, latLngToCell, polygonToCells } from "h3-js";
import { countryFor } from "../../supabase/functions/_shared/country.ts";

// H3 resolution 6: ~36 km² per cell, ~6–7 km across.
export const H3_RESOLUTION = 6;

export function cellFor(lat: number, lng: number): string {
  return latLngToCell(lat, lng, H3_RESOLUTION);
}

/**
 * Where there are too few reporters, the public result pools a 6 km cell into its parent at resolution 5
 * (~16 km) and then 4 (~45 km). The cells a 6 km cell can be shown in, smallest first.
 */
export const SHOWN_RESOLUTIONS = [6, 5, 4] as const;

export function coveringCells(cell6: string): string[] {
  return SHOWN_RESOLUTIONS.map((r) => (r === H3_RESOLUTION ? cell6 : cellToParent(cell6, r)));
}

/** The shown cell that covers a 6 km cell (the smallest one), if any. */
export function shownCellFor<T>(cell6: string, byId: Map<string, T>): { id: string; item: T } | undefined {
  for (const id of coveringCells(cell6)) {
    const item = byId.get(id);
    if (item) return { id, item };
  }
  return undefined;
}

/** A pooled cell, larger than 6 km. */
export const isLargerArea = (cell: string) => getResolution(cell) < H3_RESOLUTION;

/** Centre of an H3 cell as [lng, lat]. */
export function cellCenter(cell: string): [number, number] {
  const [lat, lng] = cellToLatLng(cell);
  return [lng, lat];
}

/** Closed GeoJSON ring ([lng, lat]) for an H3 cell. */
export function cellRing(cell: string): [number, number][] {
  const ring = cellToBoundary(cell, true) as [number, number][];
  ring.push(ring[0]);
  return ring;
}

/** All cells covering a bounding box, or null if there would be more than maxCells. */
export function cellsInBounds(
  west: number,
  south: number,
  east: number,
  north: number,
  maxCells = 3000,
): string[] | null {
  // Rough area check before asking h3 to fill the polygon (~36 km² per cell).
  const kmPerDegLat = 111;
  const kmPerDegLng = 111 * Math.cos((((south + north) / 2) * Math.PI) / 180);
  const areaKm2 = (north - south) * kmPerDegLat * (east - west) * kmPerDegLng;
  if (areaKm2 / 36 > maxCells) return null;
  return polygonToCells(
    [
      [south, west],
      [south, east],
      [north, east],
      [north, west],
    ],
    H3_RESOLUTION,
  );
}

const onLand = new Map<string, boolean>();

/**
 * Whether a cell's centre lies in a supported country (NO/DK polygons, which include a sea buffer
 * for islands). The map draws the grey grid below the basemap's water, which hides the rest of the sea.
 */
/** Country of a cell's centre (NO, DK) or null: the same borders as save-apiary. */
export function cellCountry(cell: string): string | null {
  const [lat, lng] = cellToLatLng(cell);
  return countryFor(lat, lng);
}

export function cellOnLand(cell: string): boolean {
  let v = onLand.get(cell);
  if (v === undefined) {
    const [lat, lng] = cellToLatLng(cell);
    v = countryFor(lat, lng) !== null;
    onLand.set(cell, v);
  }
  return v;
}
