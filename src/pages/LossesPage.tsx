import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { formatDate, todayIso } from "../lib/labels";
import { lossWindow, nextPeriod, openPeriod } from "../lib/seasons";
import { countsValid, lossPct, prefillColoniesStart, totalLost } from "../lib/losses";
import type { Apiary, ColonyLoss, LossCause, LossSign } from "../lib/types";
import { t } from "../i18n";
import { FIELD, PRIMARY, SelectField, Step, StickyActions } from "../components/FormStep";

type ApiaryOption = Pick<Apiary, "id" | "name" | "colony_count">;

type Form = {
  colonies_start: string;
  colonies_wintered_as_nucs: string;
  lost_dead_or_empty: string;
  lost_queen_problems: string;
  lost_natural_disaster: string;
  merged: string;
  signs: LossSign[];
  suspected_causes: LossCause[];
  note: string;
};

const LOSS_COLUMNS =
  "id, apiary_id, season, period, colonies_start, colonies_wintered_as_nucs, lost_dead_or_empty, " +
  "lost_queen_problems, lost_natural_disaster, merged, suspected_causes, signs, note";

const num = (v: string) => (v.trim() === "" ? 0 : Math.max(0, Math.floor(Number(v)) || 0));
const str = (n: number | null | undefined) => (n == null ? "" : String(n));

function formFrom(existing: ColonyLoss | undefined, prefill: number | null): Form {
  return {
    colonies_start: existing ? String(existing.colonies_start) : str(prefill),
    colonies_wintered_as_nucs: str(existing?.colonies_wintered_as_nucs || null),
    lost_dead_or_empty: str(existing?.lost_dead_or_empty || null),
    lost_queen_problems: str(existing?.lost_queen_problems || null),
    lost_natural_disaster: str(existing?.lost_natural_disaster || null),
    merged: str(existing?.merged || null),
    signs: existing?.signs ?? [],
    suspected_causes: existing?.suspected_causes ?? [],
    note: existing?.note ?? "",
  };
}

