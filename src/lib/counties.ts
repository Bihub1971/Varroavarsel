// County (fylke) of a public cell, by its centre, with the bundled Kartverket polygons.
// Runs in the browser only; no positions are sent anywhere. Loaded lazily (Utvikling page).
import { inPolygon, type Ring } from "../../supabase/functions/_shared/country.ts";
import { COUNTY_POLYGONS } from "./countyPolygons";
import { cellCenter, cellRing } from "./h3";

export const COUNTY_CODES = Object.keys(COUNTY_POLYGONS).sort();

function countyAt(lng: number, lat: number): string | null {
  for (const code of COUNTY_CODES) {
    const { bbox, coordinates } = COUNTY_POLYGONS[code];
    if (lng < bbox[0] || lng > bbox[2] || lat < bbox[1] || lat > bbox[3]) continue;
    if ((coordinates as Ring[][]).some((p) => inPolygon(lng, lat, p))) return code;
  }
  return null;
}

const cache = new Map<string, string | null>();

/** County number for a cell: where its centre lies, or (coastal cells) where one of its corners lies. */
export function countyFor(cell: string): string | null {
  if (cache.has(cell)) return cache.get(cell)!;
  let code = countyAt(...cellCenter(cell));
  for (const [lng, lat] of code ? [] : cellRing(cell)) {
    code = countyAt(lng, lat);
    if (code) break;
  }
  cache.set(cell, code);
  return code;
}
