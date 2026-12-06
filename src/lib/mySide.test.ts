import { describe, expect, it } from "vitest";
import { latLngToCell } from "h3-js";
import {
  apiaryReinvasion,
  appliesOn,
  areaStatus,
  hasThresholdBetween,
  isoWeek,
  monthSegments,
  severity,
  thresholdFor,
  treatmentDropLevel,
  type Count,
  type Treatment,
} from "./mySide";
import type { PublicCell, Threshold } from "./types";

const TH: Threshold[] = [
  { country: "NO", method: "natural_drop", month: 7, green_below: 2, red_above: 5 },
  { country: "NO", method: "natural_drop", month: 8, green_below: 1, red_above: 2 },
  { country: "NO", method: "natural_drop", month: 9, green_below: 1, red_above: 2 },
];
const c = (d: string, v: number, method: Count["method"] = "natural_drop"): Count => ({
  id: d + v,
  apiary_id: "a",
  counted_on: d,
  method,
  value: v,
});
const tr = (s: string, e: string | null): Treatment => ({ id: s, apiary_id: "a", method: "formic", started_on: s, ended_on: e });

describe("treatmentDropLevel (Norbis, after oxalic acid)", () => {
  it.each([
    [0, "low"],
    [249, "low"],
    [250, "medium"],
    [1000, "medium"],
    [1001, "high"],
  ] as const)("%s mites is %s", (n, level) => expect(treatmentDropLevel(n)).toBe(level));
});

describe("apiaryReinvasion (same rule as the database)", () => {
  const T = [tr("2026-08-01", "2026-08-20")];
  it("flags rising drop after the latest ended treatment", () => {
    const r = apiaryReinvasion([c("2026-08-28", 0.5), c("2026-09-20", 1.5)], T, TH, "NO", "2026-09-25");
    expect(r?.first.counted_on).toBe("2026-08-28");
    expect(r?.treatmentEnded).toBe("2026-08-20");
  });
  it.each([
    ["not double", [c("2026-08-28", 1), c("2026-09-20", 1.5)]],
    ["not above green", [c("2026-08-28", 0.2), c("2026-09-20", 0.9)]],
    ["one count only", [c("2026-09-20", 3)]],
    ["counts before the treatment ended", [c("2026-08-10", 0.2), c("2026-09-20", 3)]],
    ["treatment_drop is ignored", [c("2026-08-28", 0.5), c("2026-09-20", 900, "treatment_drop")]],
  ])("no flag when %s", (_n, counts) => {
    expect(apiaryReinvasion(counts, T, TH, "NO", "2026-09-25")).toBeNull();
  });
  it("ignores ongoing treatments and uses the latest ended one", () => {
    expect(apiaryReinvasion([c("2026-08-28", 0.5), c("2026-09-20", 1.5)], [tr("2026-08-01", null)], TH, "NO", "2026-09-25")).toBeNull();
    const later = [...T, tr("2026-09-01", "2026-09-10")];
    expect(apiaryReinvasion([c("2026-08-28", 0.5), c("2026-09-20", 1.5)], later, TH, "NO", "2026-09-25")).toBeNull();
  });
});

describe("monthSegments", () => {
  it("splits by month and skips months without thresholds", () => {
    expect(monthSegments(TH, "NO", "natural_drop", "2026-07-15", "2026-10-10")).toEqual([
      { from: "2026-07-15", to: "2026-08-01", green_below: 2, red_above: 5 },
      { from: "2026-08-01", to: "2026-09-01", green_below: 1, red_above: 2 },
      { from: "2026-09-01", to: "2026-10-01", green_below: 1, red_above: 2 },
    ]);
  });
  it("returns nothing for another country", () => {
    expect(monthSegments(TH, "DK", "natural_drop", "2026-07-01", "2026-09-30")).toEqual([]);
  });
});

