import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { t } from "../i18n";

// Unsubscribe from reminders with the token in the e-mail link. Needs a click, so link scanners
// that open the URL do not unsubscribe people by accident.
export default function UnsubscribePage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const valid = /^[0-9a-f-]{36}$/i.test(token);
  const [state, setState] = useState<"idle" | "busy" | "done" | "invalid" | "error">(valid ? "idle" : "invalid");

  async function confirm() {
    setState("busy");
    const { data, error } = await supabase.rpc("unsubscribe_reminders", { token });
    setState(error ? "error" : data ? "done" : "invalid");
  }

  return (
    <div className="mx-auto max-w-md p-6">
      <h1 className="mb-2 text-xl font-bold">{t.unsubscribe.title}</h1>
      {state === "done" && <p role="status" className="text-green-800">{t.unsubscribe.done}</p>}
      {state === "invalid" && <p className="text-stone-700">{t.unsubscribe.invalid}</p>}
      {state === "error" && <p className="text-red-800">{t.unsubscribe.error}</p>}
      {(state === "idle" || state === "busy") && (
        <>
          <p className="mb-4 text-stone-700">{t.unsubscribe.body}</p>
          <button
            type="button"
            onClick={confirm}
            disabled={state === "busy"}
            className="rounded bg-honey-600 px-4 py-2 font-medium text-white disabled:opacity-50"
          >
            {t.unsubscribe.confirm}
          </button>
        </>
      )}
    </div>
  );
}
