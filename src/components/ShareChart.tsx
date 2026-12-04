import { useEffect, useRef, useState } from "react";
import { formatMonth, formatMonthShort, formatNumber, STATUS_COLORS } from "../lib/labels";
import type { MonthShares } from "../lib/history";
import { t } from "../i18n";

// 100 % stacked bars: share of red / orange / green cells per month (red anchored at the baseline so
// the share that matters most is easiest to compare). Months with too few coloured cells get an empty
// dashed bar and "for lite data". Hover/focus tooltip per bar; the same numbers as a table below.

const ORDER = ["red", "orange", "green"] as const; // bottom to top
const H = 200;
const M = { top: 10, right: 8, bottom: 40, left: 40 };
const GAP = 2; // surface gap between stacked segments

const pct = (n: number, total: number) => formatNumber(Math.round((100 * n) / total));

/** Rect with rounded top corners only (data end), square at the baseline. */
function topRounded(x: number, y: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export default function ShareChart({ data, place }: { data: MonthShares[]; place: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(560);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(260, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const band = plotW / Math.max(data.length, 1);
  const barW = Math.min(44, band * 0.62);
  const y = (share: number) => M.top + (1 - share) * plotH;
  const labels = { red: t.status.labels.red, orange: t.status.labels.orange, green: t.status.labels.green };

  return (
    <figure className="rounded-lg border border-stone-200 bg-white p-3">
      <figcaption className="sr-only">{t.development.chartLabel(place)}</figcaption>
      {/* Legend: always present (3 series), in stack order top to bottom. */}
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-700">
        {[...ORDER].reverse().map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: STATUS_COLORS[s] }} />
            {labels[s]}
          </li>
        ))}
      </ul>
      <div ref={box} className="relative">
        <svg width={W} height={H} role="img" aria-label={t.development.chartLabel(place)} className="block">
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} stroke="#e7e5e4" strokeWidth={1} />
              <text x={M.left - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#78716c">
                {`${v * 100} %`}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = M.left + band * (i + 0.5);
            const x = cx - barW / 2;
            let acc = 0;
            const segments = d.enough
              ? ORDER.filter((s) => d[s] > 0).map((s, k, arr) => {
                  const y0 = y(acc / d.total);
                  acc += d[s];
                  const y1 = y(acc / d.total);
                  const top = k === arr.length - 1;
                  const h = Math.max(0, y0 - y1 - (top ? 0 : GAP));
                  return top ? (
                    <path key={s} d={topRounded(x, y1, barW, h)} fill={STATUS_COLORS[s]} />
                  ) : (
                    <rect key={s} x={x} y={y0 - h} width={barW} height={h} fill={STATUS_COLORS[s]} />
                  );
                })
              : null;
            return (
              <g
                key={d.month}
                tabIndex={0}
                role="img"
                aria-label={
                  d.enough
                    ? `${formatMonth(d.month)}: ` +
                      [...ORDER].reverse().map((s) => t.development.tooltip(labels[s], pct(d[s], d.total), d[s])).join(", ")
                    : `${formatMonth(d.month)}: ${t.development.tooLittle}`
                }
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="outline-none"
              >
                {/* Hit target: the whole band, larger than the bar. */}
                <rect x={M.left + band * i} y={M.top} width={band} height={plotH} fill={hover === i ? "#f5f5f4" : "transparent"} />
                {segments ?? (
                  <rect
                    x={x + 0.5}
                    y={M.top + 0.5}
                    width={barW - 1}
                    height={plotH - 1}
                    rx={4}
                    fill="none"
                    stroke="#d6d3d1"
                    strokeDasharray="3 3"
                  />
                )}
                <text x={cx} y={H - M.bottom + 15} textAnchor="middle" fontSize={11} fill="#44403c">
                  {formatMonthShort(d.month)}
                </text>
                <text x={cx} y={H - M.bottom + 29} textAnchor="middle" fontSize={10} fill="#78716c">
                  {d.enough ? d.total : "–"}
                </text>
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-max max-w-[220px] rounded border border-stone-200 bg-white px-2 py-1.5 text-xs shadow"
            style={(() => {
              const cx = M.left + band * (hover + 0.5);
              return cx > W / 2 ? { right: W - cx + 8 } : { left: cx + 8 };
            })()}
          >
            <p className="font-semibold">{formatMonth(data[hover].month)}</p>
            {data[hover].enough ? (
              <>
                {[...ORDER].reverse().map((s) => (
                  <p key={s} className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLORS[s] }} />
                    {t.development.tooltip(labels[s], pct(data[hover][s], data[hover].total), data[hover][s])}
                  </p>
                ))}
                <p className="text-stone-500">{t.development.cells(data[hover].total)}</p>
              </>
            ) : (
              <p className="text-stone-600">{t.development.tooLittle}</p>
            )}
          </div>
        )}
      </div>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-stone-700">{t.development.tableTitle}</summary>
        <table className="mt-1 w-full text-left">
          <thead className="text-stone-600">
            <tr>
              <th className="py-1 pr-2 font-medium">{t.development.month}</th>
              {[...ORDER].reverse().map((s) => (
                <th key={s} className="py-1 pr-2 font-medium">{labels[s]}</th>
              ))}
              <th className="py-1 font-medium">{t.development.cellsHeader}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month} className="border-t border-stone-100">
                <td className="py-1 pr-2">{formatMonth(d.month)}</td>
                {d.enough ? (
                  [...ORDER].reverse().map((s) => (
                    <td key={s} className="py-1 pr-2">{t.development.share(pct(d[s], d.total), d[s])}</td>
                  ))
                ) : (
                  <td className="py-1 pr-2 text-stone-500" colSpan={3}>{t.development.tooLittle}</td>
                )}
                <td className="py-1">{d.enough ? d.total : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
