// Loss reporting seasons. Mirrors private.loss_window() in the database.
// Season "2026/2027": autumn reported 2026-10-01..12-31 (published 2027-01-01),
//                     winter reported 2027-03-01..05-31 (published 2027-06-01).

export type Period = "autumn" | "winter";
export type SeasonPeriod = { season: string; period: Period };

/** First season the service collects losses for. */
export const FIRST_SEASON = "2026/2027";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const firstYear = (season: string) => Number(season.slice(0, 4));

export function seasonOf(firstYearOfSeason: number) {
  return `${firstYearOfSeason}/${firstYearOfSeason + 1}`;
}

export function lossWindow(season: string, period: Period) {
  const y = firstYear(season);
  return period === "autumn"
    ? { opens: iso(y, 10, 1), closes: iso(y, 12, 31), published: iso(y + 1, 1, 1) }
    : { opens: iso(y + 1, 3, 1), closes: iso(y + 1, 5, 31), published: iso(y + 1, 6, 1) };
}

/** The period open for reporting on `today` (YYYY-MM-DD), or null. */
export function openPeriod(today: string): SeasonPeriod | null {
  const y = Number(today.slice(0, 4));
  const candidates: SeasonPeriod[] = [
    { season: seasonOf(y), period: "autumn" },
    { season: seasonOf(y - 1), period: "winter" },
  ];
  return candidates.find((c) => {
    const w = lossWindow(c.season, c.period);
    return today >= w.opens && today <= w.closes;
  }) ?? null;
}

/** The next period that opens after `today`. */
export function nextPeriod(today: string): SeasonPeriod & { opens: string } {
  const y = Number(today.slice(0, 4));
  const candidates: SeasonPeriod[] = [
    { season: seasonOf(y - 1), period: "winter" },
    { season: seasonOf(y), period: "autumn" },
    { season: seasonOf(y), period: "winter" },
  ];
  for (const c of candidates) {
    const { opens } = lossWindow(c.season, c.period);
    if (opens > today) return { ...c, opens };
  }
  throw new Error("unreachable");
}

/** Periods whose loss map is published on `today`, newest first, from FIRST_SEASON. */
export function publishedPeriods(today: string, first = FIRST_SEASON): SeasonPeriod[] {
  const out: SeasonPeriod[] = [];
  const lastYear = Number(today.slice(0, 4));
  for (let y = firstYear(first); y <= lastYear; y++) {
    for (const period of ["autumn", "winter"] as const) {
      const season = seasonOf(y);
      if (lossWindow(season, period).published <= today) out.push({ season, period });
    }
  }
  return out.reverse();
}

/** The period whose map is published next after `today` (for "vises fra …"). */
export function nextPublication(today: string, first = FIRST_SEASON): SeasonPeriod & { published: string } {
  const y0 = Math.max(firstYear(first), Number(today.slice(0, 4)) - 1);
  for (let y = y0; ; y++) {
    for (const period of ["autumn", "winter"] as const) {
      const season = seasonOf(y);
      const { published } = lossWindow(season, period);
      if (published > today) return { season, period, published };
    }
  }
}
