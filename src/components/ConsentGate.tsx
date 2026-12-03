import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { t } from "../i18n";

export default function ConsentGate() {
  const { giveConsent, signOut } = useAuth();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="mx-auto max-w-md p-6">
      <h1 className="mb-3 text-xl font-bold">{t.consent.title}</h1>
      <p className="mb-4 text-stone-700">{t.consent.intro}</p>
      <label className="mb-4 flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>
          {t.consent.acceptPrefix}
          <Link to="/om#personvern" className="text-honey-700 underline">{t.consent.policyLink}</Link>
          {t.consent.acceptSuffix}
        </span>
      </label>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button
          disabled={!checked}
          className="rounded bg-honey-600 px-4 py-2 font-medium text-white disabled:opacity-50"
          onClick={() => giveConsent().catch(() => setError(t.consent.saveError))}
        >
          {t.consent.continue}
        </button>
        <button className="rounded px-4 py-2 text-stone-700" onClick={signOut}>
          {t.nav.logout}
        </button>
      </div>
    </div>
  );
}
