import { describe, expect, it } from "vitest";
import { countsValid, lossPct, prefillColoniesStart } from "./losses";

const c = (start: number, dead = 0, queen = 0, disaster = 0, merged = 0) => ({
  colonies_start: start,
  lost_dead_or_empty: dead,
  lost_queen_problems: queen,
  lost_natural_disaster: disaster,
  merged,
});

describe("loss helpers", () => {
  it("computes loss % without merged colonies", () => {
    expect(lossPct(c(10, 1, 1, 0, 3))).toBe(20);
    expect(lossPct(c(0))).toBeNull();
  });

  it("never counts merged colonies as losses", () => {
    expect(lossPct(c(10, 2, 0, 0, 0))).toBe(20);
    expect(lossPct(c(10, 2, 0, 0, 5))).toBe(20); // merging changes neither numerator nor denominator
    expect(lossPct(c(10, 0, 0, 0, 4))).toBe(0);
  });

  it("validates counts like the database", () => {
    expect(countsValid(c(5, 2, 1, 0, 2))).toBe(true);
    expect(countsValid(c(5, 2, 1, 0, 3))).toBe(false);
    expect(countsValid(c(0))).toBe(false);
  });

  it("prefills winter from the autumn report after losses and merging", () => {
    expect(prefillColoniesStart("winter", 12, c(10, 1, 0, 0, 2))).toBe(7);
  });

  it("falls back to the apiary's colony count", () => {
    expect(prefillColoniesStart("autumn", 8)).toBe(8);
    expect(prefillColoniesStart("winter", 8, null)).toBe(8);
    expect(prefillColoniesStart("autumn", null)).toBeNull();
    expect(prefillColoniesStart("winter", null, c(3, 3))).toBeNull();
  });
});
