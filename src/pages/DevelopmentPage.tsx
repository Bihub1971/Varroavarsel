import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { todayIso } from "../lib/labels";
import {
  completedMonths,
  currentSeasonYear,
  MIN_SHARE_CELLS,
  monthShares,
  seasonMonths,
  seasonYears,
  type HistoryRow,
} from "../lib/history";
import ShareChart from "../components/ShareChart";
import ManagementStats from "../components/ManagementStats";
import { APP_COUNTRY } from "../config";
import { t } from "../i18n";

type CountyModule = typeof import("../lib/counties");

export default function DevelopmentPage() {
  const today = todayIso();
  const [months, setMonths] = useState<number[] | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [error, setError] = useState(false);
  const [counties, setCounties] = useState<CountyModule | null>(null);
  const [county, setCounty] = useState<string>("");

  useEffect(() => {
    supabase
      .from("thresholds")
      .select("country, month")
      .eq("country", APP_COUNTRY)
      .then(({ data, error: e }) => {
        if (e) return setError(true);
        const m = seasonMonths(data ?? [], APP_COUNTRY);
        setMonths(m);
        setYear(currentSeasonYear(today, m));
      });
    // County polygons (~50 KB) only load on this page.
    import("../lib/counties").then(setCounties);
  }, [today]);

  useEffect(() => {
    if (year === null) return;
    setRows(null);
    supabase.rpc("public_cell_status_history", { season_year: year }).then(({ data, error: e }) => {
      if (e) setError(true);
      setRows((data ?? []) as HistoryRow[]);
    });
  }, [year]);

  const monthList = useMemo(() => (months && year ? completedMonths(year, months, today) : []), [months, year, today]);
  // The whole country: cells whose centre lies in the country of the site (needs the polygons too).
  const national = useMemo(
    () => (rows && counties ? monthShares(rows, monthList, (c) => counties.countryOfCell(c) === APP_COUNTRY) : []),
    [rows, monthList, counties],
  );

  // Counties sorted by name; default: the one with the most coloured cell-months.
  const countyOptions = useMemo(() => {
    if (!counties) return [];
    return counties.AREA_CODES[APP_COUNTRY].map((code) => ({ code, name: t.counties[code] ?? code })).sort((a, b) =>
      a.name.localeCompare(b.name, t.meta.locale),
    );
  }, [counties]);
  useEffect(() => {
    if (!counties || !rows || county) return;
    const n = new Map<string, number>();
    for (const r of rows) {
      const c = counties.countyFor(r.h3_cell);
      if (c && counties.AREA_CODES[APP_COUNTRY].includes(c)) n.set(c, (n.get(c) ?? 0) + 1);
    }
    const best = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    setCounty(best ?? countyOptions[0]?.code ?? "");
  }, [counties, rows, county, countyOptions]);
  const byCounty = useMemo(
    () => (counties && rows && county ? monthShares(rows, monthList, (c) => counties.countyFor(c) === county) : []),
    [counties, rows, county, monthList],
  );

  const years = months ? seasonYears(today, months) : [];

  if (error) return <p className="p-6 text-red-800">{t.development.loadError}</p>;
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t.development.title}</h1>
          <p className="max-w-prose text-sm text-stone-600">{t.development.intro}</p>
        </div>
        {years.length > 1 && year !== null && (
          <label className="text-sm">
            <span className="mr-2 font-medium">{t.timeline.season}</span>
            <select
              className="rounded border border-stone-300 px-2 py-1.5"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {!rows ? (
        <p className="text-stone-500">{t.common.loading}</p>
      ) : monthList.length === 0 ? (
        <p className="text-stone-600">{t.development.noMonths}</p>
      ) : (
        <>
          <section>
            <h2 className="mb-2 font-semibold">{t.development.national}</h2>
            {counties ? <ShareChart data={national} place={t.development.national} /> : <p className="text-stone-500">{t.common.loading}</p>}
          </section>

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{t.development.county}</h2>
              <label className="text-sm">
                <span className="sr-only">{t.development.chooseCounty}</span>
                <select
                  className="rounded border border-stone-300 px-2 py-1.5"
                  value={county}
                  onChange={(e) => setCounty(e.target.value)}
                  disabled={!counties}
                >
                  {countyOptions.map((c) => (
                    <option key={c.code} value={c.code}>{c.name}</option>
                  ))}
                </select>
              </label>
            </div>
            {counties && county ? (
              <ShareChart data={byCounty} place={t.counties[county] ?? county} />
            ) : (
              <p className="text-stone-500">{t.common.loading}</p>
            )}
            <p className="mt-1 text-xs text-stone-600">{t.development.countyNote(MIN_SHARE_CELLS)}</p>
            {APP_COUNTRY === "DK" && <p className="mt-1 text-xs text-stone-600">{t.development.dkWeekNote}</p>}
          </section>
        </>
      )}
      {year !== null && <ManagementStats year={year} />}
    </div>
  );
}
