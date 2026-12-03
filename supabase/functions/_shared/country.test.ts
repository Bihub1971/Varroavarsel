import { describe, expect, it } from "vitest";
import { countryFor } from "./country.ts";

describe("countryFor", () => {
  it.each([
    ["Oslo", 59.91, 10.75],
    ["Bergen", 60.39, 5.32],
    ["Trondheim", 63.43, 10.39],
    ["Tromsø", 69.65, 18.96],
    ["Kirkenes", 69.73, 30.05],
    ["Lindesnes", 58.0, 7.05],
    ["Halden (near Swedish border)", 59.12, 11.39],
    ["Kongsvinger", 60.19, 12.0],
    ["Røst (outer Lofoten island)", 67.52, 12.11],
    ["Værøy", 67.66, 12.69],
    ["Træna", 66.5, 12.1],
    ["Myken", 66.76, 12.48],
    ["Sula (Frøya)", 63.85, 8.47],
    ["Fedje", 60.78, 4.72],
    ["Utsira", 59.31, 4.88],
    ["Longyearbyen (Svalbard)", 78.22, 15.65],
    ["Hvaler", 59.07, 11.02],
  ])("%s is NO", (_name, lat, lng) => {
    expect(countryFor(lat, lng)).toBe("NO");
  });

  it.each([
    ["Copenhagen", 55.68, 12.57],
    ["Aarhus", 56.16, 10.2],
    ["Skagen", 57.72, 10.58],
    ["Rønne (Bornholm)", 55.1, 14.7],
    ["Læsø", 57.27, 11.0],
    ["Padborg (near German border)", 54.83, 9.36],
    ["Anholt", 56.71, 11.56],
    ["Christiansø", 55.32, 15.19],
  ])("%s is DK", (_name, lat, lng) => {
    expect(countryFor(lat, lng)).toBe("DK");
  });

  it.each([
    ["Stockholm", 59.33, 18.07],
    ["Gothenburg", 57.71, 11.97],
    ["Strömstad (Sweden)", 58.94, 11.17],
    ["Helsinki", 60.17, 24.94],
    ["Flensburg (Germany)", 54.79, 9.44],
    ["Hamburg", 53.55, 9.99],
    ["Malmö", 55.6, 13.0],
    ["Helsingborg", 56.05, 12.69],
    ["Nikel (Russia)", 69.41, 30.22],
    ["Pajala (Sweden)", 67.21, 23.37],
    ["Charlottenberg-area, 10 km inside Sweden", 59.83, 12.45],
    ["North Sea", 57.0, 4.0],
  ])("%s is outside", (_name, lat, lng) => {
    expect(countryFor(lat, lng)).toBeNull();
  });
});
