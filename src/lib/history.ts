// Development over time: helpers for the timeline on the map, the month strip and the share charts.
// All input comes from public_cell_status_history (public aggregates only).
import { coveringCells, shownCellFor } from "./h3";
import type { CellStatus, PublicCell } from "./types";

export type HistoryRow = PublicCell & { month: string }; // month = first day, "YYYY-MM-01"
export const NOW = "now";
export type Position = typeof NOW | string;

/** A month-chart (or county) is only shown with at least this many coloured cells. */
export const MIN_SHARE_CELLS = 5;
/** First season with data (the service started in 2026; the database rejects earlier years). */
export const FIRST_SEASON = 2026;

const pad = (n: number) => String(n).padStart(2, "0");
export const monthStart = (year: number, month: number) => `${year}-${pad(month)}-01`;
/** First day of the following month: a month is complete when this is <= today. */
const nextMonthStart = (year: number, month: number) =>
  month === 12 ? monthStart(year + 1, 1) : monthStart(year, month + 1);

/** Season months for a country = months with thresholds (sorted, unique). */
export function seasonMonths(thresholds: { country: string; month: number }[], country: string): number[] {
  return [...new Set(thresholds.filter((t) => t.country === country).map((t) => t.month))].sort((a, b) => a - b);
}

/** Completed season months of a year, as "YYYY-MM-01". */
export function completedMonths(year: number, months: number[], today: string): string[] {
  return months.filter((m) => nextMonthStart(year, m) <= today).map((m) => monthStart(year, m));
}

/** The season to show: this year once a season month is complete, else last year. */
export function currentSeasonYear(today: string, months: number[]): number {
  const year = Number(today.slice(0, 4));
  return completedMonths(year, months, today).length > 0 || year <= FIRST_SEASON ? year : year - 1;
}

export function seasonYears(today: string, months: number[]): number[] {
  const last = currentSeasonYear(today, months);
  const years: number[] = [];
  for (let y = last; y >= FIRST_SEASON; y--) years.push(y);
  return years;
}

/** Slider positions: completed months of the season, then "now" (live 4-week map). */
export function positions(year: number, months: number[], today: string): Position[] {
  return [...completedMonths(year, months, today), NOW];
}

/** "Now" during the season (or before any month is complete), otherwise the latest completed month. */
export function defaultPosition(pos: Position[], months: number[], today: string): Position {
  const inSeason = months.includes(Number(today.slice(5, 7)));
  const months_ = pos.filter((p) => p !== NOW);
  return inSeason || months_.length === 0 ? NOW : months_[months_.length - 1];
}

/**
 * When the map opens on an empty default position ("now" without fresh counts, or an empty last month), the
 * latest completed month that has coloured cells, so the map does not open empty. null: keep the default
 * (it has cells, there is no month with cells, or the data are not loaded yet).
 */
export function fallbackMonth(
  defaultPos: Position,
  nowCells: number | null,
  rows: HistoryRow[] | null,
  months: string[],
): string | null {
  if (rows === null) return null;
  if (defaultPos === NOW ? nowCells !== 0 : rows.some((r) => r.month === defaultPos)) return null;
  // Only months on the timeline (the server's list can differ, e.g. around the turn of a month).
  const latest = rows.reduce<string | null>(
    (m, r) => (months.includes(r.month) && (m === null || r.month > m) ? r.month : m),
    null,
  );
  return latest !== null && latest !== defaultPos ? latest : null;
}

export function cellsForMonth(rows: HistoryRow[], month: string): PublicCell[] {
  return rows.filter((r) => r.month === month);
}

export type MonthStatus = { month: string; status: CellStatus; reinvasion: boolean };

/**
 * Status per month for the place of one 6 km cell; months without enough reporters are "insufficient".
 * Each month uses the cell the place is shown in that month (6 km, or a larger pooled cell).
 */
export function cellHistory(rows: HistoryRow[], cell6: string, months: string[]): MonthStatus[] {
  const ids = new Set(coveringCells(cell6));
  const byMonth = new Map<string, Map<string, HistoryRow>>();
  for (const r of rows) {
    if (!ids.has(r.h3_cell)) continue;
    const m = byMonth.get(r.month) ?? new Map<string, HistoryRow>();
    m.set(r.h3_cell, r);
    byMonth.set(r.month, m);
  }
  return months.map((month) => {
    const r = shownCellFor(cell6, byMonth.get(month) ?? new Map<string, HistoryRow>())?.item;
    return { month, status: r ? r.status : "insufficient", reinvasion: !!r?.reinvasion_flag };
  });
}

export type MonthShares = { month: string; green: number; orange: number; red: number; total: number; enough: boolean };

/** Number of green/orange/red cells per month (optionally only cells matching `include`). */
export function monthShares(rows: HistoryRow[], months: string[], include: (cell: string) => boolean = () => true): MonthShares[] {
  return months.map((month) => {
    const s = { month, green: 0, orange: 0, red: 0, total: 0, enough: false };
    for (const r of rows) {
      if (r.month !== month || !include(r.h3_cell)) continue;
      s[r.status]++;
      s.total++;
    }
    s.enough = s.total >= MIN_SHARE_CELLS;
    return s;
  });
}
