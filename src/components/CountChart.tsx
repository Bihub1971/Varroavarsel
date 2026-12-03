import { useEffect, useId, useMemo, useRef, useState } from "react";
import { STATUS_COLORS } from "../lib/labels";
import { t } from "../i18n";

// Hand-rolled SVG chart: one series (one unit, one y-axis), threshold zones per month as
// background, treatment periods hatched, crosshair tooltip on hover/touch.

export type ChartPoint = { date: string; value: number };
export type ChartZone = { from: string; to: string; green_below: number; red_above: number };
export type ChartTreatment = { from: string; to: string | null; label: string };

type Props = {
  title: string;
  unit: string;
  points: ChartPoint[];
  zones: ChartZone[];
  treatments: ChartTreatment[];
  /** Right edge for ongoing treatments and the x range. */
  today: string;
};

const H = 220;
const M = { top: 14, right: 12, bottom: 26, left: 36 };
const DAY = 86_400_000;
const ms = (iso: string) => new Date(iso + "T12:00:00Z").getTime();

/** Round step so that max is covered by at most 4 steps (0.25, 0.5, 1, 2, 2.5, 5, 10 …). */
function niceStep(max: number) {
  const raw = Math.max(max, 0.5) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const f of [1, 2, 2.5, 5, 10]) if (f * p >= raw) return f * p;
  return 10 * p;
}

