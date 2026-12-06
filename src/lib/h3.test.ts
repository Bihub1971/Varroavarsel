import { describe, expect, it } from "vitest";
import { getResolution, gridDisk, latLngToCell } from "h3-js";
import { cellCountry, cellFor, cellRing, cellsInBounds, H3_RESOLUTION } from "./h3";

describe("h3 helpers", () => {
  it("uses resolution 6", () => {
    expect(H3_RESOLUTION).toBe(6);
    expect(getResolution(cellFor(59.91, 10.75))).toBe(6);
  });

  it("returns a closed ring in [lng, lat] order", () => {
    const ring = cellRing(cellFor(59.91, 10.75));
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    const [lng, lat] = ring[0];
    expect(lng).toBeGreaterThan(10);
    expect(lng).toBeLessThan(11.5);
    expect(lat).toBeGreaterThan(59.5);
    expect(lat).toBeLessThan(60.5);
  });

  it("fills a small viewport and refuses a huge one", () => {
    const cells = cellsInBounds(10.5, 59.8, 11, 60);
    expect(cells).not.toBeNull();
    expect(cells!.length).toBeGreaterThan(10);
    expect(cellsInBounds(4, 57, 31, 71)).toBeNull();
  });

  it("builds polygons for 500 cells quickly (map acceptance: 500 cells)", () => {
    const cells = gridDisk(cellFor(63, 10), 13).slice(0, 500);
    expect(cells.length).toBe(500);
    const t0 = performance.now();
    const rings = cells.map(cellRing);
    const ms = performance.now() - t0;
    expect(rings).toHaveLength(500);
    expect(ms).toBeLessThan(100);
  });
});

describe("cellCountry", () => {
  it("Norway, Denmark or null (sea, Sweden)", () => {
    expect(cellCountry(latLngToCell(58.1, 7.4, 4))).toBe("NO"); // Lyngdal/Mandal
    expect(cellCountry(latLngToCell(55.4, 10.39, 6))).toBe("DK"); // Odense
    expect(cellCountry(latLngToCell(57.0, 4.0, 6))).toBeNull(); // North Sea
    expect(cellCountry(latLngToCell(59.33, 18.07, 6))).toBeNull(); // Stockholm
  });
});
