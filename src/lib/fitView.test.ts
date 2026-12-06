import { describe, expect, it } from "vitest";
import { latLngToCell } from "h3-js";
import { cellsBounds, FIT_MARGIN, fitPadding } from "./fitView";

describe("cellsBounds", () => {
  it("covers every cell's outline", () => {
    const a = latLngToCell(58.15, 8.0, 4); // Kristiansand, ~45 km
    const b = latLngToCell(69.65, 18.95, 6); // Tromsø, 6 km
    const [[w, s], [e, n]] = cellsBounds([a, b])!;
    expect(w).toBeLessThan(8.0);
    expect(s).toBeLessThan(58.15);
    expect(e).toBeGreaterThan(18.95);
    expect(n).toBeGreaterThan(69.65);
  });
  it("null without cells", () => expect(cellsBounds([])).toBeNull());
});

describe("fitPadding", () => {
  it("mobile: keeps the cells between the top panel and the info box/legend", () => {
    const p = fitPadding({ width: 390, height: 744, panelBottom: 240, overlayTop: 560, overlayRight: 382 });
    expect(p.top).toBe(240 + FIT_MARGIN / 2);
    expect(p.bottom).toBe(744 - 560 + FIT_MARGIN / 2);
    expect(744 - p.top - p.bottom).toBeGreaterThanOrEqual(120);
  });
  it("desktop: keeps the cells right of the legend column", () => {
    const p = fitPadding({ width: 1280, height: 806, panelBottom: 220, overlayTop: 300, overlayRight: 328 });
    expect(p.left).toBe(328 + FIT_MARGIN);
    expect(p.top).toBe(FIT_MARGIN);
  });
  it("never leaves less than 120 px for the cells", () => {
    const p = fitPadding({ width: 390, height: 500, panelBottom: 260, overlayTop: 200, overlayRight: 382 });
    expect(500 - p.top - p.bottom).toBeGreaterThanOrEqual(120);
    expect(p.top).toBeGreaterThanOrEqual(0);
    expect(p.bottom).toBeGreaterThanOrEqual(0);
  });
});
