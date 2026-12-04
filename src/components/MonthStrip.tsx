import { formatMonth, formatMonthShort, STATUS_COLORS } from "../lib/labels";
import type { MonthStatus } from "../lib/history";
import { t } from "../i18n";

/** One square per month in the status colour, with the month below. Identity never by colour alone:
 *  every square has a text label (title + screen-reader text). */
export default function MonthStrip({ items, current }: { items: MonthStatus[]; current?: string }) {
  if (items.length === 0) return <p className="text-xs text-stone-600">{t.timeline.historyEmpty}</p>;
  return (
    <ol className="flex flex-wrap gap-1.5">
      {items.map((m) => {
        const label = `${formatMonth(m.month)}: ${t.status.labels[m.status]}${m.reinvasion ? `, ${t.legend.reinvasion.toLowerCase()}` : ""}`;
        return (
          <li key={m.month} className="flex w-9 flex-col items-center gap-0.5" title={label}>
            <span
              className={`relative flex h-6 w-8 items-center justify-center rounded text-xs ${
                m.month === current ? "ring-2 ring-stone-900 ring-offset-1" : ""
              }`}
              style={{ background: STATUS_COLORS[m.status], border: "1px solid rgba(28,25,23,0.6)" }}
            >
              {m.reinvasion && <span aria-hidden>⚠</span>}
            </span>
            <span aria-hidden className="text-[11px] text-stone-600">{formatMonthShort(m.month)}</span>
            <span className="sr-only">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
