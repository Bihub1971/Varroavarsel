import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { formatMonth, formatNumber } from "../lib/labels";
import { APP_COUNTRY } from "../config";
import type { CountMethod } from "../lib/types";
import { t } from "../i18n";

type CountRow = { country: string; month: string; method: CountMethod; treated_median: number; treatment_free_median: number };
type LossRow = { period: "autumn" | "winter"; treated_loss_pct: number; treatment_free_loss_pct: number };

/**
 * Treated vs treatment-free, national only. The database returns rows only when both groups have at least
 * 10 distinct beekeepers, and never any reporter counts or anything per cell or county.
 */
export default function ManagementStats({ year }: { year: number }) {
  const [counts, setCounts] = useState<CountRow[] | null>(null);
  const [losses, setLosses] = useState<LossRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    setCounts(null);
    setLosses([]);
    const season = `${year}/${year + 1}`;
    const loss = async (period: LossRow["period"]) => {
      const { data } = await supabase.rpc("public_management_losses", { season, period });
      return ((data ?? []) as (Omit<LossRow, "period"> & { country: string })[])
        .filter((r) => r.country === APP_COUNTRY)
        .map((r) => ({ ...r, period }));
    };
    (async () => {
      const [{ data }, autumn, winter] = await Promise.all([
        supabase.rpc("public_management_counts", { season_year: year }),
        loss("autumn"),
        loss("winter"),
      ]);
      if (cancelled) return;
      setCounts(((data ?? []) as CountRow[]).filter((r) => r.country === APP_COUNTRY));
      setLosses([...autumn, ...winter]);
    })();
    return () => {
      cancelled = true;
    };
  }, [year]);

  const tm = t.development.management;
  const th = "py-1.5 pr-3 font-medium";
  const td = "py-1.5 pr-3";
  const value = (v: number, m: CountMethod) => `${formatNumber(v)} ${t.methods[m].unit}`;

  return (
    <section className="text-sm">
      <h2 className="mb-1 font-semibold">{tm.title}</h2>
      <p className="mb-2 max-w-prose text-xs text-stone-600">{tm.intro}</p>
      {counts === null ? (
        <p className="text-stone-500">{t.common.loading}</p>
      ) : counts.length === 0 && losses.length === 0 ? (
        <p className="text-stone-600">{tm.empty}</p>
      ) : (
        <div className="space-y-3 overflow-x-auto">
          {counts.length > 0 && (
            <table className="w-full min-w-[28rem] text-left">
              <thead className="text-xs text-stone-600">
                <tr>
                  <th className={th}>{tm.month}</th>
                  <th className={th}>{tm.method}</th>
                  <th className={th}>{tm.treated}</th>
                  <th className={th}>{tm.treatmentFree}</th>
                </tr>
              </thead>
              <tbody>
                {counts.map((r) => (
                  <tr key={`${r.month}-${r.method}`} className="border-t border-stone-100">
                    <td className={td}>{formatMonth(r.month)}</td>
                    <td className={td}>{t.methods[r.method].label}</td>
                    <td className={td}>{value(r.treated_median, r.method)}</td>
                    <td className={td}>{value(r.treatment_free_median, r.method)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {losses.length > 0 && (
            <table className="w-full min-w-[28rem] text-left">
              <thead className="text-xs text-stone-600">
                <tr>
                  <th className={th}>{tm.lossPeriod}</th>
                  <th className={th}>{tm.treated}</th>
                  <th className={th}>{tm.treatmentFree}</th>
                </tr>
              </thead>
              <tbody>
                {losses.map((r) => (
                  <tr key={r.period} className="border-t border-stone-100">
                    <td className={td}>{t.periods.label(r.period, `${year}/${year + 1}`)}</td>
                    <td className={td}>{formatNumber(r.treated_loss_pct)} %</td>
                    <td className={td}>{formatNumber(r.treatment_free_loss_pct)} %</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
