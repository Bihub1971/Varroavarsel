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

/**
 * Interpretation of the total mite drop after a treatment. Text only, never part of the map colours.
 * - Norway (Norbis, after oxalic acid): below 250 low, 250-1000 moderate, above 1000 high.
 * - Denmark (Danmarks Biavlerforening, varroa.dk, 2026): in December (oxalic acid) below 200 low, 200 or
 *   more high; during the summer treatment (June-September) above 1000 high, below that the source gives
 *   no limit ("noLimit"); other months no interpretation (null).
 */
export type TreatmentDropLevel = "low" | "medium" | "high" | "highSummer" | "noLimit";
export function treatmentDropLevel(total: number, country: string = "NO", date = ""): TreatmentDropLevel | null {
  if (country === "DK") {
    const m = monthOf(date);
    if (m === 12) return total < 200 ? "low" : "high";
    if (m >= 6 && m <= 9) return total > 1000 ? "highSummer" : "noLimit";
    return null;
  }
  if (total < 250) return "low";
  if (total > 1000) return "high";
  return "medium";
}

const monthOf = (iso: string) => Number(iso.slice(5, 7));

/** ISO 8601 week number of a date (yyyy-mm-dd), as extract(week from ...) in Postgres. */
export function isoWeek(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * 864e5);
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return 1 + Math.floor((thursday.getTime() - jan1) / (7 * 864e5));
}

/** Whether a threshold row applies to a date (month, and ISO week if the row has one). Same as private.threshold_for. */
export const appliesOn = (t: Threshold, date: string) =>
  t.month === monthOf(date) && (t.week_from == null || (isoWeek(date) >= t.week_from && isoWeek(date) <= (t.week_to ?? 53)));

/**
 * Whether any threshold of the country applies to some day in [from, to] (inclusive). Used to say "no Danish
 * threshold for this period" on the map when the selected period has none.
 */
export function hasThresholdBetween(thresholds: Threshold[], country: string, from: string, to: string) {
  const rows = thresholds.filter((t) => t.country === country);
  for (let d = Date.parse(`${from}T12:00:00Z`); new Date(d).toISOString().slice(0, 10) <= to; d += 864e5) {
    const day = new Date(d).toISOString().slice(0, 10);
    if (rows.some((t) => appliesOn(t, day))) return true;
  }
  return false;
}

export function thresholdFor(thresholds: Threshold[], country: string, method: CountMethod, date: string) {
  return thresholds.find((t) => t.country === country && t.method === method && appliesOn(t, date));
}

/** Status of one value against a threshold, as private.severity (equal limits: no moderate band). */
export function severity(value: number, t: { green_below: number; red_above: number }): "green" | "orange" | "red" {
  if (value < Number(t.green_below)) return "green";
  if (value > Number(t.red_above) || Number(t.green_below) === Number(t.red_above)) return "red";
  return "orange";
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

/**
 * Threshold lines per calendar month between two dates (inclusive), for the chart background. A threshold
 * limited to ISO weeks covers only those days of the month.
 */
export function monthSegments(thresholds: Threshold[], country: string, method: CountMethod, from: string, to: string) {
  const out: { from: string; to: string; green_below: number; red_above: number }[] = [];
  let y = Number(from.slice(0, 4));
  let m = monthOf(from);
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  for (;;) {
    const start = `${y}-${pad(m)}-01`;
    if (start > to) break;
    const nextY = m === 12 ? y + 1 : y;
    const nextM = m === 12 ? 1 : m + 1;
    const end = `${nextY}-${pad(nextM)}-01`;
    const th = thresholds.find((t) => t.country === country && t.method === method && t.month === m);
    if (th) {
      let a = start;
      let b = end;
      if (th.week_from != null) {
        // Days of the month inside the week range (end exclusive).
        const days: string[] = [];
        for (let d = Date.parse(`${start}T12:00:00Z`); day(d) < end; d += 864e5) if (appliesOn(th, day(d))) days.push(day(d));
        if (!days.length) {
          y = nextY;
          m = nextM;
          continue;
        }
        a = days[0];
        b = day(Date.parse(`${days[days.length - 1]}T12:00:00Z`) + 864e5);
      }
      if (b > from && a <= to) {
        out.push({
          from: a < from ? from : a,
          to: b > to ? to : b,
          green_below: Number(th.green_below),
          red_above: Number(th.red_above),
        });
      }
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
