import { DANISH_ENABLED, lang, reloadInLanguage, t } from "../i18n";
import { LANGS, LANG_LABELS, type Lang } from "../i18n/lang";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";

// NO | DA in the header, visible on every screen size. Saves the choice in this browser and, when signed in,
// on the profile (so the login e-mail and reminders use it), then reloads the page in the new language.
export default function LanguageSwitch() {
  const { session } = useAuth();
  if (!DANISH_ENABLED) return null;
  async function choose(next: Lang) {
    if (next === lang) return;
    if (session) await supabase.auth.updateUser({ data: { lang: next } }).catch(() => undefined);
    reloadInLanguage(next);
  }
  return (
    <div role="group" aria-label={t.nav.language} className="flex shrink-0 overflow-hidden rounded border border-stone-300 text-xs font-semibold">
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === lang}
          aria-label={t.nav.languageNames[l]}
          onClick={() => choose(l)}
          className={`px-2 py-1.5 ${l === lang ? "bg-honey-700 text-white" : "bg-white text-stone-700 hover:bg-stone-100"}`}
        >
          {LANG_LABELS[l]}
        </button>
      ))}
    </div>
  );
}
