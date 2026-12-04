import { describe, expect, it } from "vitest";
import { latLngToCell } from "h3-js";
import { COUNTY_CODES, countyFor } from "./counties";

const at = (lat: number, lng: number) => countyFor(latLngToCell(lat, lng, 6));

describe("countyFor", () => {
  it("has the 15 counties of 2024", () => {
    expect(COUNTY_CODES).toEqual(["03", "11", "15", "18", "31", "32", "33", "34", "39", "40", "42", "46", "50", "55", "56"]);
  });

  it("places cells by their centre", () => {
    expect(at(58.147, 7.995)).toBe("42"); // Kristiansand, Agder
    expect(at(59.913, 10.739)).toBe("03"); // Oslo
    expect(at(60.392, 5.324)).toBe("46"); // Bergen, Vestland
    expect(at(63.43, 10.395)).toBe("50"); // Trondheim, Trøndelag
    expect(at(69.649, 18.956)).toBe("55"); // Tromsø, Troms
    expect(at(59.053, 10.027)).toBe("39"); // Larvik, Vestfold
    expect(at(61.115, 10.466)).toBe("34"); // Lillehammer, Innlandet
  });

  it("assigns coastal and island cells", () => {
    expect(at(67.5, 12.08)).toBe("18"); // Røst, Nordland
    expect(at(59.31, 4.88)).toBe("11"); // Utsira, Rogaland
  });

  it("returns null outside Norway", () => {
    expect(at(55.68, 12.57)).toBeNull(); // Copenhagen
    expect(at(59.33, 18.07)).toBeNull(); // Stockholm
  });
});
