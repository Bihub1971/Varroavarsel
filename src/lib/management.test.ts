import { describe, expect, it } from "vitest";
import { breakingTreatment, isTreatment, yearBefore } from "./management";

const tr = (method: string, started_on: string, ended_on: string | null = null) => ({ apiary_id: "a", method, started_on, ended_on });

describe("treatment-free definition (same cases as the database test)", () => {
  it("biotechnical measures are not treatments, everything else is", () => {
    expect(["brood_break", "drone_brood_removal"].map(isTreatment)).toEqual([false, false]);
    expect(["formic", "oxalic_drip", "oxalic_sublimation", "thymol", "lactic", "other"].every(isTreatment)).toBe(true);
  });

  it("12 months back, also from 29 February", () => {
    expect(yearBefore("2026-08-12")).toBe("2025-08-12");
    expect(yearBefore("2028-02-29")).toBe("2027-02-28");
  });

  it.each([
    ["oxalic_drip", "2025-08-12", "2025-08-12", false],
    ["oxalic_drip", "2025-08-13", "2025-08-13", true],
    ["formic", "2025-07-20", "2025-08-20", true],
    ["thymol", "2026-08-13", "2026-09-01", false],
    ["other", "2026-05-01", null, true],
    ["brood_break", "2026-07-01", "2026-07-25", false],
    ["drone_brood_removal", "2026-05-01", null, false],
  ])("%s %s-%s breaks treatment-free on 2026-08-12: %s", (method, start, end, expected) => {
    expect(!!breakingTreatment([tr(method, start, end)], "a", "2026-08-12")).toBe(expected);
  });

  it("returns the latest breaking treatment of that apiary only", () => {
    const list = [tr("formic", "2026-03-01", "2026-03-10"), tr("thymol", "2026-06-01", "2026-06-20"), { ...tr("lactic", "2026-07-01"), apiary_id: "b" }];
    expect(breakingTreatment(list, "a", "2026-08-12")?.method).toBe("thymol");
    expect(breakingTreatment(list, "c", "2026-08-12")).toBeNull();
  });
});
