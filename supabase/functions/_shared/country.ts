// Determines which supported country a position lies in, using bundled polygons.
// Positions are never sent to an external geocoding service (privacy rule 1).
import { COUNTRY_POLYGONS } from "./countryPolygons.ts";

export const SUPPORTED_COUNTRIES = ["NO", "DK"] as const;
export type Country = (typeof SUPPORTED_COUNTRIES)[number];

export type Ring = number[][]; // [lng, lat][]

function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Polygon = [outer, ...holes] */
export function inPolygon(lng: number, lat: number, polygon: Ring[]): boolean {
  if (!inRing(lng, lat, polygon[0])) return false;
  for (let k = 1; k < polygon.length; k++) if (inRing(lng, lat, polygon[k])) return false;
  return true;
}

/** Returns the supported country containing the position, or null if outside all of them. */
export function countryFor(lat: number, lng: number): Country | null {
  for (const code of SUPPORTED_COUNTRIES) {
    const { type, coordinates, bbox } = COUNTRY_POLYGONS[code];
    const [w, s, e, n] = bbox;
    if (lng < w || lng > e || lat < s || lat > n) continue;
    const polygons = (type === "Polygon" ? [coordinates] : coordinates) as Ring[][];
    if (polygons.some((p) => inPolygon(lng, lat, p))) return code;
  }
  return null;
}
