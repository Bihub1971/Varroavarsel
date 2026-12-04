import { describe, expect, it } from "vitest";
import {
  cellHistory,
  completedMonths,
  currentSeasonYear,
  defaultPosition,
  monthShares,
  NOW,
  positions,
  seasonMonths,
  seasonYears,
  type HistoryRow,
} from "./history";

const NO = [5, 6, 7, 8, 9, 10];
const row = (month: string, h3_cell: string, status: HistoryRow["status"], reinvasion_flag = false): HistoryRow => ({
  month, h3_cell, status, reinvasion_flag, reporters: "3+", updated_at: month,
});

describe("season months and positions", () => {
  it("takes the months with thresholds for the country", () => {
    const th = [5, 6, 7, 8, 9, 10, 6].map((month) => ({ country: "NO", month })).concat([{ country: "DK", month: 3 }]);
    expect(seasonMonths(th, "NO")).toEqual(NO);
  });

  it("only offers whole, completed months, then now", () => {
    expect(completedMonths(2026, NO, "2026-08-31")).toEqual(["2026-05-01", "2026-06-01", "2026-07-01"]);
    expect(positions(2026, NO, "2026-09-01")).toEqual(["2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", NOW]);
    expect(positions(2026, NO, "2026-05-31")).toEqual([NOW]);
    // October completes on 1 November.
    expect(completedMonths(2026, NO, "2026-11-01").at(-1)).toBe("2026-10-01");
  });

  it("shows last year's season until a month of this year is complete", () => {
    expect(currentSeasonYear("2027-03-10", NO)).toBe(2026);
    expect(currentSeasonYear("2027-06-01", NO)).toBe(2027);
    expect(currentSeasonYear("2026-03-01", NO)).toBe(2026); // never before the first season
    expect(seasonYears("2028-07-01", NO)).toEqual([2028, 2027, 2026]);
  });

  it("starts on now in the season and on the last month outside it", () => {
    const p = positions(2026, NO, "2026-12-04");
    expect(defaultPosition(p, NO, "2026-12-04")).toBe("2026-10-01");
    expect(defaultPosition(positions(2026, NO, "2026-08-10"), NO, "2026-08-10")).toBe(NOW);
    expect(defaultPosition([NOW], NO, "2026-04-01")).toBe(NOW);
  });
});

describe("cell history", () => {
  it("marks months without enough reporters as insufficient", () => {
    const rows = [row("2026-07-01", "a", "green"), row("2026-09-01", "a", "red", true), row("2026-08-01", "b", "red")];
    expect(cellHistory(rows, "a", ["2026-07-01", "2026-08-01", "2026-09-01"])).toEqual([
      { month: "2026-07-01", status: "green", reinvasion: false },
      { month: "2026-08-01", status: "insufficient", reinvasion: false },
      { month: "2026-09-01", status: "red", reinvasion: true },
    ]);
  });
});

describe("month shares", () => {
  const rows = [
    ...["a", "b", "c"].map((c) => row("2026-08-01", c, "green")),
    row("2026-08-01", "d", "orange"),
    row("2026-08-01", "e", "red"),
    row("2026-09-01", "a", "red"),
  ];

  it("counts coloured cells per status and needs at least 5", () => {
    expect(monthShares(rows, ["2026-08-01", "2026-09-01"])).toEqual([
      { month: "2026-08-01", green: 3, orange: 1, red: 1, total: 5, enough: true },
      { month: "2026-09-01", green: 0, orange: 0, red: 1, total: 1, enough: false },
    ]);
  });

  it("can be limited to some cells (a county)", () => {
    const [aug] = monthShares(rows, ["2026-08-01"], (c) => c !== "e");
    expect(aug).toMatchObject({ green: 3, orange: 1, red: 0, total: 4, enough: false });
  });
});
