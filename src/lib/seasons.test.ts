import { describe, expect, it } from "vitest";
import { lossWindow, nextPeriod, nextPublication, openPeriod, publishedPeriods } from "./seasons";

describe("loss seasons", () => {
  it("computes windows like the database", () => {
    expect(lossWindow("2026/2027", "autumn")).toEqual({ opens: "2026-10-01", closes: "2026-12-31", published: "2027-01-01" });
    expect(lossWindow("2026/2027", "winter")).toEqual({ opens: "2027-03-01", closes: "2027-05-31", published: "2027-06-01" });
  });

  it.each([
    ["2026-09-30", null],
    ["2026-10-01", { season: "2026/2027", period: "autumn" }],
    ["2026-12-31", { season: "2026/2027", period: "autumn" }],
    ["2027-01-15", null],
    ["2027-03-01", { season: "2026/2027", period: "winter" }],
    ["2027-05-31", { season: "2026/2027", period: "winter" }],
    ["2027-06-01", null],
  ])("open period on %s", (today, expected) => {
    expect(openPeriod(today)).toEqual(expected);
  });

  it("finds the next period to open", () => {
    expect(nextPeriod("2027-01-15")).toEqual({ season: "2026/2027", period: "winter", opens: "2027-03-01" });
    expect(nextPeriod("2027-06-10")).toEqual({ season: "2027/2028", period: "autumn", opens: "2027-10-01" });
    expect(nextPeriod("2026-12-03")).toEqual({ season: "2026/2027", period: "winter", opens: "2027-03-01" });
  });

  it("lists published periods newest first, starting with the first season", () => {
    expect(publishedPeriods("2026-12-03")).toEqual([]);
    expect(publishedPeriods("2027-01-01")).toEqual([{ season: "2026/2027", period: "autumn" }]);
    expect(publishedPeriods("2027-06-01")).toEqual([
      { season: "2026/2027", period: "winter" },
      { season: "2026/2027", period: "autumn" },
    ]);
  });

  it("finds the next publication", () => {
    expect(nextPublication("2026-12-03")).toEqual({ season: "2026/2027", period: "autumn", published: "2027-01-01" });
    expect(nextPublication("2027-01-01")).toEqual({ season: "2026/2027", period: "winter", published: "2027-06-01" });
  });
});
