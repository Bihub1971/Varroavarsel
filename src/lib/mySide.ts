// Pure helpers for "Min side" (own data only; mirrors the database rules where noted).
import { gridDisk } from "h3-js";
import { isLargerArea, shownCellFor } from "./h3";
import type { CellStatus, CountMethod, PublicCell, Threshold } from "./types";

export type Count = { id: string; apiary_id: string; counted_on: string; method: CountMethod; value: number };
export type Treatment = {
  id: string;
  apiary_id: string;
  method: string;
  started_on: string;
  ended_on: string | null;
  product?: string | null;
};

/** Norbis interpretation of the mite drop after an oxalic acid treatment (total number of mites). */
export type TreatmentDropLevel = "low" | "medium" | "high";
export function treatmentDropLevel(total: number): TreatmentDropLevel {
  if (total < 250) return "low";
  if (total > 1000) return "high";
  return "medium";
}

const monthOf = (iso: string) => Number(iso.slice(5, 7));

export function thresholdFor(thresholds: Threshold[], country: string, method: CountMethod, date: string) {
  return thresholds.find((t) => t.country === country && t.method === method && t.month === monthOf(date));
}

/**
 * Reinvasion for one apiary, as private.apiary_reinvasion in the database: after ended_on of the
 * latest ended treatment there are >= 2 natural_drop counts, the latest at least twice the first
 * and above the green threshold for its month. (Min side does not require the latest count to be
 * within the 4-week map window; the dates are shown instead.)
 */
export function apiaryReinvasion(
  counts: Count[],
  treatments: Treatment[],
  thresholds: Threshold[],
  country: string,
  asOf: string,
): { first: Count; latest: Count; treatmentEnded: string } | null {
  const ended = treatments
    .map((t) => t.ended_on)
    .filter((d): d is string => !!d && d <= asOf)
    .sort()
    .at(-1);
  if (!ended) return null;
  const drops = counts
    .filter((c) => c.method === "natural_drop" && c.counted_on > ended && c.counted_on <= asOf)
    .sort((a, b) => a.counted_on.localeCompare(b.counted_on));
  if (drops.length < 2) return null;
  const first = drops[0];
  const latest = drops[drops.length - 1];
  const th = thresholdFor(thresholds, country, "natural_drop", latest.counted_on);
  if (!th) return null;
  if (Number(latest.value) >= 2 * Number(first.value) && Number(latest.value) > Number(th.green_below)) {
    return { first, latest, treatmentEnded: ended };
  }
  return null;
}

/** Threshold lines per calendar month between two dates (inclusive), for the chart background. */
export function monthSegments(thresholds: Threshold[], country: string, method: CountMethod, from: string, to: string) {
  const out: { from: string; to: string; green_below: number; red_above: number }[] = [];
  let y = Number(from.slice(0, 4));
  let m = monthOf(from);
  const pad = (n: number) => String(n).padStart(2, "0");
  for (;;) {
    const start = `${y}-${pad(m)}-01`;
    if (start > to) break;
    const nextY = m === 12 ? y + 1 : y;
    const nextM = m === 12 ? 1 : m + 1;
    const th = thresholds.find((t) => t.country === country && t.method === method && t.month === m);
    if (th) {
      out.push({
        from: start < from ? from : start,
        to: `${nextY}-${pad(nextM)}-01` > to ? to : `${nextY}-${pad(nextM)}-01`,
        green_below: Number(th.green_below),
        red_above: Number(th.red_above),
      });
    }
    y = nextY;
    m = nextM;
  }
  return out;
}

/**
 * Status of the own 6 km cell and its 6 neighbours. Each takes the colour of the cell it is shown in: itself,
 * or a larger pooled cell where there are few reporters (`largerArea`). Not shown: too few reporters.
 */
export function areaStatus(ownCell: string, publicCells: PublicCell[]) {
  const byId = new Map(publicCells.map((c) => [c.h3_cell, c]));
  return gridDisk(ownCell, 1).map((cell) => {
    const hit = shownCellFor(cell, byId);
    const pub = hit?.item;
    return {
      cell,
      own: cell === ownCell,
      status: (pub?.status ?? "insufficient") as CellStatus,
      reinvasion: pub?.reinvasion_flag ?? false,
      reporters: pub?.reporters,
      largerArea: hit ? isLargerArea(hit.id) : false,
    };
  });
}
