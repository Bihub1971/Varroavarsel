// Country the site shows, from the language (Danish -> Denmark, Norwegian -> Norway). Decides the initial
// map view, the thresholds on the About page and the country on Utvikling. Each apiary is still judged by
// the thresholds of the country it stands in (apiaries.country, set by save-apiary).
import { lang } from "./i18n";

export type Country = "NO" | "DK";

export const APP_COUNTRY: Country = lang === "da" ? "DK" : "NO";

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
