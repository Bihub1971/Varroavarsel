import { cellToBoundary, cellToLatLng, latLngToCell, polygonToCells } from "h3-js";

// H3 resolution 6: ~36 km² per cell, ~6–7 km across.
export const H3_RESOLUTION = 6;

export function cellFor(lat: number, lng: number): string {
  return latLngToCell(lat, lng, H3_RESOLUTION);
}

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
