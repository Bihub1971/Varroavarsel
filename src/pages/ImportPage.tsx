import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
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
import { PRIMARY, SECONDARY, Step } from "../components/FormStep";
import ManagementNotice from "../components/ManagementNotice";
import { isTreatment } from "../lib/management";
import type { TreatmentMethod } from "../lib/types";

type MgmtNotice = { apiaryId: string; name: string; method: TreatmentMethod; start: string };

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
  const [state, setState] = useState<"idle" | "reading" | "saving" | "error">("idle");
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [mgmtNotices, setMgmtNotices] = useState<MgmtNotice[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const step2 = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);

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
      .select("id, name, management")
      .order("created_at")
      .then(({ data }) => setApiaries((data ?? []) as ApiaryRef[]));
    loadExisting();
  }, []);

  function reset() {
    setFile(null);
    setFileName("");
    setChoice(new Map());
    setUnknownNames([]);
    setState("idle");
  }

  async function readFile(f: File) {
    if (!apiaries) return;
    setSaved(null);
    setState("reading");
    const read = readImportFile(await f.text(), today, f.size);
    setFile(read);
    setFileName(f.name);
    if (read.ok) {
      const matched = matchApiaries(read.rows, apiaries);
      setChoice(new Map(matched));
      const names = new Map<string, string>();
      for (const r of read.rows) if (r.apiaryName && !matched.get(nameKey(r.apiaryName))) names.set(nameKey(r.apiaryName), r.apiaryName);
      setUnknownNames([...names].map(([key, name]) => ({ key, name })));
    } else {
      setChoice(new Map());
      setUnknownNames([]);
    }
    setState("idle");
  }

  const chooseFile = () => fileInput.current?.click();
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) readFile(f);
  };

  const plan = useMemo(() => {
    if (!file?.ok || !existing) return null;
    return markDuplicates(buildPlan(file.rows, choice), existing);
  }, [file, choice, existing]);
  const body = plan ? payload(plan) : null;
  const unresolvedCount = unknownNames.filter((n) => choice.get(n.key) === undefined).length;
  const newItems = body ? body.counts.length + body.treatments.length : 0;
  const errorRows = plan ? plan.rows.filter((r) => r.errors.length > 0) : [];
  const warningRows = plan ? plan.rows.filter((r) => r.warnings?.length && r.errors.length === 0) : [];
  const apiaryName = (id: string) => apiaries?.find((a) => a.id === id)?.name ?? "";
  const isFree = (id: string) => apiaries?.find((a) => a.id === id)?.management === "treatment_free";
  const blocked = unresolvedCount > 0 ? t.csvImport.blockedUnknown(unresolvedCount) : newItems === 0 ? t.csvImport.nothingNew : null;

  async function save() {
    if (!body || blocked) return;
    setState("saving");
    const { data, error } = await supabase.rpc("import_counts", { payload: body });
    if (error) {
      setState("error");
      return;
    }
    setSaved(data as SaveResult);
    // One suggestion per treatment-free apiary that got a treatment (latest one), as in the report form.
    const notices = new Map<string, MgmtNotice>();
    for (const x of plan?.treatments ?? [])
      if (x.status === "new" && isFree(x.apiaryId) && isTreatment(x.method)) {
        const prev = notices.get(x.apiaryId);
        if (!prev || x.start > prev.start)
          notices.set(x.apiaryId, { apiaryId: x.apiaryId, name: apiaryName(x.apiaryId), method: x.method, start: x.start });
      }
    setMgmtNotices([...notices.values()]);
    reset();
    await loadExisting();
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); // <main> is the scroll container
  }

  const select = "rounded border border-stone-300 bg-white px-2 py-1.5 text-sm";
  const th = "py-1.5 pr-3 font-medium";
  const td = "py-1.5 pr-3 align-top";

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div ref={top} className="scroll-mt-4">
        <Link to="/mine-bigarder" className="text-sm text-honey-700 underline">{t.csvImport.back}</Link>
        <h1 className="mt-1 text-xl font-bold">{t.csvImport.title}</h1>
        <p className="max-w-prose text-sm text-stone-600">{t.csvImport.intro}</p>
      </div>

      {saved && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4" role="status">
          <p className="text-base font-semibold text-emerald-900">
            ✓ {t.csvImport.saved(saved.inserted_counts, saved.inserted_treatments, saved.skipped_counts.length + saved.skipped_treatments.length)}
          </p>
          {saved.inserted_counts > 0 && <p className="mt-1 text-sm text-emerald-900">{t.report.saved}</p>}
          {mgmtNotices.length > 0 && (
            <div className="mt-3 space-y-2">
              {mgmtNotices.map((n) => (
                <ManagementNotice
                  key={n.apiaryId}
                  apiaryId={n.apiaryId}
                  apiaryName={n.name}
                  method={n.method}
                  startedOn={n.start}
                  onChanged={() =>
                    setApiaries((list) => list && list.map((a) => (a.id === n.apiaryId ? { ...a, management: "treated" } : a)))
                  }
                />
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Link to="/min-side" className={PRIMARY}>{t.csvImport.seeMySide}</Link>
            <button
              type="button"
              className={SECONDARY}
              onClick={() => {
                setSaved(null);
                step2.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                chooseFile();
              }}
            >
              {t.csvImport.importAnother}
            </button>
          </div>
        </div>
      )}

      {apiaries?.length === 0 && (
        <p className="text-stone-700">
          {t.report.needApiary} <Link to="/mine-bigarder" className="text-honey-700 underline">{t.apiaries.add}</Link>
        </p>
      )}

      {/* Step 1 */}
      <Step n={1} title={t.csvImport.step1Title}>
        <p className="mb-3 text-sm text-stone-600">{t.csvImport.step1Help}</p>
        <button type="button" onClick={downloadTemplate} className={PRIMARY}>
          <span aria-hidden className="mr-2">⬇</span>
          {t.csvImport.template}
        </button>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium text-honey-700">{t.csvImport.guideTitle}</summary>
          <p className="mt-2 break-words font-mono text-xs text-stone-700">{COLUMNS.join(";")}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700">
            {t.csvImport.guide.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </details>
      </Step>

      {/* Step 2 */}
      <div ref={step2} className="scroll-mt-4">
        <Step n={2} title={t.csvImport.step2Title}>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = ""; // the same file can be chosen again after fixing it
              if (f) readFile(f);
            }}
          />
          {file && fileName ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3">
              <p className="min-w-0 break-all text-sm">
                <span aria-hidden className="mr-2">📄</span>
                <span className="font-medium">{t.csvImport.fileInfo(fileName, file.ok ? file.rows.length : 0)}</span>
              </p>
              <button type="button" onClick={chooseFile} className="text-sm font-medium text-honey-700 underline">
                {t.csvImport.chooseOther}
              </button>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors sm:py-10 ${
                dragging ? "border-honey-600 bg-honey-50" : "border-stone-300 bg-stone-50"
              }`}
            >
              <span aria-hidden className="text-3xl">📄</span>
              <p className="text-sm text-stone-600">{dragging ? t.csvImport.dropActive : t.csvImport.dropHint}</p>
              <button type="button" onClick={chooseFile} disabled={!apiaries?.length || state === "reading"} className={PRIMARY}>
                {t.csvImport.chooseFile}
              </button>
            </div>
          )}
          {state === "reading" && <p className="mt-2 text-sm text-stone-500">{t.csvImport.reading}</p>}
          {file && !file.ok && (
            <div className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
              <p>{t.csvImport.fileErrors[file.error]}</p>
              {file.missing?.length ? <p>{t.csvImport.headerMissing(file.missing.join(", "))}</p> : null}
              {file.unknown?.length ? <p>{t.csvImport.headerUnknown(file.unknown.join(", "))}</p> : null}
            </div>
          )}
        </Step>
      </div>

      {/* Step 3 */}
      <Step n={3} title={t.csvImport.step3Title} muted={!plan}>
        {!plan || !apiaries ? (
          <p className="text-sm text-stone-500">{t.csvImport.step3Empty}</p>
        ) : (
          <div className="space-y-4">
            {unknownNames.length > 0 && (
              <section className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                <h3 className="mb-2 font-semibold">{t.csvImport.apiariesTitle}</h3>
                <ul className="space-y-2">
                  {unknownNames.map((n) => (
                    <li key={n.key} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                      <span className="sm:flex-1">{t.csvImport.unknownApiary(n.name)}</span>
                      <select
                        className={select}
                        aria-label={t.csvImport.unknownApiary(n.name)}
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
                {plan.skippedApiaryLines.length > 0 && unresolvedCount === 0 && (
                  <p className="mt-2 text-xs text-stone-700">{t.csvImport.skippedApiaryRows(plan.skippedApiaryLines.length)}</p>
                )}
              </section>
            )}

            {errorRows.length > 0 && (
              <section className="rounded-lg border border-red-200 p-3 text-sm">
                <h3 className="font-semibold text-red-800">{t.csvImport.errorsTitle(errorRows.length)}</h3>
                <p className="mb-2 text-xs text-stone-600">{t.csvImport.errorsHelp}</p>
                <ul className="space-y-1.5">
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

            {warningRows.length > 0 && (
              <section className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                <h3 className="font-semibold text-amber-900">
                  <span aria-hidden>⚠ </span>
                  {t.csvImport.warningsTitle(warningRows.length)}
                </h3>
                <p className="mb-2 text-xs text-stone-700">{t.csvImport.warningsHelp}</p>
                <ul className="space-y-1.5">
                  {warningRows.map((r) => (
                    <li key={r.line} className="flex flex-wrap gap-x-2">
                      <span className="font-medium">{t.csvImport.line(r.line)}</span>
                      <span className="text-stone-600">{[r.raw.bigard, r.raw.dato, r.raw.metode, r.raw.kube].filter(Boolean).join(" · ")}</span>
                      <span className="w-full text-amber-900">{r.warnings!.map((w) => t.csvImport.warnings[w.code]).join("; ")}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {plan.counts.length > 0 && (
              <section className="text-sm">
                <h3 className="mb-1 font-semibold">{t.csvImport.countsTitle}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[36rem] text-left">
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
                          <td className={`${td} ${STATUS_CLASS[g.status]}`}>
                            {t.csvImport.status[g.status]}
                            {g.warning && g.status !== "error" && (
                              <span className="mt-1 block w-fit rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                                <span aria-hidden>⚠ </span>
                                {t.csvImport.warnings[g.warning]}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {plan.treatments.length > 0 && (
              <section className="text-sm">
                <h3 className="mb-1 font-semibold">{t.csvImport.treatmentsTitle}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-left">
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
                          <td className={`${td} ${STATUS_CLASS[x.status]}`}>
                            {t.csvImport.status[x.status]}
                            {x.status === "new" && isFree(x.apiaryId) && isTreatment(x.method) && (
                              <span className="mt-1 block w-fit rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                                {t.treatmentFree.importBadge}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <div className="border-t border-stone-200 pt-4">
              {state === "error" && (
                <p className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{t.csvImport.saveError}</p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={save}
                  disabled={!!blocked || state === "saving"}
                  aria-describedby={blocked ? "save-blocked" : undefined}
                  className={PRIMARY}
                >
                  {state === "saving" ? t.csvImport.saving : t.csvImport.save(body?.counts.length ?? 0, body?.treatments.length ?? 0)}
                </button>
                <button type="button" onClick={reset} disabled={state === "saving"} className={SECONDARY}>
                  {t.csvImport.cancel}
                </button>
              </div>
              {blocked && (
                <p id="save-blocked" className="mt-2 text-sm text-amber-800">{blocked}</p>
              )}
            </div>
          </div>
        )}
      </Step>
    </div>
  );
}
