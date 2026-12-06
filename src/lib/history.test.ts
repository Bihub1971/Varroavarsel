import { describe, expect, it } from "vitest";
import { cellToParent, gridDisk, latLngToCell } from "h3-js";
import {
  cellHistory,
  completedMonths,
  currentSeasonYear,
  defaultPosition,
  fallbackMonth,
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
  // A 6 km cell, a neighbour and the larger cells it can be pooled into.
  const a = latLngToCell(69.9, 25.0, 6);
  const b = gridDisk(a, 1).find((c) => c !== a)!;
  const a5 = cellToParent(a, 5);
  const a4 = cellToParent(a, 4);

  it("marks months without enough reporters as insufficient", () => {
    const rows = [row("2026-07-01", a, "green"), row("2026-09-01", a, "red", true), row("2026-08-01", b, "red")];
    expect(cellHistory(rows, a, ["2026-07-01", "2026-08-01", "2026-09-01"])).toEqual([
      { month: "2026-07-01", status: "green", reinvasion: false },
      { month: "2026-08-01", status: "insufficient", reinvasion: false },
      { month: "2026-09-01", status: "red", reinvasion: true },
    ]);
  });

  it("follows the place into larger pooled cells, smallest first", () => {
    const rows = [
      row("2026-06-01", a5, "orange"), // only the ~16 km cell
      row("2026-07-01", a4, "red"), // only the ~45 km cell
      row("2026-08-01", a, "green"), // own cell shown ...
      row("2026-08-01", a4, "red"), // ... the larger one does not count for it
    ];
    expect(cellHistory(rows, a, ["2026-06-01", "2026-07-01", "2026-08-01"]).map((m) => m.status)).toEqual([
      "orange",
      "red",
      "green",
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

describe("fallbackMonth (map opens on the latest month with colours when the default is empty)", () => {
  const row = (month: string): HistoryRow => ({ month, h3_cell: "x", status: "green", reporters: "3+", reinvasion_flag: false, updated_at: month });
  const rows = [row("2026-05-01"), row("2026-08-01"), row("2026-09-01"), row("2026-06-01")];
  const months = ["2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01"];
  it("'now' without fresh counts: the latest month with cells", () => {
    expect(fallbackMonth(NOW, 0, rows, months)).toBe("2026-09-01");
  });
  it("'now' with cells, or not loaded yet: keep the default", () => {
    expect(fallbackMonth(NOW, 4, rows, months)).toBeNull();
    expect(fallbackMonth(NOW, null, rows, months)).toBeNull();
    expect(fallbackMonth(NOW, 0, null, months)).toBeNull();
  });
  it("empty last month (off season): the latest month with cells", () => {
    expect(fallbackMonth("2026-10-01", null, rows, months)).toBe("2026-09-01");
    expect(fallbackMonth("2026-09-01", null, rows, months)).toBeNull();
  });
  it("only months on the timeline", () => {
    expect(fallbackMonth(NOW, 0, rows, ["2026-05-01", "2026-06-01", "2026-07-01"])).toBe("2026-06-01");
    expect(fallbackMonth(NOW, 0, [row("2026-10-01")], ["2026-05-01"])).toBeNull();
  });
  it("no month with cells at all: keep the default", () => {
    expect(fallbackMonth(NOW, 0, [], months)).toBeNull();
    expect(fallbackMonth("2026-10-01", null, [], months)).toBeNull();
  });
});
