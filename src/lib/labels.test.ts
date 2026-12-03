import { describe, expect, it } from "vitest";
import { summarizeThresholds } from "./labels";
import type { Threshold } from "./types";

// Mirrors the seed in the first migration.
const seed: Threshold[] = [
  ...[6, 7].map((month) => ({ country: "NO" as const, method: "natural_drop" as const, month, green_below: 2, red_above: 5 })),
  ...[8, 9].map((month) => ({ country: "NO" as const, method: "natural_drop" as const, month, green_below: 1, red_above: 2 })),
  ...[5, 6, 7, 8, 9, 10].map((month) => ({ country: "NO" as const, method: "alcohol_wash" as const, month, green_below: 1, red_above: 3 })),
];

describe("summarizeThresholds", () => {
  it("groups consecutive months with equal limits", () => {
    expect(summarizeThresholds(seed)).toEqual([
      { method: "natural_drop", months: "juni–juli", green_below: 2, red_above: 5 },
      { method: "natural_drop", months: "august–september", green_below: 1, red_above: 2 },
      { method: "alcohol_wash", months: "mai–oktober", green_below: 1, red_above: 3 },
    ]);
  });

  it("splits non-consecutive months and accepts numeric strings from Postgres", () => {
    const rows = [
      { method: "sugar_roll", month: 5, green_below: "1", red_above: "3" },
      { method: "sugar_roll", month: 7, green_below: "1", red_above: "3" },
    ] as unknown as Threshold[];
    expect(summarizeThresholds(rows).map((r) => r.months)).toEqual(["mai", "juli"]);
  });
});
