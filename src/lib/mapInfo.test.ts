import { describe, expect, it } from "vitest";
import { closeInfo, isInfoClosed, mapInfoKind } from "./mapInfo";

describe("map info box", () => {
  const base = { mites: true, now: true, coloured: 50 };
  it("off season (Nov-Apr) with 'now' selected shows the season text", () => {
    for (const d of ["2026-11-01", "2026-12-04", "2027-01-15", "2027-04-30"])
      expect(mapInfoKind({ ...base, today: d })).toBe("offseason");
  });
  it("in season, or a month on the timeline, uses the number of coloured cells", () => {
    expect(mapInfoKind({ ...base, today: "2026-05-01" })).toBeNull();
    expect(mapInfoKind({ ...base, today: "2026-10-31", coloured: 9 })).toBe("sparse");
    expect(mapInfoKind({ ...base, today: "2026-08-10", coloured: 10 })).toBeNull();
    expect(mapInfoKind({ ...base, now: false, today: "2026-12-04", coloured: 3 })).toBe("sparse");
    expect(mapInfoKind({ ...base, now: false, today: "2026-12-04", coloured: 12 })).toBeNull();
    expect(mapInfoKind({ ...base, mites: false, today: "2027-01-10", coloured: 0 })).toBe("sparse");
  });
  it("shows nothing while the data is loading", () => {
    expect(mapInfoKind({ ...base, today: "2026-08-10", coloured: null })).toBeNull();
  });
  it("remembers a closed box, and survives storage that throws", () => {
    const m = new Map<string, string>();
    const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(isInfoClosed("sparse", storage)).toBe(false);
    closeInfo("sparse", storage);
    expect(isInfoClosed("sparse", storage)).toBe(true);
    expect(isInfoClosed("offseason", storage)).toBe(false);
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(() => closeInfo("sparse", broken)).not.toThrow();
    expect(isInfoClosed("sparse", broken)).toBe(false);
  });
});