export default function CountChart({ title, unit, points, zones, treatments, today }: Props) {
  const hatchId = useId();
  const [hover, setHover] = useState<number | null>(null);
  // Draw in CSS pixels so text stays readable on narrow screens.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    const dates = [...points.map((p) => p.date), ...treatments.map((tr) => tr.from)];
    const lastDate = points.length ? points[points.length - 1].date : today;
    let x0 = Math.min(...dates.map(ms)) - 5 * DAY;
    let x1 = Math.max(ms(lastDate), ...treatments.map((tr) => ms(tr.to ?? lastDate))) + 5 * DAY;
    if (x1 - x0 < 30 * DAY) {
      const mid = (x0 + x1) / 2;
      x0 = mid - 15 * DAY;
      x1 = mid + 15 * DAY;
    }
    const visibleZones = zones.filter((z) => ms(z.to) > x0 && ms(z.from) < x1);
    // Scale to the points and the zones of the months that have points (not a sliver at the edge).
    const pFrom = points.length ? points[0].date : today;
    const pTo = points.length ? points[points.length - 1].date : today;
    const zonesWithPoints = visibleZones.filter((z) => z.to > pFrom && z.from <= pTo);
    const maxValue = Math.max(...points.map((p) => p.value), ...zonesWithPoints.map((z) => z.red_above * 1.25), 0);
    const step = niceStep(maxValue);
    const y1 = Math.ceil(Math.max(maxValue, 0.5) / step) * step;
    const x = (iso: string) => M.left + ((ms(iso) - x0) / (x1 - x0)) * (W - M.left - M.right);
    const xClamp = (iso: string) => Math.min(Math.max(x(iso), M.left), W - M.right);
    const y = (v: number) => M.top + (1 - Math.min(v, y1) / y1) * (H - M.top - M.bottom);
    // Month ticks
    const ticks: { x: number; label: string }[] = [];
    const d = new Date(x0);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    while (d.getTime() < x1) {
      const iso = d.toISOString().slice(0, 10);
      ticks.push({ x: x(iso), label: d.toLocaleDateString(t.meta.locale, { month: "short", timeZone: "UTC" }) });
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    const yTicks = Array.from({ length: Math.round(y1 / step) + 1 }, (_, i) => i * step);
    return { x, xClamp, y, y1, ticks, yTicks, visibleZones };
  }, [points, zones, treatments, today, W]);

  const { x, xClamp, y, ticks, yTicks, visibleZones } = geo;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const fmt = (v: number) => v.toLocaleString(t.meta.locale, { maximumFractionDigits: 1 });
  const dateFmt = (iso: string) =>
    new Date(iso + "T12:00:00").toLocaleDateString(t.meta.locale, { day: "numeric", month: "short" });

  // Nearest point to the pointer (hit area: whole plot).
  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const svg = e.currentTarget.ownerSVGElement!;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = -1;
    let bestDist = Infinity;
    points.forEach((p, i) => {
      const dist = Math.abs(x(p.date) - px);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    setHover(best >= 0 && bestDist < 40 ? best : null);
  }

  const hp = hover != null ? points[hover] : null;

  return (
    <figure className="rounded-lg border border-stone-200 bg-white p-3">
      <figcaption className="mb-1 text-sm font-semibold">{title}</figcaption>
      <div className="relative" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label={t.mySide.chart.ariaLabel(title)}>
          <defs>
            <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="#57534e" strokeWidth="1.2" strokeOpacity="0.35" />
            </pattern>
          </defs>

          {/* Threshold zones per month */}
          {visibleZones.map((z) => {
            const xa = xClamp(z.from);
            const xb = xClamp(z.to);
            const w = Math.max(0, xb - xa);
            const yg = y(z.green_below);
            const yr = y(z.red_above);
            return (
              <g key={z.from}>
                <rect x={xa} y={yg} width={w} height={y(0) - yg} fill={STATUS_COLORS.green} fillOpacity={0.13} />
                <rect x={xa} y={yr} width={w} height={yg - yr} fill={STATUS_COLORS.orange} fillOpacity={0.13} />
                <rect x={xa} y={M.top} width={w} height={Math.max(0, yr - M.top)} fill={STATUS_COLORS.red} fillOpacity={0.11} />
              </g>
            );
          })}

          {/* Gridlines and y axis labels */}
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} stroke="#e7e5e4" strokeWidth="1" />
              <text x={M.left - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#78716c">
                {fmt(v)}
              </text>
            </g>
          ))}
          {ticks.map((tk) => (
            <text key={tk.x} x={tk.x} y={H - 8} textAnchor="middle" fontSize="11" fill="#78716c">
              {tk.label}
            </text>
          ))}

          {/* Treatments */}
          {treatments.map((tr) => {
            const xa = xClamp(tr.from);
            const xb = xClamp(tr.to ?? today);
            return (
              <g key={tr.from}>
                <rect x={xa} y={M.top} width={Math.max(2, xb - xa)} height={H - M.top - M.bottom} fill={`url(#${hatchId})`} />
                <text x={xa + 3} y={M.top + 11} fontSize="10" fill="#44403c">
                  {tr.label}
                </text>
              </g>
            );
          })}

          {/* Series */}
          <path d={path} fill="none" stroke="#292524" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <circle
              key={p.date + i}
              cx={x(p.date)}
              cy={y(p.value)}
              r={hover === i ? 5.5 : 4}
              fill="#292524"
              stroke="#ffffff"
              strokeWidth="2"
            />
          ))}
          {hp && <line x1={x(hp.date)} x2={x(hp.date)} y1={M.top} y2={H - M.bottom} stroke="#a8a29e" strokeDasharray="3 3" />}

          <rect
            x={M.left}
            y={M.top}
            width={W - M.left - M.right}
            height={H - M.top - M.bottom}
            fill="transparent"
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {hp && (
          <div
            className={`pointer-events-none absolute whitespace-nowrap rounded bg-stone-800 px-2 py-1 text-xs text-white shadow ${
              x(hp.date) > W * 0.7 ? "-translate-x-full" : x(hp.date) < W * 0.3 ? "" : "-translate-x-1/2"
            }`}
            style={{ left: x(hp.date), top: 0 }}
          >
            {t.mySide.chart.tooltip(dateFmt(hp.date), fmt(hp.value), unit)}
          </div>
        )}
      </div>
    </figure>
  );
}
