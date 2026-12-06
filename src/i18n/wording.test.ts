// The colours describe the mite pressure, they are not treatment advice. No text in the app (legend, popups,
// Min side, About) or in the e-mails may tell anyone to treat, or call the limits "treatment thresholds".
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nb } from "./nb";
import { da } from "./da";
import { texts } from "./texts";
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

// Danish: the same rule. Includes the action advice in the Danish source («Der skal straks laves en
// behandling», «Sæt ind med en tidlig forårsbehandling»), which must never be copied into the app.
const ADVICE_DA: RegExp[] = [
  /\bbehandle\b/iu, // "behandle", "du bør behandle"
  /\bbehandl\b/iu, // imperative: "behandl nu"
  /\b(?:bør|skal|må)\s+(?:du\s+|der\s+|det\s+|bifamilien\s+|bifamilierne\s+)?(?:straks\s+)?(?:behandl|laves\s+en\s+behandl|foretages\s+en\s+behandl)/iu,
  /\bstraks\b/iu,
  /\bsæt\s+ind\b/iu,
  /\bovervej\w*\s+(?:at\s+)?behandl/iu, // "overvej behandling"
  /\btid(?:spunkt)?\s+(?:til|for)\s+(?:at\s+)?behandl/iu,
  /\bhold\s+øje\s+med\b/iu, // like "følg med"
  /behandlings(?:grænse|tærsk)|indsatsgrænse|skadetærsk/iu, // also "skadetærsklen"
  /\btidlig\s+forårsbehandling\b/iu,
  /(?<!ingen\s)\banbefal\w*\s+(?:at\s+|om\s+)?behandl/iu,
];
const NEGATED_DA = /\b(?:ikke\s+(?:en\s+)?|ingen\s+)anbefaling\s+om\s+(?:at\s+)?behandl\w*/giu;
const adviceDa = (s: string) => {
  const rest = s.replace(NEGATED_DA, "");
  return ADVICE_DA.find((re) => re.test(rest));
};

describe("Danish: colours are not treatment advice", () => {
  it("the patterns catch Danish advice, including the source's own, and allow the neutral texts", () => {
    for (const bad of ["Der skal straks laves en behandling", "Sæt ind med en tidlig forårsbehandling",
      "Højt varroatryk – overvej behandling", "Behandl nu", "Bifamilien bør behandles", "over behandlingsgrænsen",
      "Moderat varroatryk – hold øje med det", "Det er tid til at behandle", "Vi anbefaler behandling",
      "du skal behandle", "over skadetærsklen"])
      expect(adviceDa(bad), bad).toBeDefined();
    for (const ok of [da.about.colorsNote, da.treatmentFree.basis, "Nedfald efter behandling",
      "bifamilier, der behandles mod varroa", "Registrér behandling (valgfrit)", "Behandler mod varroa",
      da.mySide.treatmentDrop.byCountry.DK.levels.highSummer, "Overvej strategien."])
      expect(adviceDa(ok), ok).toBeUndefined();
  });

  it("the colours are called low, moderate and high varroa pressure", () => {
    expect(da.status.labels).toMatchObject({ green: "Lavt varroatryk", orange: "Moderat varroatryk", red: "Højt varroatryk" });
  });

  it("no text in da.ts gives treatment advice", () => {
    const all = texts(da);
    expect(all.length).toBeGreaterThan(200);
    expect(all.filter((x) => adviceDa(x.text))).toEqual([]);
  });

  it("the Danish reminder e-mails give no treatment advice", () => {
    const e = reminderEmail(
      "https://varroavarsel.org",
      "t",
      [
        { apiary_id: "a1", apiary_name: "Lund", treatment_ended: "2026-08-20", due_on: "2026-09-10" },
        { apiary_id: "a2", apiary_name: "Li", kind: "monthly", treatment_ended: null, due_on: "2026-09-01" },
      ],
      "da",
    );
    for (const part of [e.subject, e.text, e.html]) expect(adviceDa(part), part).toBeUndefined();
  });

  it("the Danish login e-mail gives no treatment advice", () => {
    const html = readFileSync(join(__dirname, "../../supabase/templates/magic_link.html"), "utf8");
    expect(adviceDa(html)).toBeUndefined();
    expect(advice(html)).toBeUndefined();
  });

  it("the Danish About page says the colours are no treatment advice", () => {
    expect(da.about.colorsNote).toContain("Farverne er ingen anbefaling om behandling.");
  });
});
