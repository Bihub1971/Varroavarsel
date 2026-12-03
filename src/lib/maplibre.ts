// MapLibre 6 loads its worker from a separate module file. Let Vite bundle that
// worker (with its shared chunk) and tell MapLibre where it ended up.
import * as maplibregl from "maplibre-gl";
import { t } from "../i18n";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

maplibregl.setWorkerUrl(workerUrl);

export const MAP_STYLE_URL =
  (import.meta.env.VITE_MAP_STYLE_URL as string | undefined) ?? "https://tiles.openfreemap.org/styles/liberty";

export { maplibregl };

/** Shows place names in the active language where OpenStreetMap has them. */
export function applyLocalizedLabels(map: maplibregl.Map) {
  const localized = ["coalesce", ...t.meta.mapNameFields.map((f) => ["get", f])] as maplibregl.ExpressionSpecification;
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== "symbol") continue;
    const field = map.getLayoutProperty(layer.id, "text-field");
    if (field == null) continue;
    const text = JSON.stringify(field);
    if (text.includes("name")) map.setLayoutProperty(layer.id, "text-field", localized);
  }
}
