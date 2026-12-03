// Country the site serves. Decides the initial map view and which thresholds the About page shows.
// The database already stores country per apiary (NO/DK) and per threshold.
export type Country = "NO" | "DK";

export const APP_COUNTRY: Country = "NO";

export const COUNTRY_BOUNDS: Record<Country, [[number, number], [number, number]]> = {
  NO: [
    [4.5, 57.8],
    [31.5, 71.2],
  ],
  DK: [
    [8.0, 54.5],
    [15.2, 57.8],
  ],
};
