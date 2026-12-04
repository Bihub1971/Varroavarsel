import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { formatDate, formatNumber, todayIso } from "../lib/labels";
import {
  buildPlan,
  COLUMNS,
  markDuplicates,
  matchApiaries,
  nameKey,
  payload,
  readImportFile,
  templateCsv,
  type ApiaryChoice,
  type ApiaryRef,
  type Existing,
  type FileResult,
} from "../lib/csvImport";
import { t } from "../i18n";

type SaveResult = { inserted_counts: number; inserted_treatments: number; skipped_counts: unknown[]; skipped_treatments: unknown[] };

const SKIP = "__skip__";
const STATUS_CLASS = { new: "text-emerald-800", duplicate: "text-stone-500", error: "text-red-800" } as const;

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([templateCsv()], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = t.csvImport.templateFile;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ImportPage() {
  const today = todayIso();
  const [apiaries, setApiaries] = useState<ApiaryRef[] | null>(null);
  const [existing, setExisting] = useState<Existing | null>(null);
  const [file, setFile] = useState<FileResult | null>(null);
  const [fileName, setFileName] = useState("");
  const [choice, setChoice] = useState<ApiaryChoice>(new Map());
  const [unknownNames, setUnknownNames] = useState<{ key: string; name: string }[]>([]);
  const [state, setState] = useState<"idle" | "reading" | "saving" | "saved" | "error">("idle");
  const [result, setResult] = useState<SaveResult | null>(null);

  async function loadExisting() {
    const [c, tr] = await Promise.all([
      supabase.from("mite_counts").select("apiary_id, counted_on, method"),
      supabase.from("treatments").select("apiary_id, method, started_on"),
    ]);
    setExisting({ counts: c.data ?? [], treatments: tr.data ?? [] });
  }

  useEffect(() => {
    supabase
      .from("apiaries")
      .select("id, name")
      .order("created_at")
      .then(({ data }) => setApiaries((data ?? []) as ApiaryRef[]));
    loadExisting();
  }, []);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f || !apiaries) return;
    setState("reading");
    setResult(null);
    const read = readImportFile(await f.text(), today, f.size);
    setFile(read);
    setFileName(f.name);
    if (read.ok) {
      const matched = matchApiaries(read.rows, apiaries);
      setChoice(new Map(matched));
      const names = new Map<string, string>();
      for (const r of read.rows) if (r.apiaryName && !matched.get(nameKey(r.apiaryName))) names.set(nameKey(r.apiaryName), r.apiaryName);
      setUnknownNames([...names].map(([key, name]) => ({ key, name })));
    }
    setState("idle");
    e.target.value = ""; // the same file can be chosen again after fixing it
  }

  const plan = useMemo(() => {
    if (!file?.ok || !existing) return null;
    return markDuplicates(buildPlan(file.rows, choice), existing);
  }, [file, choice, existing]);
  const body = plan ? payload(plan) : null;
  const unresolved = unknownNames.some((n) => choice.get(n.key) === undefined);
  const errorRows = plan ? plan.rows.filter((r) => r.errors.length > 0) : [];
  const apiaryName = (id: string) => apiaries?.find((a) => a.id === id)?.name ?? "";

  async function save() {
    if (!body) return;
    setState("saving");
    const { data, error } = await supabase.rpc("import_counts", { payload: body });
    if (error) {
      setState("error");
      return;
    }
    setResult(data as SaveResult);
    setState("saved");
    setFile(null);
    await loadExisting();
  }

  const input = "w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm";
  const th = "py-1.5 pr-3 font-medium";
  const td = "py-1.5 pr-3 align-top";

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <div>
        <Link to="/mine-bigarder" className="text-sm text-honey-700 underline">{t.csvImport.back}</Link>
        <h1 className="mt-1 text-xl font-bold">{t.csvImport.title}</h1>
        <p className="max-w-prose text-sm text-stone-600">{t.csvImport.intro}</p>
      </div>

      <section className="rounded-lg border border-stone-200 bg-white p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{t.csvImport.guideTitle}</h2>
          <button type="button" onClick={downloadTemplate} className="rounded border border-honey-600 px-3 py-1.5 font-medium text-honey-700">
            {t.csvImport.template}
          </button>
        </div>
        <p className="mt-2 break-words font-mono text-xs text-stone-700">{COLUMNS.join(";")}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700">
          {t.csvImport.guide.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </section>

      {apiaries?.length === 0 ? (
        <p className="text-stone-700">
          {t.report.needApiary} <Link to="/mine-bigarder" className="text-honey-700 underline">{t.apiaries.add}</Link>
        </p>
      ) : (
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t.csvImport.chooseFile}</span>
          <input type="file" accept=".csv,text/csv" onChange={onFile} disabled={!apiaries || state === "saving"} className="text-sm" />
          {file && fileName && <span className="mt-1 block text-xs text-stone-600">{t.csvImport.fileRead(fileName)}</span>}
        </label>
      )}

      {state === "reading" && <p className="text-stone-500">{t.csvImport.reading}</p>}
      {state === "saved" && result && (
        <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">
          {t.csvImport.saved(result.inserted_counts, result.inserted_treatments, result.skipped_counts.length + result.skipped_treatments.length)}
        </p>
      )}
      {state === "error" && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{t.csvImport.saveError}</p>}

      {file && !file.ok && (
        <div className="rounded bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          <p>{t.csvImport.fileErrors[file.error]}</p>
          {file.missing?.length ? <p>{t.csvImport.headerMissing(file.missing.join(", "))}</p> : null}
          {file.unknown?.length ? <p>{t.csvImport.headerUnknown(file.unknown.join(", "))}</p> : null}
        </div>
      )}

      {plan && apiaries && (
        <>
          {unknownNames.length > 0 && (
            <section className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
              <h2 className="mb-2 font-semibold">{t.csvImport.apiariesTitle}</h2>
              <ul className="space-y-2">
                {unknownNames.map((n) => (
                  <li key={n.key} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-[12rem] flex-1">{t.csvImport.unknownApiary(n.name)}</span>
                    <select
                      className={`${input} w-auto`}
                      value={choice.get(n.key) === null ? SKIP : choice.get(n.key) ?? ""}
                      onChange={(e) => {
                        const next = new Map(choice);
                        next.set(n.key, e.target.value === SKIP ? null : e.target.value || undefined);
                        setChoice(next);
                      }}
                    >
                      <option value="">{t.csvImport.chooseApiary}</option>
                      {apiaries.map((a, i) => (
                        <option key={a.id} value={a.id}>{a.name || t.report.apiaryFallback(i + 1)}</option>
                      ))}
                      <option value={SKIP}>{t.csvImport.skipApiary}</option>
                    </select>
                  </li>
                ))}
              </ul>
              {plan.skippedApiaryLines.length > 0 && !unresolved && (
                <p className="mt-2 text-xs text-stone-700">{t.csvImport.skippedApiaryRows(plan.skippedApiaryLines.length)}</p>
              )}
            </section>
          )}

          {errorRows.length > 0 && (
            <section className="rounded-lg border border-red-200 bg-white p-3 text-sm">
              <h2 className="font-semibold text-red-800">{t.csvImport.errorsTitle(errorRows.length)}</h2>
              <p className="mb-2 text-xs text-stone-600">{t.csvImport.errorsHelp}</p>
              <ul className="space-y-1">
                {errorRows.map((r) => (
                  <li key={r.line} className="flex flex-wrap gap-x-2">
                    <span className="font-medium">{t.csvImport.line(r.line)}</span>
                    <span className="text-stone-600">{[r.raw.bigard, r.raw.dato, r.raw.metode, r.raw.kube].filter(Boolean).join(" · ")}</span>
                    <span className="w-full text-red-800">
                      {r.errors.map((e) => `${e.field}: ${t.csvImport.errors[e.code]}`).join("; ")}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {plan.counts.length > 0 && (
            <section className="overflow-x-auto rounded-lg border border-stone-200 bg-white p-3 text-sm">
              <h2 className="mb-1 font-semibold">{t.csvImport.countsTitle}</h2>
              <table className="w-full text-left">
                <thead className="text-xs text-stone-600">
                  <tr>
                    <th className={th}>{t.csvImport.col.apiary}</th>
                    <th className={th}>{t.csvImport.col.date}</th>
                    <th className={th}>{t.csvImport.col.method}</th>
                    <th className={th}>{t.csvImport.col.value}</th>
                    <th className={th}>{t.csvImport.col.colonies}</th>
                    <th className={th}>{t.csvImport.col.rows}</th>
                    <th className={th}>{t.csvImport.col.status}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.counts.map((g) => (
                    <tr key={g.key} className="border-t border-stone-100">
                      <td className={td}>{apiaryName(g.apiaryId)}</td>
                      <td className={td}>{formatDate(g.date)}</td>
                      <td className={td}>{t.methods[g.method].label}</td>
                      <td className={td}>{g.value === undefined ? "–" : `${formatNumber(g.value)} ${t.methods[g.method].unit}`}</td>
                      <td className={td}>{g.colonies}</td>
                      <td className={`${td} text-stone-500`}>{g.lines.join(", ")}</td>
                      <td className={`${td} ${STATUS_CLASS[g.status]}`}>{t.csvImport.status[g.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {plan.treatments.length > 0 && (
            <section className="overflow-x-auto rounded-lg border border-stone-200 bg-white p-3 text-sm">
              <h2 className="mb-1 font-semibold">{t.csvImport.treatmentsTitle}</h2>
              <table className="w-full text-left">
                <thead className="text-xs text-stone-600">
                  <tr>
                    <th className={th}>{t.csvImport.col.apiary}</th>
                    <th className={th}>{t.csvImport.col.treatment}</th>
                    <th className={th}>{t.csvImport.col.period}</th>
                    <th className={th}>{t.csvImport.col.rows}</th>
                    <th className={th}>{t.csvImport.col.status}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.treatments.map((x) => (
                    <tr key={x.key} className="border-t border-stone-100">
                      <td className={td}>{apiaryName(x.apiaryId)}</td>
                      <td className={td}>
                        {x.product ? t.mySide.treatmentWithProduct(t.treatments[x.method], x.product) : t.treatments[x.method]}
                      </td>
                      <td className={td}>{t.csvImport.period(formatDate(x.start), x.end ? formatDate(x.end) : null)}</td>
                      <td className={`${td} text-stone-500`}>{x.lines.join(", ")}</td>
                      <td className={`${td} ${STATUS_CLASS[x.status]}`}>{t.csvImport.status[x.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <div className="space-y-2">
            {unresolved && <p className="text-sm text-amber-800">{t.csvImport.mustChoose}</p>}
            {body && body.counts.length + body.treatments.length === 0 ? (
              <p className="text-sm text-stone-600">{t.csvImport.nothingNew}</p>
            ) : (
              <button
                type="button"
                onClick={save}
                disabled={unresolved || state === "saving" || !body}
                className="rounded bg-honey-600 px-4 py-2 font-medium text-white disabled:opacity-50"
              >
                {state === "saving" ? t.csvImport.saving : t.csvImport.save(body?.counts.length ?? 0, body?.treatments.length ?? 0)}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
