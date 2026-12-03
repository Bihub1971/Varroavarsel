// Active language. Only Norwegian (bokmål) exists today.
// To add Danish: create da.ts (typed as Messages), add it below and choose the language
// (e.g. from VITE_LANG or the domain) instead of the constant.
import { nb, type Messages } from "./nb";

export type Lang = "nb";

const messages: Record<Lang, Messages> = { nb };

export const lang: Lang = "nb";
export const t: Messages = messages[lang];
export type { Messages };
