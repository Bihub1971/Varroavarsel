import { useState } from "react";
import { Link } from "react-router-dom";
import { STATUS_COLORS, STATUS_LABELS } from "../lib/labels";
import type { CellStatus } from "../lib/types";

const ORDER: CellStatus[] = ["green", "orange", "red", "insufficient"];

export default function Legend({ compactHint }: { compactHint?: string }) {
  // Collapsed by default on phones so the map stays visible.
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 640px)").matches);
  return (
    <div className="pointer-events-auto rounded-lg bg-white/95 p-3 text-sm shadow-md">
      <button
        className="flex w-full items-center justify-between font-semibold"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        Forklaring <span aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open && (
        <>
          <ul className="mt-2 space-y-1">
            {ORDER.map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-sm" style={{ background: STATUS_COLORS[s] }} />
                {STATUS_LABELS[s]}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-stone-600">
            Siste 4 uker. Hver rute er ca. 6 km på tvers og vises bare når minst 3 birøktere har meldt inn.{" "}
            <Link to="/om" className="text-honey-700 underline">Les mer</Link>
          </p>
          {compactHint && <p className="mt-1 text-xs text-stone-500">{compactHint}</p>}
        </>
      )}
    </div>
  );
}
