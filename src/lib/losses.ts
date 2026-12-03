import type { ColonyLoss } from "./types";

type Counts = Pick<
  ColonyLoss,
  "colonies_start" | "lost_dead_or_empty" | "lost_queen_problems" | "lost_natural_disaster" | "merged"
>;

export function totalLost(c: Counts) {
  return c.lost_dead_or_empty + c.lost_queen_problems + c.lost_natural_disaster;
}

/** Loss in percent of colonies at start (merged colonies are not losses), or null. */
export function lossPct(c: Counts): number | null {
  return c.colonies_start > 0 ? (100 * totalLost(c)) / c.colonies_start : null;
}

/** Losses and merged colonies cannot exceed the colonies at start. */
export function countsValid(c: Counts) {
  return c.colonies_start > 0 && totalLost(c) + c.merged <= c.colonies_start;
}

/**
 * Prefill for colonies at start ("from the previous report"):
 * - winter: colonies left after the autumn period (start - losses - merged), since winter starts
 *   with the number after merging;
 * - autumn (or no autumn report): the apiary's registered number of colonies.
 */
export function prefillColoniesStart(
  period: "autumn" | "winter",
  apiaryColonyCount: number | null,
  autumnReport?: Counts | null,
): number | null {
  if (period === "winter" && autumnReport) {
    const left = autumnReport.colonies_start - totalLost(autumnReport) - autumnReport.merged;
    return left > 0 ? left : null;
  }
  return apiaryColonyCount && apiaryColonyCount > 0 ? apiaryColonyCount : null;
}
