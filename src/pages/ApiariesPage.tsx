import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { cellFor } from "../lib/h3";
import type { Apiary, ApiaryManagement, TreatmentMethod } from "../lib/types";
import PickerMap from "../components/PickerMap";
import ManagementNotice from "../components/ManagementNotice";
import { breakingTreatment, type TreatmentRef } from "../lib/management";
import { formatDate, todayIso } from "../lib/labels";
import { t } from "../i18n";

type Draft = {
  id?: string;
  name: string;
  colony_count: string;
  management: ApiaryManagement;
  show_sparse: boolean;
  consented_at: string | null;
  point: { lat: number; lng: number } | null;
};

const emptyDraft: Draft = {
  name: "",
  colony_count: "",
  management: "treated",
  show_sparse: false,
  consented_at: null,
  point: null,
};
const MANAGEMENTS: ApiaryManagement[] = ["treated", "treatment_free"];

/** Maps an error code from Edge Function save-apiary to a message. */
async function saveErrorMessage(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (body?.error === "outside_supported_countries") return t.apiaries.outsideCountries;
    } catch {
      /* fall through */
    }
  }
  return t.apiaries.saveError;
}

export default function ApiariesPage() {
  const [apiaries, setApiaries] = useState<Apiary[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [treatments, setTreatments] = useState<TreatmentRef[]>([]);

  const load = useCallback(async () => {
    const [{ data, error }, tr] = await Promise.all([
      supabase
        .from("apiaries")
        .select("id, name, lat, lng, h3_cell, country, colony_count, management, show_sparse, show_sparse_consented_at, created_at")
        .order("created_at"),
      supabase.from("treatments").select("apiary_id, method, started_on, ended_on"),
    ]);
    if (error) setError(t.apiaries.loadError);
    setApiaries((data ?? []) as Apiary[]);
    setTreatments((tr.data ?? []) as TreatmentRef[]);
  }, []);
  const today = todayIso();

  useEffect(() => {
    load();
  }, [load]);

  const others = useMemo(
    () => (apiaries ?? []).filter((a) => a.id !== draft?.id).map((a) => ({ lat: a.lat, lng: a.lng })),
    [apiaries, draft?.id],
  );

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft?.point) {
      setError(t.apiaries.pickFirst);
      return;
    }
    setSaving(true);
    setError(null);
    const { lat, lng } = draft.point;
    const { error } = await supabase.functions.invoke("save-apiary", {
      body: {
        id: draft.id,
        name: draft.name.trim() || null,
        lat,
        lng,
        h3_cell: cellFor(lat, lng),
        colony_count: draft.colony_count === "" ? null : Number(draft.colony_count),
        management: draft.management,
        show_sparse: draft.show_sparse,
      },
    });
    setSaving(false);
    if (error) {
      setError(await saveErrorMessage(error));
      return;
    }
    setDraft(null);
    load();
  }

  async function remove(a: Apiary) {
    if (!confirm(t.apiaries.deleteConfirm(a.name))) return;
    const { error } = await supabase.from("apiaries").delete().eq("id", a.id);
    if (error) setError(t.apiaries.deleteError);
    load();
  }

  function fillMyLocation() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setDraft((d) => d && { ...d, point: { lat: pos.coords.latitude, lng: pos.coords.longitude } }),
      () => setError(t.apiaries.locationError),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <h1 className="mb-1 text-xl font-bold">{t.apiaries.title}</h1>
      <p className="mb-2 text-sm text-stone-600">{t.apiaries.intro}</p>
      <p className="mb-4 text-sm">
        <Link to="/mine-bigarder/importer" className="font-medium text-honey-700 underline">{t.apiaries.importLink}</Link>
      </p>

      {error && <p className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {apiaries === null ? (
        <p className="text-stone-500">{t.common.loading}</p>
      ) : (
        <ul className="mb-6 divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
          {apiaries.length === 0 && <li className="p-4 text-stone-600">{t.apiaries.none}</li>}
          {apiaries.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
              {(() => {
                const hit = a.management === "treatment_free" ? breakingTreatment(treatments, a.id, today) : null;
                return hit ? (
                  <div className="order-last w-full">
                    <ManagementNotice
                      apiaryId={a.id}
                      apiaryName={a.name || t.apiaries.unnamed}
                      method={hit.method as TreatmentMethod}
                      startedOn={hit.started_on}
                      onChanged={load}
                    />
                  </div>
                ) : null;
              })()}
              <div>
                <div className="font-medium">{a.name || t.apiaries.unnamed}</div>
                <div className="text-sm text-stone-600">
                  {a.colony_count != null ? `${t.apiaries.colonies(a.colony_count)} · ` : ""}
                  {a.management === "treatment_free" ? `${t.apiaries.managementOptions.treatment_free} · ` : ""}
                  {a.lat.toFixed(4)}, {a.lng.toFixed(4)}
                </div>
              </div>
              <div className="flex gap-2 text-sm">
                <Link to={`/meld-inn?bigard=${a.id}`} className="rounded bg-honey-600 px-3 py-1.5 font-medium text-white">
                  {t.apiaries.report}
                </Link>
                <button
                  className="rounded border border-stone-300 px-3 py-1.5"
                  onClick={() =>
                    setDraft({
                      id: a.id,
                      name: a.name ?? "",
                      colony_count: a.colony_count?.toString() ?? "",
                      management: a.management ?? "treated",
                      show_sparse: a.show_sparse ?? false,
                      consented_at: a.show_sparse_consented_at ?? null,
                      point: { lat: a.lat, lng: a.lng },
                    })
                  }
                >
                  {t.common.edit}
                </button>
                <button className="rounded border border-red-200 px-3 py-1.5 text-red-700" onClick={() => remove(a)}>
                  {t.common.delete}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {draft ? (
        <form onSubmit={save} className="space-y-4 rounded-lg border border-stone-200 bg-white p-4">
          <h2 className="font-semibold">{draft.id ? t.apiaries.editTitle : t.apiaries.newTitle}</h2>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-medium">{t.apiaries.clickMap}</span>
              <button type="button" className="text-sm text-honey-700 underline" onClick={fillMyLocation}>
                {t.apiaries.useMyLocation}
              </button>
            </div>
            <PickerMap value={draft.point} others={others} onPick={(point) => setDraft({ ...draft, point })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">{t.apiaries.name}</span>
              <input
                className="w-full rounded border border-stone-300 px-3 py-2"
                maxLength={100}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">{t.apiaries.colonyCount}</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={10000}
                className="w-full rounded border border-stone-300 px-3 py-2"
                value={draft.colony_count}
                onChange={(e) => setDraft({ ...draft, colony_count: e.target.value })}
              />
            </label>
          </div>
          <fieldset>
            <legend className="mb-1 block text-sm font-medium">{t.apiaries.management}</legend>
            <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
              {MANAGEMENTS.map((m) => (
                <label key={m} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="management"
                    value={m}
                    checked={draft.management === m}
                    onChange={() => setDraft({ ...draft, management: m })}
                  />
                  {t.apiaries.managementOptions[m]}
                </label>
              ))}
            </div>
            <p className="mt-2 rounded bg-stone-50 px-2 py-1.5 text-xs text-stone-700">
              <span className="font-medium">{t.treatmentFree.definitionTitle}</span> {t.treatmentFree.definition}
            </p>
            <p className="mt-1 text-xs text-stone-600">{t.apiaries.managementHelp}</p>
          </fieldset>
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={draft.show_sparse}
                onChange={(e) => setDraft({ ...draft, show_sparse: e.target.checked })}
              />
              <span>{t.apiaries.showSparse}</span>
            </label>
            <p className="mt-2 text-xs text-stone-600">{t.apiaries.showSparseHelp}</p>
            {draft.show_sparse && draft.consented_at && (
              <p className="mt-1 text-xs text-stone-600">{t.apiaries.showSparseSince(formatDate(draft.consented_at.slice(0, 10)))}</p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving || !draft.point}
              className="rounded bg-honey-600 px-4 py-2 font-medium text-white disabled:opacity-50"
            >
              {saving ? t.common.saving : t.common.save}
            </button>
            <button type="button" className="rounded px-4 py-2 text-stone-700" onClick={() => setDraft(null)}>
              {t.common.cancel}
            </button>
          </div>
        </form>
      ) : (
        <button
          className="rounded bg-honey-600 px-4 py-2 font-medium text-white"
          onClick={() => setDraft({ ...emptyDraft })}
        >
          {t.apiaries.add}
        </button>
      )}
    </div>
  );
}
