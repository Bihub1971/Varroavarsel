// Choice of language (pure logic, tested in lang.test.ts).
//
// Order: ?lang= in the address > choice saved in this browser > the user's profile (applied after login, in
// auth.tsx) > the browser language (Danish if it starts with "da", otherwise Norwegian).
export type Lang = "nb" | "da";

export const LANGS: readonly Lang[] = ["nb", "da"];

/** Short labels for the switch; the same in every language. */
export const LANG_LABELS: Record<Lang, string> = { nb: "NO", da: "DA" };

export const LANG_STORAGE_KEY = "varroavarsel.lang";

/** "da", "da-DK" -> da; "nb", "no", "nn", "nb-NO" -> nb; anything else -> null. */
export function parseLang(value: string | null | undefined): Lang | null {
  const v = (value ?? "").trim().toLowerCase().split(/[-_]/)[0];
  if (v === "da") return "da";
  if (v === "nb" || v === "no" || v === "nn") return "nb";
  return null;
}

export function pickLang(input: { query?: string | null; stored?: string | null; browser?: readonly string[] }): Lang {
  return (
    parseLang(input.query) ??
    parseLang(input.stored) ??
    (input.browser?.length && parseLang(input.browser[0]) === "da" ? "da" : "nb")
  );
}

export function readStoredLang(): Lang | null {
  try {
    return parseLang(localStorage.getItem(LANG_STORAGE_KEY));
  } catch {
    return null; // storage blocked (private mode, settings)
  }
}

export function storeLang(lang: Lang) {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // not saved; the choice then lasts only for this page load
  }
}
