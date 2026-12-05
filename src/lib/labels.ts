import { t } from "../i18n";
import type { CellStatus, CountMethod, Threshold } from "./types";

export const PRIVACY_POLICY_VERSION = "2026-12-05";
/**
 * Versions whose consent still holds. A newer version that only adds information (announced with a short
 * notice after login, see PolicyNotice) is appended here instead of asking everyone to consent again.
 */
export const ACCEPTED_CONSENT_VERSIONS = ["2026-12-03.2", "2026-12-04", "2026-12-04.2", PRIVACY_POLICY_VERSION];

// Checked for colour vision deficiency (dataviz validator: all pairs ΔE >= 10.7 deutan/protan,
// lightness band and chroma pass). Status is always also given in text (legend, popups).
export const STATUS_COLORS: Record<CellStatus, string> = {
  green: "#00866a",
  orange: "#f0a000",
  red: "#d42a1e",
  insufficient: "#9ca3af",
};

/** Input constraints per count method (text lives in i18n). */
export const COUNT_METHOD_INPUT: Record<CountMethod, { max?: number; step: string }> = {
  natural_drop: { step: "0.1" },
  alcohol_wash: { max: 100, step: "0.1" },
  sugar_roll: { max: 100, step: "0.1" },
  treatment_drop: { step: "1" },
};

/** Groups consecutive months with identical limits, e.g. "juni–juli: under 2 / over 5". */
export function summarizeThresholds(rows: Threshold[]) {
  const byMethod = new Map<string, Threshold[]>();
  for (const r of rows) {
    const list = byMethod.get(r.method) ?? [];
    list.push(r);
    byMethod.set(r.method, list);
  }
  const monthName = (m: number) => t.months[m - 1];
  const out: { method: Threshold["method"]; months: string; green_below: number; red_above: number }[] = [];
  for (const [method, list] of byMethod) {
    list.sort((a, b) => a.month - b.month);
    let start = list[0];
    let prev = list[0];
    const flush = (end: Threshold) =>
      out.push({
        method: method as Threshold["method"],
        months: start.month === end.month ? monthName(start.month) : `${monthName(start.month)}–${monthName(end.month)}`,
        green_below: Number(start.green_below),
        red_above: Number(start.red_above),
      });
    for (const r of list.slice(1)) {
      const same =
        r.month === prev.month + 1 &&
        Number(r.green_below) === Number(start.green_below) &&
        Number(r.red_above) === Number(start.red_above);
      if (!same) {
        flush(prev);
        start = r;
      }
      prev = r;
    }
    flush(prev);
  }
  return out;
}

export function formatDate(iso: string) {
  return new Date(iso + (iso.length === 10 ? "T12:00:00" : "")).toLocaleDateString(t.meta.locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** "august 2026" */
export function formatMonth(iso: string) {
  return new Date(iso.slice(0, 7) + "-15T12:00:00").toLocaleDateString(t.meta.locale, { month: "long", year: "numeric" });
}

/** "aug." */
export function formatMonthShort(iso: string) {
  return new Date(iso.slice(0, 7) + "-15T12:00:00").toLocaleDateString(t.meta.locale, { month: "short" });
}

export function formatNumber(n: number) {
  return n.toLocaleString(t.meta.locale);
}

export function todayIso() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
