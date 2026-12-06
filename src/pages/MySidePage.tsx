import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { formatDate, formatNumber, STATUS_COLORS, todayIso } from "../lib/labels";
import {
  apiaryReinvasion,
  areaStatus,
  monthSegments,
  thresholdFor,
  treatmentDropLevel,
  type Count,
  type Treatment,
} from "../lib/mySide";
import type { Apiary, CellStatus, CountMethod, PublicCell, Threshold } from "../lib/types";
import CountChart from "../components/CountChart";
import AreaHexes from "../components/AreaHexes";
import ReminderSettings from "../components/ReminderSettings";
import FeedbackForm from "../components/FeedbackForm";
import MonthStrip from "../components/MonthStrip";
import { cellHistory, completedMonths, currentSeasonYear, seasonMonths, type HistoryRow } from "../lib/history";
import { t } from "../i18n";
import { APP_COUNTRY } from "../config";
import { colourValue } from "../lib/methods";

type ApiaryRow = Pick<Apiary, "id" | "name" | "h3_cell" | "country">;
type Data = {
  apiaries: ApiaryRow[];
  counts: Count[];
  treatments: Treatment[];
  thresholds: Threshold[];
  cells: PublicCell[];
  history: HistoryRow[];
  months: string[];
};

const CHART_METHODS: Exclude<CountMethod, "treatment_drop">[] = ["natural_drop", "alcohol_wash", "sugar_roll", "co2"];
const LEVEL_COLORS: Record<string, string> = {
  low: STATUS_COLORS.green,
  medium: STATUS_COLORS.orange,
  high: STATUS_COLORS.red,
  highSummer: STATUS_COLORS.red,
  noLimit: STATUS_COLORS.insufficient,
};