describe("areaStatus", () => {
  it("returns the own cell and 6 neighbours, missing cells as insufficient", () => {
    const own = latLngToCell(58.15, 8.0, 6);
    const pub: PublicCell[] = [{ h3_cell: own, status: "orange", reporters: "3+", reinvasion_flag: true, updated_at: "2026-09-22" }];
    const area = areaStatus(own, pub);
    expect(area).toHaveLength(7);
    expect(area.find((a) => a.own)).toMatchObject({ status: "orange", reinvasion: true });
    expect(area.filter((a) => !a.own).every((a) => a.status === "insufficient")).toBe(true);
  });
});

describe("Danish treatment drop (Varroa – den bæredygtige strategi, 2026)", () => {
  it.each([
    [199, "2026-12-10", "low"],
    [200, "2026-12-10", "high"], // exactly 200 in December is high
    [450, "2026-12-10", "high"],
    [1001, "2026-08-10", "highSummer"],
    [1000, "2026-08-10", "noLimit"],
    [300, "2026-06-20", "noLimit"],
    [300, "2026-04-20", null],
  ] as const)("%s mites on %s: %s", (n, date, level) => expect(treatmentDropLevel(n, "DK", date)).toBe(level));

  it("Norway keeps the Norbis levels whatever the month", () => {
    expect([treatmentDropLevel(200, "NO", "2026-12-10"), treatmentDropLevel(500, "NO", "2026-04-01")]).toEqual(["low", "medium"]);
  });
});

describe("ISO weeks and week-limited thresholds", () => {
  const DK = [
    { country: "DK", method: "natural_drop", month: 6, green_below: 2, red_above: 8, week_from: 24, week_to: 26 },
    { country: "DK", method: "natural_drop", month: 7, green_below: 2, red_above: 8, week_from: 24, week_to: 26 },
    { country: "DK", method: "sugar_roll", month: 8, green_below: 3, red_above: 3, week_from: null, week_to: null },
  ] as const;
  const th = DK.map((x) => ({ ...x })) as unknown as Parameters<typeof thresholdFor>[0];

  it("isoWeek matches ISO 8601 (and Postgres extract(week))", () => {
    expect([isoWeek("2026-06-08"), isoWeek("2026-06-28"), isoWeek("2026-06-29"), isoWeek("2027-07-04"), isoWeek("2027-01-01")]).toEqual([
      24, 26, 27, 26, 53,
    ]);
  });

  it("a week-limited threshold applies only in its weeks", () => {
    expect(appliesOn(th[0], "2026-06-07")).toBe(false); // week 23
    expect(appliesOn(th[0], "2026-06-15")).toBe(true); // week 25
    expect(thresholdFor(th, "DK", "natural_drop", "2027-07-02")?.month).toBe(7); // week 26 in July
    expect(thresholdFor(th, "DK", "natural_drop", "2026-07-20")).toBeUndefined();
  });

  it("equal limits have no moderate band", () => {
    expect([2.9, 3, 5].map((v) => severity(v, { green_below: 3, red_above: 3 }))).toEqual(["green", "red", "red"]);
    expect([0.9, 1, 3, 3.1].map((v) => severity(v, { green_below: 1, red_above: 3 }))).toEqual(["green", "orange", "orange", "red"]);
  });

  it("chart zones cover only the weeks", () => {
    expect(monthSegments(th, "DK", "natural_drop", "2026-01-01", "2026-12-31")).toEqual([
      { from: "2026-06-08", to: "2026-06-29", green_below: 2, red_above: 8 },
    ]);
  });

  it("hasThresholdBetween", () => {
    expect(hasThresholdBetween(th, "DK", "2026-06-01", "2026-06-07")).toBe(false);
    expect(hasThresholdBetween(th, "DK", "2026-06-01", "2026-06-08")).toBe(true);
    expect(hasThresholdBetween(th, "DK", "2026-11-08", "2026-12-05")).toBe(false);
    expect(hasThresholdBetween(th, "NO", "2026-06-01", "2026-06-30")).toBe(false);
  });
});
