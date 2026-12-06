import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { ACCEPTED_CONSENT_VERSIONS, PRIVACY_POLICY_VERSION } from "./labels";
import { DANISH_ENABLED, lang, reloadInLanguage } from "../i18n";
import { parseLang, readStoredLang } from "../i18n/lang";

const PENDING_CONSENT_KEY = "varroavarsel.pendingConsent";

type AuthState = {
  session: Session | null;
  loading: boolean;
  /** null while unknown, true/false once checked for the signed-in user */
  hasConsent: boolean | null;
  /** Consented to an earlier accepted version only: show the short update notice. */
  policyUpdated: boolean;
  giveConsent: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/** Called on the login page when the user ticks the consent box and requests a link. */
export function rememberPendingConsent() {
  localStorage.setItem(PENDING_CONSENT_KEY, PRIVACY_POLICY_VERSION);
}

async function insertConsent(userId: string) {
  const { error } = await supabase
    .from("consents")
    .upsert(
      { user_id: userId, policy_version: PRIVACY_POLICY_VERSION },
      { onConflict: "user_id,policy_version", ignoreDuplicates: true },
    );
  if (error) throw error;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasConsent, setHasConsent] = useState<boolean | null>(null);
  const [policyUpdated, setPolicyUpdated] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  const profileLang = parseLang(session?.user.user_metadata?.lang as string | undefined);

  // Language on the profile (user_metadata.lang, also read by the login e-mail template):
  // a choice made in this browser is copied to the profile; without one, the profile's language is used.
  useEffect(() => {
    if (!userId || !DANISH_ENABLED) return;
    if (readStoredLang() === null && profileLang && profileLang !== lang) {
      reloadInLanguage(profileLang);
    } else if (profileLang !== lang) {
      void supabase.auth.updateUser({ data: { lang } });
    }
  }, [userId, profileLang]);

  useEffect(() => {
    if (!userId) {
      setHasConsent(null);
      setPolicyUpdated(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("consents")
        .select("policy_version")
        .eq("user_id", userId)
        .in("policy_version", ACCEPTED_CONSENT_VERSIONS);
      if (cancelled) return;
      if (!error && data && data.length > 0) {
        setPolicyUpdated(!data.some((c) => c.policy_version === PRIVACY_POLICY_VERSION));
        setHasConsent(true);
        return;
      }
      // Consent ticked on the login page in this browser: store it now.
      if (localStorage.getItem(PENDING_CONSENT_KEY) === PRIVACY_POLICY_VERSION) {
        try {
          await insertConsent(userId);
          localStorage.removeItem(PENDING_CONSENT_KEY);
          if (!cancelled) setHasConsent(true);
          return;
        } catch {
          /* fall through to consent gate */
        }
      }
      if (!cancelled) setHasConsent(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const giveConsent = useCallback(async () => {
    if (!userId) return;
    await insertConsent(userId);
    setHasConsent(true);
  }, [userId]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  return (
    <AuthContext.Provider value={{ session, loading, hasConsent, policyUpdated, giveConsent, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
