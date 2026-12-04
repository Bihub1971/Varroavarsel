import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { FIELD, PRIMARY, SelectField } from "./FormStep";
import { t } from "../i18n";

export const FEEDBACK_MAX_LENGTH = 2000;
const CATEGORIES = ["suggestion", "bug", "privacy", "other"] as const;
type Category = (typeof CATEGORIES)[number];

/**
 * Feedback form at the bottom of Min side. The row is stored with RLS (own rows only, never readable through
 * the API); notify-feedback then e-mails it to the contact address. The database allows 5 per 24 hours.
 */
export default function FeedbackForm() {
  const { session } = useAuth();
  const [message, setMessage] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "limit" | "error">("idle");

  if (!session) return null;
  const trimmed = message.trim();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!trimmed || trimmed.length > FEEDBACK_MAX_LENGTH) return;
    setState("sending");
    const { error } = await supabase
      .from("feedback")
      .insert({ user_id: session!.user.id, category: category || null, message: trimmed });
    if (error) {
      setState(error.hint === "feedback_rate_limit" ? "limit" : "error");
      return;
    }
    // Stored: the e-mail is best effort. If it fails, the next call sends what is still unsent.
    await supabase.functions.invoke("notify-feedback", { body: {} }).catch(() => undefined);
    setMessage("");
    setCategory("");
    setState("sent");
  }

  return (
    <section id="innspill" className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5">
      <h2 className="mb-1 text-lg font-semibold">{t.feedback.title}</h2>
      <p className="mb-3 text-sm text-stone-600">{t.feedback.intro}</p>
      <form onSubmit={submit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t.feedback.category}</span>
          <SelectField value={category} onChange={(e) => setCategory(e.target.value as Category | "")}>
            <option value="">{t.feedback.noCategory}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t.feedback.categories[c]}
              </option>
            ))}
          </SelectField>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t.feedback.message}</span>
          <textarea
            className={`${FIELD} min-h-32`}
            value={message}
            maxLength={FEEDBACK_MAX_LENGTH}
            required
            onChange={(e) => {
              setMessage(e.target.value);
              if (state !== "sending") setState("idle");
            }}
          />
          <span className="mt-1 block text-right text-xs text-stone-500">
            {t.feedback.counter(message.length, FEEDBACK_MAX_LENGTH)}
          </span>
        </label>
        <p className="text-xs text-stone-600">{t.feedback.privacyNote}</p>
        {state === "sent" && (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800" role="status">
            {t.feedback.sent}
          </p>
        )}
        {state === "limit" && (
          <p className="rounded-lg bg-honey-50 px-3 py-2 text-sm text-stone-800" role="alert">
            {t.feedback.limit}
          </p>
        )}
        {state === "error" && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {t.feedback.error}
          </p>
        )}
        <button type="submit" className={PRIMARY} disabled={!trimmed || state === "sending"}>
          {state === "sending" ? t.feedback.sending : t.feedback.submit}
        </button>
      </form>
    </section>
  );
}
