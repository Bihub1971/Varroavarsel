// Treatment-free definition (same rule as private.treated_within_year in the database): no treatment with
// organic acids, thymol or other varroa agents in the last 12 months. Brood break and drone brood removal
// are biotechnical measures, not treatments.
import type { TreatmentMethod } from "./types";

export const BIOTECHNICAL: TreatmentMethod[] = ["brood_break", "drone_brood_removal"];

export const isTreatment = (method: string) => !BIOTECHNICAL.includes(method as TreatmentMethod);

export type TreatmentRef = { apiary_id: string; method: string; started_on: string; ended_on: string | null };

/** The same calendar date 12 months earlier (29 February -> 28 February, as in Postgres). */
export function yearBefore(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y - 1, m, 0)).getUTCDate();
  return `${y - 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** Latest treatment of the apiary that breaks "treatment-free" on this date, or null. */
export function breakingTreatment(treatments: TreatmentRef[], apiaryId: string, onDate: string): TreatmentRef | null {
  const from = yearBefore(onDate);
  const hits = treatments.filter(
    (t) => t.apiary_id === apiaryId && isTreatment(t.method) && t.started_on <= onDate && (t.ended_on ?? t.started_on) > from,
  );
  return hits.sort((a, b) => b.started_on.localeCompare(a.started_on))[0] ?? null;
}
