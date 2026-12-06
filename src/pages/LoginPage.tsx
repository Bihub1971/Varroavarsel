import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { rememberPendingConsent, useAuth } from "../lib/auth";
import { FIELD, PRIMARY, SECONDARY } from "../components/FormStep";
import { cleanCode, OTP_LENGTH } from "../lib/otp";
import { DANISH_ENABLED, lang, t } from "../i18n";


type SendState = "idle" | "sending" | "sent" | "error";
type CodeState = "idle" | "checking" | "invalid" | "error";
type ResendState = "idle" | "sending" | "sent" | "wait" | "error";

export default function LoginPage() {
  const { session } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/mine-bigarder";
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<SendState>("idle");
  const [code, setCode] = useState("");
  const [codeState, setCodeState] = useState<CodeState>("idle");
  const [resendState, setResendState] = useState<ResendState>("idle");

  if (session) return <Navigate to={from} replace />;

  // The e-mail has both a link and a six-digit code. The code is for people whose link opens in another
  // browser (e.g. from the Facebook or Messenger in-app browser), where the session would end up.
  const sendEmail = () =>
    supabase.auth.signInWithOtp({
      email: email.trim(),
      // lang is stored on a new user's profile, so their first e-mail is in their language. Only when Danish is
      // enabled: until then nothing about the language is stored (the privacy policy says so).
      options: { emailRedirectTo: `${window.location.origin}${from}`, ...(DANISH_ENABLED ? { data: { lang } } : {}) },
    });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!consent) return;
    setState("sending");
    rememberPendingConsent();
    const { error } = await sendEmail();
    setState(error ? "error" : "sent");
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (code.length !== OTP_LENGTH) return;
    setCodeState("checking");
    setResendState("idle");
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "email" });
    if (!error) return; // the session arrives through onAuthStateChange and this page redirects
    setCodeState(error.code === "otp_expired" || error.status === 403 ? "invalid" : "error");
  }

  async function resend() {
    setResendState("sending");
    const { error } = await sendEmail();
    if (error) {
      setResendState(error.status === 429 || error.code === "over_email_send_rate_limit" ? "wait" : "error");
      return;
    }
    setCode("");
    setCodeState("idle");
    setResendState("sent");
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

        <form onSubmit={verify} className="mt-5 space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-sm text-stone-700">{t.login.codeHint}</p>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{t.login.codeLabel}</span>
            <input
              className={`${FIELD} text-center font-mono text-2xl tracking-[0.4em]`}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={OTP_LENGTH + 2}
              value={code}
              aria-invalid={codeState === "invalid"}
              onChange={(e) => {
                setCode(cleanCode(e.target.value));
                if (codeState !== "checking") setCodeState("idle");
              }}
            />
          </label>
          {(codeState === "invalid" || codeState === "error") && (
            <div className="space-y-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
              <p>{codeState === "invalid" ? t.login.codeInvalid : t.login.codeError}</p>
            </div>
          )}
          <button type="submit" className={PRIMARY} disabled={code.length !== OTP_LENGTH || codeState === "checking"}>
            {codeState === "checking" ? t.login.codeChecking : t.login.codeSubmit}
          </button>
          {(codeState === "invalid" || resendState !== "idle") && (
            <button type="button" className={SECONDARY} onClick={resend} disabled={resendState === "sending"}>
              {resendState === "sending" ? t.login.resending : t.login.resend}
            </button>
          )}
          {resendState === "sent" && (
            <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800" role="status">{t.login.resent}</p>
          )}
          {resendState === "wait" && (
            <p className="rounded-lg bg-honey-50 px-3 py-2 text-sm text-stone-800" role="alert">{t.login.resendWait}</p>
          )}
          {resendState === "error" && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{t.login.sendError}</p>
          )}
        </form>

        <button
          className="mt-4 text-sm text-honey-700 underline"
          onClick={() => {
            setState("idle");
            setCode("");
            setCodeState("idle");
            setResendState("idle");
          }}
        >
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
