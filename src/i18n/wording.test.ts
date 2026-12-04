// The colours describe the mite pressure, they are not treatment advice. No text in the app (legend, popups,
// Min side, About) or in the e-mails may tell anyone to treat, or call the limits "treatment thresholds".
import { describe, expect, it } from "vitest";
import { nb } from "./nb";
import { reminderEmail } from "../../supabase/functions/_shared/reminderEmail.ts";

const ADVICE: RegExp[] = [
  /\bbehandle\b/iu, // "behandle", "bør du behandle"
  /\b(?:bør|må|skal)\s+(?:du\s+|det\s+|bifolket\s+|bifolkene\s+)?behandl/iu, // "bør behandles"
  /behandlings(?:grense|terskel)|tiltaksgrense/iu,
  /\bvurder\w*\s+(?:å\s+)?behandl/iu, // "vurder behandling"
  /\btid(?:spunkt)?\s+for\s+(?:å\s+)?behandl/iu, // "riktig tidspunkt for behandling"
  /\bfølg\s+med\b/iu, // "Moderat middtrykk – følg med"
  /(?<!ingen\s)\banbefal\w*\s+(?:å\s+|om\s+)?behandl/iu, // "anbefaler behandling" (not "ingen anbefaling om behandling")
];
// Saying that the colours are NOT advice is fine: "ikke en anbefaling om å behandle", "ingen anbefaling om behandling".
const NEGATED = /\b(?:ikke\s+(?:en\s+)?|ingen\s+)anbefaling\s+om\s+(?:å\s+)?behandl\w*/giu;
const advice = (s: string) => {
  const rest = s.replace(NEGATED, "");
  return ADVICE.find((re) => re.test(rest));
};

function texts(v: unknown, path = "", out: { path: string; text: string }[] = []) {
  if (typeof v === "string") out.push({ path, text: v });
  else if (typeof v === "function") {
    const f = v as (...a: unknown[]) => unknown;
    for (const arg of [1, "x"]) {
      try {
        const r = f(...Array.from({ length: Math.max(f.length, 1) }, () => arg));
        if (typeof r === "string") out.push({ path: `${path}()`, text: r });
      } catch {
        // needs other arguments
      }
    }
  } else if (Array.isArray(v)) v.forEach((x, i) => texts(x, `${path}[${i}]`, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) texts(x, path ? `${path}.${k}` : k, out);
  return out;
}

describe("colours are not treatment advice", () => {
  it("the patterns catch advice and allow the neutral texts", () => {
    for (const bad of ["Høyt middtrykk – vurder behandling", "Bifolket bør behandles", "over behandlingsgrensen",
      "riktig tidspunkt for behandling", "Vi anbefaler behandling", "du må behandle nå",
      "Moderat middtrykk – følg med", "Dette er ikke en anbefaling, men du bør behandle"])
      expect(advice(bad), bad).toBeDefined();
    for (const ok of [nb.about.colorsNote, nb.treatmentFree.basis, "Nedfall etter behandling", "bifolk som behandles mot varroa",
      "Tegn på reinvasjon etter behandling", "Registrer behandling (valgfritt)"])
      expect(advice(ok), ok).toBeUndefined();
  });

  it("the colours are called low, moderate and high mite pressure", () => {
    expect(nb.status.labels).toMatchObject({ green: "Lavt middtrykk", orange: "Moderat middtrykk", red: "Høyt middtrykk" });
  });

  it("no text in nb.ts gives treatment advice", () => {
    const all = texts(nb);
    expect(all.length).toBeGreaterThan(200);
    expect(all.filter((x) => advice(x.text))).toEqual([]);
  });

  it("the reminder e-mails (after treatment and monthly) give no treatment advice", () => {
    const e = reminderEmail("https://varroavarsel.org", "t", [
      { apiary_id: "a1", apiary_name: "Lund", treatment_ended: "2026-08-20", due_on: "2026-09-10" },
      { apiary_id: "a2", apiary_name: "Li", kind: "monthly", treatment_ended: null, due_on: "2026-09-01" },
    ]);
    for (const part of [e.subject, e.text, e.html]) expect(advice(part), part).toBeUndefined();
  });

  it("the About page says the colours are no treatment advice", () => {
    expect(nb.about.colorsNote).toContain("Fargene er ingen anbefaling om behandling.");
  });
});
