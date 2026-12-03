import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MlMap, MapMouseEvent, Marker } from "maplibre-gl";

const STYLE_URL =
  (import.meta.env.VITE_MAP_STYLE_URL as string | undefined) ?? "https://tiles.openfreemap.org/styles/liberty";

type Point = { lat: number; lng: number };

/** Map where the owner clicks to place an apiary. Only rendered for the signed-in owner. */
export default function PickerMap({
  value,
  others,
  onPick,
}: {
  value: Point | null;
  others: Point[];
  onPick: (p: Point) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const otherMarkers = useRef<Marker[]>([]);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      center: value ? [value.lng, value.lat] : [10.5, 63.5],
      zoom: value ? 11 : 4,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("click", (e: MapMouseEvent) => onPickRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    map.getCanvas().style.cursor = "crosshair";
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markerRef.current?.remove();
    markerRef.current = value
      ? new maplibregl.Marker({ color: "#b45309" }).setLngLat([value.lng, value.lat]).addTo(map)
      : null;
  }, [value]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    otherMarkers.current.forEach((m) => m.remove());
    otherMarkers.current = others.map((p) =>
      new maplibregl.Marker({ color: "#a8a29e", scale: 0.7 }).setLngLat([p.lng, p.lat]).addTo(map),
    );
  }, [others]);

  return <div ref={container} className="h-72 w-full overflow-hidden rounded-lg border border-stone-300 sm:h-96" />;
}
