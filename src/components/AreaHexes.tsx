import { cellToBoundary } from "h3-js";
import { STATUS_COLORS } from "../lib/labels";
import type { CellStatus } from "../lib/types";
import { t } from "../i18n";

type Cell = { cell: string; own: boolean; status: CellStatus; reinvasion: boolean };

/** Own cell and its neighbours as a small hexagon cluster (no basemap, no position shown to others). */
export default function AreaHexes({ cells }: { cells: Cell[] }) {
  const rings = cells.map((c) => cellToBoundary(c.cell)); // [lat, lng]
  const all = rings.flat();
  const lat0 = all.reduce((a, p) => a + p[0], 0) / all.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = all.map((p) => p[1] * k);
  const ys = all.map((p) => -p[0]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
  const S = 150;
  const pad = 6;
  const proj = ([lat, lng]: number[]) =>
    [pad + ((lng * k - minX) / span) * (S - 2 * pad), pad + ((-lat - minY) / span) * (S - 2 * pad)] as const;
  const order = cells.map((c, i) => ({ c, i })).sort((a, b) => Number(a.c.own) - Number(b.c.own)); // own on top
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="h-36 w-36 shrink-0" role="img" aria-label={t.mySide.area.help}>
      {order.map(({ c, i }) => {
        const pts = rings[i].map(proj);
        const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
        const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
        return (
          <g key={c.cell}>
            <polygon
              points={pts.map((p) => p.join(",")).join(" ")}
              fill={STATUS_COLORS[c.status]}
              fillOpacity={c.status === "insufficient" ? 0.35 : 0.85}
              stroke={c.own ? "#1c1917" : "#ffffff"}
              strokeWidth={c.own ? 3 : 2}
              strokeLinejoin="round"
            >
              <title>{`${c.own ? t.mySide.area.own : t.mySide.area.neighbours}: ${t.status.labels[c.status]}`}</title>
            </polygon>
            {c.reinvasion && (
              <text x={cx} y={cy + 5} textAnchor="middle" fontSize="15" fontWeight="bold" fill="#1c1917">
                {"⚠"}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
