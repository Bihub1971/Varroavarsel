import { describe, expect, it } from "vitest";
import { latLngToCell } from "h3-js";
import { AREA_CODES, COUNTY_CODES, countryOfCell, countyFor, REGION_CODES } from "./counties";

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

  it("returns null outside Norway and Denmark", () => {
    expect(at(59.33, 18.07)).toBeNull(); // Stockholm
    expect(at(53.55, 9.99)).toBeNull(); // Hamburg
  });
});

describe("Danish regions", () => {
  it("has the 5 regions", () => {
    expect(REGION_CODES).toEqual(["DK-81", "DK-82", "DK-83", "DK-84", "DK-85"]);
    expect(AREA_CODES).toEqual({ NO: COUNTY_CODES, DK: REGION_CODES });
  });

  it("places cells by their centre", () => {
    expect(at(57.048, 9.919)).toBe("DK-81"); // Aalborg, Nordjylland
    expect(at(56.157, 10.211)).toBe("DK-82"); // Aarhus, Midtjylland
    expect(at(55.403, 10.402)).toBe("DK-83"); // Odense, Syddanmark
    expect(at(55.68, 12.57)).toBe("DK-84"); // Copenhagen, Hovedstaden
    expect(at(55.1, 14.9)).toBe("DK-84"); // Bornholm, Hovedstaden
    expect(at(55.64, 12.08)).toBe("DK-85"); // Roskilde, Sjælland
  });
});

describe("countryOfCell", () => {
  it("uses the same country borders as save-apiary", () => {
    expect(countryOfCell(latLngToCell(59.913, 10.739, 6))).toBe("NO");
    expect(countryOfCell(latLngToCell(55.68, 12.57, 6))).toBe("DK");
    expect(countryOfCell(latLngToCell(59.33, 18.07, 6))).toBeNull();
  });
});
