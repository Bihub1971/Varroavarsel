import { useState } from "react";
import { Link } from "react-router-dom";
import { STATUS_COLORS } from "../lib/labels";
import { t } from "../i18n";
import type { CellStatus } from "../lib/types";

const ORDER: CellStatus[] = ["green", "orange", "red", "insufficient"];

type Props = { compactHint?: string; mode?: "mites" | "losses"; showReinvasion?: boolean };

export default function Legend({ compactHint, mode = "mites", showReinvasion = false }: Props) {
  const labels = mode === "losses" ? t.lossMap.statusLabels : t.status.labels;
  // Collapsed by default on phones so the map stays visible.
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 640px)").matches);
  return (
    <div className="pointer-events-auto rounded-lg bg-white/95 p-3 text-sm shadow-md">
      <button
        className="flex w-full items-center justify-between font-semibold"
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
          {mode === "mites" && showReinvasion && (
            <div className="mt-2 flex gap-2">
              <span aria-hidden className="text-base leading-none">⚠</span>
              <p className="text-xs">
                <span className="font-medium">{t.legend.reinvasion}.</span> {t.legend.reinvasionHelp}
              </p>
            </div>
          )}
          <p className="mt-2 text-xs text-stone-600">
            {mode === "losses" ? t.lossMap.summary : t.legend.summary}{" "}
            <Link to="/om" className="text-honey-700 underline">{t.common.readMore}</Link>
          </p>
          {compactHint && <p className="mt-1 text-xs text-stone-500">{compactHint}</p>}
        </>
      )}
    </div>
  );
}
