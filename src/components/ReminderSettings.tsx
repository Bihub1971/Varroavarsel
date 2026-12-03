import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { formatDate } from "../lib/labels";
import { t } from "../i18n";

type Settings = { enabled: boolean; consented_at: string | null; stored: boolean };

/** Opt-in for e-mail reminders (explicit consent; consent time is set by the database). */
export default function ReminderSettings() {
  const { session } = useAuth();
  const user = session?.user;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    supabase
      .from("reminder_settings")
      .select("enabled, consented_at")
      .maybeSingle()
      .then(({ data }) =>
        setSettings(data ? { ...(data as Omit<Settings, "stored">), stored: true } : { enabled: false, consented_at: null, stored: false }),
      );
  }, []);

  async function save(enabled: boolean) {
    if (!user) return;
    setBusy(true);
    setError(false);
    // Users may only insert their row once and then change "enabled" (column grants), so no upsert.
    const table = supabase.from("reminder_settings");
    const query = settings?.stored
      ? table.update({ enabled }).eq("user_id", user.id)
      : table.insert({ user_id: user.id, enabled });
    const { data, error: e } = await query.select("enabled, consented_at").single();
    setBusy(false);
    if (e) return setError(true);
    setSettings({ ...(data as Omit<Settings, "stored">), stored: true });
    setConsent(false);
  }

  if (!settings) return null;

  return (
    <section className="rounded-lg border border-stone-200 bg-white p-3 text-sm">
      <h2 className="font-semibold">{t.reminders.title}</h2>
      <p className="mt-1 text-stone-700">{t.reminders.body}</p>
      {settings.enabled ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="font-medium text-green-800">
            {t.reminders.on} {settings.consented_at && t.reminders.since(formatDate(settings.consented_at.slice(0, 10)))}
          </span>
          <button type="button" className="text-red-700 underline" disabled={busy} onClick={() => save(false)}>
            {t.reminders.turnOff}
          </button>
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span className="text-xs text-stone-700">{t.reminders.consent}</span>
          </label>
          <button
            type="button"
            className="rounded bg-honey-600 px-3 py-1.5 font-medium text-white disabled:opacity-50"
            disabled={!consent || busy}
            onClick={() => save(true)}
          >
            {t.reminders.turnOn}
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-red-800">{t.reminders.saveError}</p>}
    </section>
  );
}
