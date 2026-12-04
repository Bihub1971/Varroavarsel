import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { COUNT_METHOD_INPUT, todayIso } from "../lib/labels";
import { t } from "../i18n";
import type { Apiary, CountMethod, TreatmentMethod } from "../lib/types";

type ApiaryOption = Pick<Apiary, "id" | "name">;

export default function ReportPage() {
  const [params] = useSearchParams();
  const [apiaries, setApiaries] = useState<ApiaryOption[] | null>(null);
  const [apiaryId, setApiaryId] = useState(params.get("bigard") ?? "");
  const [countedOn, setCountedOn] = useState(todayIso());
  const [method, setMethod] = useState<CountMethod>("natural_drop");
  const [value, setValue] = useState("");
  const [colonies, setColonies] = useState("1");
  const [collapsed, setCollapsed] = useState(false);
  const [note, setNote] = useState("");
  const [withTreatment, setWithTreatment] = useState(false);
  const [tMethod, setTMethod] = useState<TreatmentMethod>("formic");
  const [tStart, setTStart] = useState("");
  const [tEnd, setTEnd] = useState("");
  const [tProduct, setTProduct] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from("apiaries")
      .select("id, name")
      .order("created_at")
      .then(({ data }) => {
        const list = (data ?? []) as ApiaryOption[];
        setApiaries(list);
        setApiaryId((cur) => (cur && list.some((a) => a.id === cur) ? cur : (list[0]?.id ?? "")));
      });
  }, []);

  const info = { ...t.methods[method], ...COUNT_METHOD_INPUT[method] };
  const today = todayIso();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const v = Number(value.replace(",", "."));
    if (!Number.isFinite(v) || v < 0 || (info.max != null && v > info.max)) {
      setError(info.max != null ? t.report.valueRange(info.max) : t.report.valueMin);
      return;
    }
    if (withTreatment && tEnd && tStart && tEnd < tStart) {
      setError(t.report.endBeforeStart);
      return;
    }
    setState("saving");

    const { error: countError } = await supabase.from("mite_counts").insert({
      apiary_id: apiaryId,
      counted_on: countedOn,
      method,
      value: v,
      colonies_counted: Math.max(1, Number(colonies) || 1),
      colony_collapsed_or_robbed: collapsed,
      note: note.trim() || null,
    });
    if (countError) {
      setState("error");
      setError(t.report.saveError);
      return;
    }

    if (withTreatment && tStart) {
      const { error: tError } = await supabase.from("treatments").insert({
        apiary_id: apiaryId,
        method: tMethod,
        started_on: tStart,
        ended_on: tEnd || null,
        product: tProduct.trim() || null,
      });
      if (tError) {
        setState("error");
        setError(t.report.treatmentError);
        return;
      }
    }

    setState("saved");
    setValue("");
    setNote("");
    setCollapsed(false);
    setWithTreatment(false);
    setTStart("");
    setTEnd("");
    setTProduct("");
  }

  if (apiaries === null) return <p className="p-6 text-stone-500">{t.common.loading}</p>;

  if (apiaries.length === 0) {
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="mb-2 text-xl font-bold">{t.report.title}</h1>
        <p className="mb-4 text-stone-700">{t.report.needApiary}</p>
        <Link to="/mine-bigarder" className="rounded bg-honey-600 px-4 py-2 font-medium text-white">
          {t.apiaries.add}
        </Link>
      </div>
    );
  }

  const input = "w-full rounded border border-stone-300 px-3 py-2";

  return (
    <form onSubmit={submit} className="mx-auto max-w-md space-y-3 p-4">
      <h1 className="text-xl font-bold">{t.report.title}</h1>

      {state === "saved" && (
        <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-800" role="status">
          {t.report.saved}{" "}
          <Link to="/min-side" className="font-medium underline">{t.report.seeMySide}</Link>
        </p>
      )}
      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t.report.apiary}</span>
          <select className={input} value={apiaryId} onChange={(e) => setApiaryId(e.target.value)} required>
            {apiaries.map((a, i) => (
              <option key={a.id} value={a.id}>
                {a.name || t.report.apiaryFallback(i + 1)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t.report.date}</span>
          <input type="date" className={input} value={countedOn} max={today} required onChange={(e) => setCountedOn(e.target.value)} />
        </label>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">{t.report.method}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(COUNT_METHOD_INPUT) as CountMethod[]).map((m) => (
            <label
              key={m}
              className={`cursor-pointer rounded border px-2 py-2 text-center text-sm ${
                method === m ? "border-honey-600 bg-honey-50 font-medium text-honey-700" : "border-stone-300 bg-white"
              }`}
            >
              <input type="radio" name="method" value={m} className="sr-only" checked={method === m} onChange={() => setMethod(m)} />
              {t.methods[m].label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-stone-600">{info.help}</p>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t.report.value(info.unit)}</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={info.max}
            step={info.step}
            className={input}
            value={value}
            required
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t.report.coloniesCounted}</span>
          <input type="number" inputMode="numeric" min={1} className={input} value={colonies} onChange={(e) => setColonies(e.target.value)} />
        </label>
      </div>
      {Number(colonies) > 1 && <p className="-mt-2 text-xs text-stone-600">{t.report.averageHint}</p>}

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={collapsed} onChange={(e) => setCollapsed(e.target.checked)} />
        {t.report.collapsed}
      </label>

      <details open={withTreatment} onToggle={(e) => setWithTreatment((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer text-sm font-medium text-honey-700">{t.report.treatmentToggle}</summary>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <label className="col-span-3 block">
            <span className="mb-1 block text-xs font-medium">{t.report.treatment}</span>
            <select className={input} value={tMethod} onChange={(e) => setTMethod(e.target.value as TreatmentMethod)}>
              {(Object.keys(t.treatments) as TreatmentMethod[]).map((m) => (
                <option key={m} value={m}>{t.treatments[m]}</option>
              ))}
            </select>
          </label>
          <label className="col-span-3 block">
            <span className="mb-1 block text-xs font-medium">{t.report.product}</span>
            <input
              className={input}
              maxLength={100}
              value={tProduct}
              placeholder={t.report.productPlaceholder}
              onChange={(e) => setTProduct(e.target.value)}
            />
          </label>
          <label className="col-span-3 block sm:col-span-1">
            <span className="mb-1 block text-xs font-medium">{t.report.started}</span>
            <input type="date" className={input} value={tStart} max={today} required={withTreatment} onChange={(e) => setTStart(e.target.value)} />
          </label>
          <label className="col-span-3 block sm:col-span-2">
            <span className="mb-1 block text-xs font-medium">{t.report.ended}</span>
            <input type="date" className={input} value={tEnd} min={tStart || undefined} max={today} onChange={(e) => setTEnd(e.target.value)} />
          </label>
        </div>
      </details>

      <label className="block">
        <span className="mb-1 block text-sm font-medium">{t.report.note}</span>
        <input className={input} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      <button
        type="submit"
        disabled={state === "saving" || !apiaryId}
        className="w-full rounded bg-honey-600 px-4 py-2.5 font-medium text-white disabled:opacity-50"
      >
        {state === "saving" ? t.common.saving : t.report.submit}
      </button>
    </form>
  );
}
