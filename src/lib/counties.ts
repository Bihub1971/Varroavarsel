// County (Norwegian fylke) or Danish region of a public cell, by its centre, with the bundled polygons
// (Kartverket for Norway, Natural Earth for Denmark), and the country of a cell (same polygons as save-apiary).
// Runs in the browser only; no positions are sent anywhere. Loaded lazily (Utvikling page).
import { countryFor, inPolygon, type Country, type Ring } from "../../supabase/functions/_shared/country.ts";
import { COUNTY_POLYGONS } from "./countyPolygons";
import { REGION_POLYGONS } from "./regionPolygons";
import { cellCenter, cellRing } from "./h3";

/** Norwegian counties (2024), by county number. */
export const COUNTY_CODES = Object.keys(COUNTY_POLYGONS).sort();
/** Danish regions, by ISO 3166-2 code (DK-81 ... DK-85). */
export const REGION_CODES = Object.keys(REGION_POLYGONS).sort();
/** The areas the Utvikling page offers per country. */
export const AREA_CODES: Record<Country, string[]> = { NO: COUNTY_CODES, DK: REGION_CODES };

const POLYGONS = { ...COUNTY_POLYGONS, ...REGION_POLYGONS };
const ALL_CODES = [...COUNTY_CODES, ...REGION_CODES];

/** Country of a cell's centre (null at sea outside the buffered borders). */
export function countryOfCell(cell: string): Country | null {
  const [lng, lat] = cellCenter(cell);
  return countryFor(lat, lng);
}

function countyAt(lng: number, lat: number): string | null {
  for (const code of ALL_CODES) {
    const { bbox, coordinates } = POLYGONS[code];
    if (lng < bbox[0] || lng > bbox[2] || lat < bbox[1] || lat > bbox[3]) continue;
    if ((coordinates as Ring[][]).some((p) => inPolygon(lng, lat, p))) return code;
  }
  return null;
}

const cache = new Map<string, string | null>();

/** County number or region code for a cell: where its centre lies, or (coastal cells) where one of its corners lies. */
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