export default function MySidePage() {
  const today = todayIso();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [apiaryId, setApiaryId] = useState("");

  useEffect(() => {
    (async () => {
      // Thresholds and apiaries first: the season months (of the countries the apiaries stand in) decide
      // which history to fetch.
      const [th, a] = await Promise.all([
        supabase.from("thresholds").select("country, method, month, green_below, red_above, week_from, week_to"),
        supabase.from("apiaries").select("id, name, h3_cell, country").order("created_at"),
      ]);
      const countries = new Set(((a.data ?? []) as ApiaryRow[]).map((x) => x.country));
      if (!countries.size) countries.add(APP_COUNTRY);
      const season = [...new Set([...countries].flatMap((ct) => seasonMonths((th.data ?? []) as Threshold[], ct)))].sort(
        (x, y) => x - y,
      );
      const year = currentSeasonYear(today, season);
      const [c, tr, cells, hist] = await Promise.all([
        supabase.from("mite_counts").select("id, apiary_id, counted_on, method, value").order("counted_on"),
        supabase.from("treatments").select("id, apiary_id, method, product, started_on, ended_on").order("started_on"),
        supabase.rpc("public_cell_status", { window_days: 28 }),
        supabase.rpc("public_cell_status_history", { season_year: year }),
      ]);
      if (a.error || c.error || tr.error || th.error) return setError(true);
      const apiaries = (a.data ?? []) as ApiaryRow[];
      setData({
        apiaries,
        counts: ((c.data ?? []) as Count[]).map((x) => ({ ...x, value: Number(x.value) })),
        treatments: (tr.data ?? []) as Treatment[],
        thresholds: ((th.data ?? []) as Threshold[]).map((x) => ({
          ...x,
          green_below: Number(x.green_below),
          red_above: Number(x.red_above),
        })),
        cells: (cells.data ?? []) as PublicCell[],
        history: (hist.data ?? []) as HistoryRow[],
        months: completedMonths(year, season, today),
      });
      setApiaryId(apiaries[0]?.id ?? "");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const apiary = data.apiaries.find((x) => x.id === apiaryId);
    if (!apiary) return null;
    const counts = data.counts.filter((c) => c.apiary_id === apiary.id);
    const treatments = data.treatments.filter((tr) => tr.apiary_id === apiary.id);
    return {
      apiary,
      counts,
      treatments,
      area: areaStatus(apiary.h3_cell, data.cells),
      reinvasion: apiaryReinvasion(counts, treatments, data.thresholds, apiary.country, today),
    };
  }, [data, apiaryId, today]);

  if (error) return <p className="p-6 text-red-800">{t.map.loadError}</p>;
  if (!data) return <p className="p-6 text-stone-500">{t.common.loading}</p>;
  if (data.apiaries.length === 0) {
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="mb-2 text-xl font-bold">{t.mySide.title}</h1>
        <p className="mb-4 text-stone-700">{t.report.needApiary}</p>
        <Link to="/mine-bigarder" className="rounded bg-honey-600 px-4 py-2 font-medium text-white">
          {t.apiaries.add}
        </Link>
        <div className="mt-8">
          <FeedbackForm />
        </div>
      </div>
    );
  }
  if (!view) return null;

  const { apiary, counts, treatments, area, reinvasion } = view;
  const own = area.find((a) => a.own)!;
  const neighbours = area.filter((a) => !a.own);
  const tally = (["red", "orange", "green", "insufficient"] as CellStatus[])
    .map((s) => ({ s, n: neighbours.filter((a) => a.status === s).length }))
    .filter((x) => x.n > 0)
    .map((x) => t.mySide.area.count(x.n, t.status.labels[x.s]));
  const treatmentLabel = (m: string) => t.treatments[m as keyof typeof t.treatments] ?? m;
  const drops = counts.filter((c) => c.method === "treatment_drop");
  const dropText = t.mySide.treatmentDrop.byCountry[apiary.country];

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t.mySide.title}</h1>
          <p className="text-sm text-stone-600">{t.mySide.intro}</p>
        </div>
        {data.apiaries.length > 1 && (
          <label className="text-sm">
            <span className="mr-2 font-medium">{t.mySide.apiary}</span>
            <select
              className="rounded border border-stone-300 px-2 py-1.5"
              value={apiaryId}
              onChange={(e) => setApiaryId(e.target.value)}
            >
              {data.apiaries.map((a, i) => (
                <option key={a.id} value={a.id}>{a.name || t.report.apiaryFallback(i + 1)}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Own area */}
      <section className="flex flex-wrap items-center gap-4 rounded-lg border border-stone-200 bg-white p-3">
        <AreaHexes cells={area} />
        <div className="min-w-[12rem] flex-1 space-y-1 text-sm">
          <h2 className="font-semibold">{t.mySide.area.title}</h2>
          <p className="text-xs text-stone-600">{t.mySide.area.help}</p>
          <p className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: STATUS_COLORS[own.status] }} />
            <span>
              <span className="font-medium">{t.mySide.area.own}:</span> {t.status.labels[own.status]}
            </span>
          </p>
          {own.largerArea && (
            <p className="rounded bg-stone-100 px-2 py-1.5 text-xs text-stone-700">{t.mySide.area.ownLargerArea}</p>
          )}
          {own.status === "insufficient" && (
            <p className="rounded bg-stone-100 px-2 py-1.5 text-xs text-stone-700">{t.mySide.area.ownGrey}</p>
          )}
          <p>
            <span className="font-medium">{t.mySide.area.neighbours}:</span> {t.mySide.area.neighbourSummary(tally)}
          </p>
          {area.some((a) => a.reinvasion) && <p className="text-amber-800">⚠ {t.mySide.area.reinvasionNearby}</p>}
        </div>
        <div className="w-full border-t border-stone-100 pt-2">
          <h3 className="text-sm font-semibold">{t.mySide.area.historyTitle}</h3>
          <p className="mb-1.5 text-xs text-stone-600">{t.mySide.area.historyHelp}</p>
          <MonthStrip items={cellHistory(data.history, apiary.h3_cell, data.months)} />
        </div>
      </section>

      {reinvasion && (
        <section className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm" role="status">
          <h2 className="font-semibold">⚠ {t.mySide.reinvasion.title}</h2>
          <p className="mt-1">
            {t.mySide.reinvasion.body(
              formatDate(reinvasion.treatmentEnded),
              formatDate(reinvasion.first.counted_on),
              formatNumber(reinvasion.first.value),
              formatDate(reinvasion.latest.counted_on),
              formatNumber(reinvasion.latest.value),
            )}
          </p>
        </section>
      )}

      {counts.length === 0 ? (
        <p className="text-stone-600">
          {t.mySide.noCounts}{" "}
          <Link to="/meld-inn" className="text-honey-700 underline">{t.mySide.reportCount}</Link>
        </p>
      ) : (
        <>
          {CHART_METHODS.map((method) => {
            // CO2 is drawn as the adjusted value (what is compared with the limits).
            const pts = counts
              .filter((c) => c.method === method)
              .map((c) => ({ date: c.counted_on, value: colourValue(method, c.value) }));
            if (pts.length === 0) return null;
            const title = method === "co2" ? t.mySide.chart.adjustedTitle : t.mySide.chart.title;
            return (
              <CountChart
                key={method}
                title={title(t.methods[method].label, t.methods[method].unit)}
                unit={t.methods[method].unit}
                points={pts}
                zones={monthSegments(data.thresholds, apiary.country, method, `${pts[0].date.slice(0, 4)}-01-01`, `${pts[pts.length - 1].date.slice(0, 4)}-12-31`)}
                treatments={treatments.map((tr) => ({ from: tr.started_on, to: tr.ended_on, label: treatmentLabel(tr.method) }))}
                today={today}
              />
            );
          })}
          <p className="-mt-3 text-xs text-stone-600">{t.mySide.chart.zones}</p>

          {drops.length > 0 && (
            <section className="rounded-lg border border-stone-200 bg-white p-3 text-sm">
              <h2 className="font-semibold">{t.mySide.treatmentDrop.title}</h2>
              <p className="mb-2 text-xs text-stone-600">{dropText.help}</p>
              <ul className="space-y-1.5">
                {drops.map((d) => {
                  const level = treatmentDropLevel(d.value, apiary.country, d.counted_on);
                  return (
                    <li key={d.id} className="flex items-start gap-2">
                      <span
                        className="mt-1 inline-block h-3 w-3 shrink-0 rounded-sm"
                        style={{ background: LEVEL_COLORS[level ?? "noLimit"] }}
                      />
                      <span>
                        <span className="font-medium">
                          {t.mySide.treatmentDrop.value(formatNumber(d.value), formatDate(d.counted_on))}
                        </span>{" "}
                        {level ? dropText.levels[level] : t.mySide.treatmentDrop.noInterpretation}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {treatments.length > 0 && (
            <section className="text-sm">
              <h2 className="mb-1 font-semibold">{t.mySide.treatmentsTitle}</h2>
              <ul className="list-inside list-disc text-stone-700">
                {treatments.map((tr) => (
                  <li key={tr.id}>
                    {t.mySide.treatmentPeriod(
                      tr.product ? t.mySide.treatmentWithProduct(treatmentLabel(tr.method), tr.product) : treatmentLabel(tr.method),
                      formatDate(tr.started_on),
                      tr.ended_on ? formatDate(tr.ended_on) : null,
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">{t.mySide.table.title}</summary>
            <table className="mt-2 w-full text-left">
              <thead className="text-xs text-stone-600">
                <tr>
                  <th className="py-1 pr-3 font-medium">{t.mySide.table.date}</th>
                  <th className="py-1 pr-3 font-medium">{t.mySide.table.method}</th>
                  <th className="py-1 font-medium">{t.mySide.table.value}</th>
                </tr>
              </thead>
              <tbody>
                {[...counts].reverse().map((c) => (
                  <tr key={c.id} className="border-t border-stone-100">
                    <td className="py-1 pr-3">{formatDate(c.counted_on)}</td>
                    <td className="py-1 pr-3">{t.methods[c.method].label}</td>
                    <td className="py-1">
                      {c.method === "co2"
                        ? t.mySide.table.adjusted(
                            `${formatNumber(c.value)} %`,
                            `${formatNumber(colourValue(c.method, c.value))} %`,
                          )
                        : `${formatNumber(c.value)} ${t.methods[c.method].unit}`}
                      {apiary.country === "DK" &&
                        c.method !== "treatment_drop" &&
                        !thresholdFor(data.thresholds, "DK", c.method, c.counted_on) && (
                          <span className="block text-xs text-stone-500">{t.map.noThresholdDk}</span>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}

      <ReminderSettings />
      <FeedbackForm />
    </div>
  );
}
