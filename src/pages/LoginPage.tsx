import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { rememberPendingConsent, useAuth } from "../lib/auth";
import { t } from "../i18n";

export default function LoginPage() {
  const { session } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/mine-bigarder";
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  if (session) return <Navigate to={from} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!consent) return;
    setState("sending");
    rememberPendingConsent();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}${from}` },
    });
    setState(error ? "error" : "sent");
  }

  if (state === "sent") {
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="mb-3 text-xl font-bold">{t.login.sentTitle}</h1>
        <p className="text-stone-700">
          {t.login.sentPrefix}
          <strong>{email}</strong>
          {t.login.sentSuffix}
        </p>
        <button className="mt-4 text-sm text-honey-700 underline" onClick={() => setState("idle")}>
          {t.login.otherEmail}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md p-6">
      <h1 className="mb-1 text-xl font-bold">{t.login.title}</h1>
      <p className="mb-5 text-stone-600">{t.login.intro}</p>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t.login.email}</span>
          <input
            type="email"
            required
            autoComplete="email"
            className="w-full rounded border border-stone-300 px-3 py-2"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>
            {t.consent.acceptPrefix}
            <Link to="/om#personvern" className="text-honey-700 underline">{t.consent.policyLink}</Link>
            {t.login.consentSuffix}
          </span>
        </label>
        {state === "error" && <p className="text-sm text-red-700">{t.login.sendError}</p>}
        <button
          type="submit"
          disabled={!consent || state === "sending"}
          className="w-full rounded bg-honey-600 px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {state === "sending" ? t.login.sending : t.login.send}
        </button>
      </form>
    </div>
  );
}
