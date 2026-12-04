import { useState } from "react";
import { supabase } from "../lib/supabase";
import { formatDate } from "../lib/labels";
import { t } from "../i18n";
import type { TreatmentMethod } from "../lib/types";

type Props = {
  apiaryId: string;
  apiaryName: string;
  method: TreatmentMethod;
  startedOn: string;
  onChanged?: () => void;
};

/** Friendly suggestion to switch a "treatment-free" apiary to "treated" after a treatment was registered. */
export default function ManagementNotice({ apiaryId, apiaryName, method, startedOn, onChanged }: Props) {
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle");

  async function change() {
    setState("saving");
    const { error } = await supabase.from("apiaries").update({ management: "treated" }).eq("id", apiaryId);
    if (error) return setState("error");
    setState("done");
    onChanged?.();
  }

  if (state === "done")
    return <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">{t.treatmentFree.changed(apiaryName)}</p>;
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-stone-800" role="status">
      <p>{t.treatmentFree.changeNotice(apiaryName, t.treatments[method], formatDate(startedOn))}</p>
      <button
        type="button"
        onClick={change}
        disabled={state === "saving"}
        className="mt-2 rounded border border-honey-600 bg-white px-3 py-1.5 font-medium text-honey-700 disabled:opacity-50"
      >
        {t.treatmentFree.changeButton}
      </button>
      {state === "error" && <p className="mt-1 text-red-800">{t.treatmentFree.changeError}</p>}
    </div>
  );
}
