// Active language, chosen once when the page loads (see lang.ts). Switching language saves the choice and
// reloads the page, so components can keep using the constant `t`.
import { nb, type Messages } from "./nb";
import { da } from "./da";
import { pickLang, parseLang, readStoredLang, storeLang, type Lang } from "./lang";

export type { Lang, Messages };

export const messages: Record<Lang, Messages> = { nb, da };

/**
 * Danish is only offered when enabled: always in development, in production when VITE_ENABLE_DANISH=true
 * (set after the Danish texts are proofread and the placeholders are resolved, `npm run check:danish`).
 */
export const DANISH_ENABLED: boolean = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DANISH === "true";

function detect(): Lang {
  if (typeof window === "undefined" || !DANISH_ENABLED) return "nb";
  const query = new URLSearchParams(window.location.search).get("lang");
  // A shared link with ?lang=da is a choice: remember it.
  const fromQuery = parseLang(query);
  if (fromQuery) storeLang(fromQuery);
  const stored = readStoredLang();
  return pickLang({ query, stored, browser: navigator.languages?.length ? navigator.languages : [navigator.language] });
}

export const lang: Lang = detect();
export const t: Messages = messages[lang];

/** Save the choice and reload in the new language (without ?lang= so the saved choice applies). */
export function reloadInLanguage(next: Lang) {
  storeLang(next);
  const url = new URL(window.location.href);
  url.searchParams.delete("lang");
  window.location.replace(url.toString());
}
