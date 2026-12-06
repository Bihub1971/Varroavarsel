import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { PRIVACY_POLICY_VERSION } from "../lib/labels";
import { DANISH_ENABLED, t } from "../i18n";

const KEY = `varroavarsel.policyNotice.${PRIVACY_POLICY_VERSION}`;

// localStorage can throw (private mode, blocked storage): then the notice is just shown again next time.
function seen() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // ignore
  }
}

/** Short notice after login when the privacy policy changed without needing new consent. */
export default function PolicyNotice() {
  const { session, hasConsent, policyUpdated } = useAuth();
  const [closed, setClosed] = useState(seen);
  if (!session || !hasConsent || !policyUpdated || closed) return null;
  const close = () => {
    markSeen();
    setClosed(true);
  };
  return (
    <div role="status" className="border-b border-honey-100 bg-honey-50 px-4 py-3 text-sm text-stone-800">
      <div className="mx-auto flex max-w-4xl flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
        <div className="flex-1">
          <p className="font-semibold">{t.about.policyUpdate.title}</p>
          <p>
            {DANISH_ENABLED ? `${t.about.policyUpdate.languageText} ` : ""}
            {t.about.policyUpdate.text}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <Link to="/om#personvern" onClick={close} className="font-medium text-honey-700 underline">
            {t.about.policyUpdate.read}
          </Link>
          <button type="button" onClick={close} className="rounded bg-honey-600 px-3 py-1.5 font-medium text-white">
            {t.about.policyUpdate.close}
          </button>
        </div>
      </div>
    </div>
  );
}
