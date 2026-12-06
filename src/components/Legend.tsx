import { useState } from "react";
import { Link } from "react-router-dom";
import { STATUS_COLORS } from "../lib/labels";
import { t } from "../i18n";
import type { CellStatus } from "../lib/types";

const ORDER: CellStatus[] = ["green", "orange", "red", "insufficient"];

type Props = { compactHint?: string; mode?: "mites" | "losses"; monthView?: boolean };

export default function Legend({ compactHint, mode = "mites", monthView = false }: Props) {
  const labels = mode === "losses" ? t.lossMap.statusLabels : t.status.labels;
  // Collapsed to a button by default on narrow or low screens so the map stays visible.
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 640px) and (min-height: 600px)").matches);
  return (
    <div
      className={`pointer-events-auto max-h-full overflow-y-auto rounded-lg bg-white/95 text-sm shadow-md ${
        open ? "w-full p-3" : "px-3 py-2"
      }`}
    >
      <button
        className="flex w-full items-center justify-between gap-3 font-semibold"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        {t.legend.title} <span aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open && (
        <>
          <ul className="mt-2 space-y-1">
            {ORDER.map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-sm" style={{ background: STATUS_COLORS[s] }} />
                {labels[s]}
              </li>
            ))}
          </ul>
          {mode === "mites" && <p className="mt-2 text-xs">{t.legend.reinvasionLine}</p>}
          {mode === "mites" && <p className="mt-2 text-xs text-stone-700">{t.legend.co2}</p>}
          {mode === "mites" && (
            <p className="mt-2 text-xs text-stone-700">
              {t.treatmentFree.basis}{" "}
              <a href={t.treatmentFree.articles[0].url} target="_blank" rel="noopener noreferrer" className="text-honey-700 underline">
                {t.treatmentFree.linkShort}
              </a>
            </p>
          )}
          <p className="mt-2 text-xs text-stone-600">
            {mode === "losses" ? t.lossMap.summary : monthView ? t.timeline.monthLegend : t.legend.summary}{" "}
            <Link to="/om" className="text-honey-700 underline">{t.common.readMore}</Link>
          </p>
          {compactHint && <p className="mt-1 text-xs text-stone-500">{compactHint}</p>}
        </>
      )}
    </div>
  );
}