export default function LossesPage() {
  const today = todayIso();
  const open = openPeriod(today);
  const [params] = useSearchParams();
  const [apiaries, setApiaries] = useState<ApiaryOption[] | null>(null);
  const [reports, setReports] = useState<ColonyLoss[]>([]);
  const [apiaryId, setApiaryId] = useState(params.get("bigard") ?? "");
  const [form, setForm] = useState<Form | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "deleted">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    (async () => {
      const [{ data: a }, { data: r }] = await Promise.all([
        supabase.from("apiaries").select("id, name, colony_count").order("created_at"),
        supabase.from("colony_losses").select(LOSS_COLUMNS).eq("season", open.season),
      ]);
      const list = (a ?? []) as ApiaryOption[];
      setApiaries(list);
      setReports((r ?? []) as unknown as ColonyLoss[]);
      setApiaryId((cur) => (cur && list.some((x) => x.id === cur) ? cur : (list[0]?.id ?? "")));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.season]);

  const existing = useMemo(
    () => reports.find((r) => r.apiary_id === apiaryId && r.period === open?.period),
    [reports, apiaryId, open?.period],
  );
  const prefill = useMemo(() => {
    if (!open) return null;
    const apiary = apiaries?.find((a) => a.id === apiaryId);
    const autumn = reports.find((r) => r.apiary_id === apiaryId && r.period === "autumn");
    return prefillColoniesStart(open.period, apiary?.colony_count ?? null, autumn);
  }, [open, apiaries, apiaryId, reports]);

  // Reset the form when the apiary (or its saved report) changes.
  useEffect(() => {
    if (apiaries) setForm(formFrom(existing, prefill));
  }, [apiaryId, existing, prefill, apiaries]);

  if (!open) {
    const next = nextPeriod(today);
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="mb-2 text-xl font-bold">{t.losses.title}</h1>
        <p className="mb-2 text-stone-700">
          {t.losses.closed(t.periods.label(next.period, next.season).toLowerCase(), formatDate(next.opens))}
        </p>
        <p className="text-sm text-stone-600">{t.losses.windows}</p>
      </div>
    );
  }

  if (apiaries === null || form === null) return <p className="p-6 text-stone-500">{t.common.loading}</p>;

  if (apiaries.length === 0) {
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="mb-2 text-xl font-bold">{t.losses.title}</h1>
        <p className="mb-4 text-stone-700">{t.report.needApiary}</p>
        <Link to="/mine-bigarder" className="rounded bg-honey-600 px-4 py-2 font-medium text-white">
          {t.apiaries.add}
        </Link>
      </div>
    );
  }

  const period = open.period;
  const label = t.periods.label(period, open.season);
  const counts = {
    colonies_start: num(form.colonies_start),
    lost_dead_or_empty: num(form.lost_dead_or_empty),
    lost_queen_problems: num(form.lost_queen_problems),
    lost_natural_disaster: num(form.lost_natural_disaster),
    merged: num(form.merged),
  };
  const pct = lossPct(counts);
  const set = (patch: Partial<Form>) => {
    setForm({ ...form, ...patch });
    setState("idle");
  };
  const toggle = <T extends string>(list: T[], value: T) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (counts.colonies_start < 1) return setError(t.losses.startPositive);
    if (!countsValid(counts)) return setError(t.losses.tooMany);
    setState("saving");
    const row = {
      apiary_id: apiaryId,
      season: open!.season,
      period,
      ...counts,
      colonies_wintered_as_nucs: period === "winter" ? Math.min(num(form!.colonies_wintered_as_nucs), counts.colonies_start) : 0,
      signs: form!.signs,
      suspected_causes: form!.suspected_causes,
      note: form!.note.trim() || null,
    };
    const { data, error } = await supabase
      .from("colony_losses")
      .upsert(row, { onConflict: "apiary_id,season,period" })
      .select(LOSS_COLUMNS)
      .single();
    if (error) {
      setState("idle");
      return setError(error.hint === "loss_period_closed" ? t.losses.periodClosed : t.losses.saveError);
    }
    const saved = data as unknown as ColonyLoss;
    setReports((rs) => [...rs.filter((r) => r.id !== saved.id), saved]);
    setState("saved");
  }

  async function remove() {
    if (!existing || !confirm(`${t.losses.deleteReport}?`)) return;
    const { error } = await supabase.from("colony_losses").delete().eq("id", existing.id);
    if (error) return setError(t.losses.saveError);
    setReports((rs) => rs.filter((r) => r.id !== existing.id));
    setState("deleted");
  }

  const numberField = (key: keyof Form, labelText: string, help?: string) => (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{labelText}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={10000}
        placeholder="0"
        className={FIELD}
        value={form[key] as string}
        onChange={(e) => set({ [key]: e.target.value } as Partial<Form>)}
      />
      {help && <span className="mt-0.5 block text-xs text-stone-600">{help}</span>}
    </label>
  );
  const checkbox = (checked: boolean, onChange: () => void, text: string, help: string, key: string) => (
    <label key={key} className="flex items-start gap-2 rounded-lg px-1 py-1 text-sm hover:bg-stone-50">
      <input type="checkbox" className="mt-1" checked={checked} onChange={onChange} />
      <span>
        {text}
        <span className="block text-xs text-stone-600">{help}</span>
      </span>
    </label>
  );

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">{t.losses.title}</h1>
        <p className="text-sm text-stone-600">{t.losses.openUntil(label, formatDate(lossWindow(open.season, period).closes))}</p>
      </div>

      <Step n={1} title={t.losses.steps.apiary}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{t.losses.apiary}</span>
            <SelectField value={apiaryId} onChange={(e) => { setApiaryId(e.target.value); setState("idle"); }}>
              {apiaries.map((a, i) => (
                <option key={a.id} value={a.id}>{a.name || t.report.apiaryFallback(i + 1)}</option>
              ))}
            </SelectField>
            <span className="mt-1 block text-sm text-stone-600">{label}</span>
            {existing && <span className="mt-1 block text-xs text-stone-600">{t.losses.existing}</span>}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              {numberField("colonies_start", t.losses.coloniesStart[period], t.losses.coloniesStartHelp[period])}
              {!existing && prefill != null && <span className="block text-xs text-honey-700">{t.losses.prefilled}</span>}
            </div>
            {period === "winter" && numberField("colonies_wintered_as_nucs", t.losses.nucs)}
          </div>
        </div>
      </Step>

      <Step n={2} title={t.losses.steps.loss}>
        <div className="grid gap-3 sm:grid-cols-2">
          {numberField("lost_dead_or_empty", t.losses.lostDead)}
          {numberField("lost_queen_problems", t.losses.lostQueen)}
          {numberField("lost_natural_disaster", t.losses.lostDisaster, t.losses.lostDisasterHelp)}
          {numberField("merged", t.losses.merged, t.losses.mergedHelp)}
        </div>
        <p
          className="mt-4 rounded-lg border border-honey-100 bg-honey-50 px-4 py-3 text-base font-semibold text-stone-900"
          aria-live="polite"
        >
          {pct != null
            ? t.losses.result(pct.toLocaleString(t.meta.locale, { maximumFractionDigits: 1 }), totalLost(counts), counts.colonies_start)
            : <span className="text-sm font-normal text-stone-600">{t.losses.resultEmpty}</span>}
        </p>
      </Step>

      <Step n={3} title={t.losses.steps.signs}>
        <p className="mb-2 text-xs text-stone-600">{t.losses.checkAll}</p>
        <div className="space-y-1">
          {(Object.keys(t.lossSigns) as LossSign[]).map((sign) =>
            checkbox(
              form.signs.includes(sign),
              () => set({ signs: toggle(form.signs, sign) }),
              t.lossSigns[sign].label,
              t.lossSigns[sign].help,
              sign,
            ),
          )}
        </div>
      </Step>

      <Step n={4} title={t.losses.steps.causes}>
        <p className="mb-2 text-xs text-stone-600">{t.losses.checkAll}</p>
        <div className="grid gap-1 sm:grid-cols-2">
          {(Object.keys(t.lossCauses) as LossCause[]).map((cause) =>
            checkbox(
              form.suspected_causes.includes(cause),
              () => set({ suspected_causes: toggle(form.suspected_causes, cause) }),
              t.lossCauses[cause].label,
              t.lossCauses[cause].help,
              cause,
            ),
          )}
        </div>
      </Step>

      <Step n={5} title={t.losses.steps.save}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{t.losses.note}</span>
            <input className={FIELD} maxLength={1000} value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </label>
          {state === "saved" && (
            <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800" role="status">{t.losses.saved}</p>
          )}
          {state === "deleted" && (
            <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-800" role="status">{t.losses.deleted}</p>
          )}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</p>}
          {existing && (
            <button type="button" className="text-sm text-red-700 underline" onClick={remove}>
              {t.losses.deleteReport}
            </button>
          )}
        </div>
      </Step>

      <StickyActions>
        <button type="submit" disabled={state === "saving" || !apiaryId} className={PRIMARY}>
          {state === "saving" ? t.common.saving : t.losses.submit}
        </button>
      </StickyActions>
    </form>
  );
}
