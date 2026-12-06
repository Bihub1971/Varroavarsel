// Writes oversettelse/dansk-tekster.csv: every Danish text next to the Norwegian one, for proofreading by a
// Danish beekeeper before the Danish launch. Includes the login e-mail and the reminder e-mails.
// Columns: nøkkel;norsk;dansk;merknad. UTF-8 with BOM and semicolons, so it opens directly in Excel/Numbers.
//
// Usage: npm run export:danish   (no network, no database; only reads the source files)
import { createServer } from "vite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Own cache dir and no dependency pre-bundling, so a running dev server's cache is left alone.
const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
  cacheDir: "node_modules/.vite-export",
  optimizeDeps: { noDiscovery: true, include: [] },
});
const load = (p) => vite.ssrLoadModule(p);
const { nb } = await load("/src/i18n/nb.ts");
const { da } = await load("/src/i18n/da.ts");
const { texts } = await load("/src/i18n/texts.ts");
const { reminderEmail } = await load("/supabase/functions/_shared/reminderEmail.ts");
await vite.close();

const MARK = /\[DA-PLASSHOLDER: [^\]]+\]/;
// Word choices the proofreader should look at (we have not changed the words ourselves).
const TERMS = [
  [/midetryk/i, "Ordvalg: «varroatryk» eller «midetryk»? Vi bruker nå «midetryk», som varroa.dk."],
  [/bundbakke/i, "Ordvalg: «bundbakke», «indskudsbakke» eller «skuffebund»?"],
  [/frameld/i, "Ordvalg: «framelde» eller «afmelde»?"],
  [/sommerbehandling eller træk/i,
    "«træk» skal bety nektartrekk/honningtrekk (høsttap regnes fra avsluttet sommerbehandling eller trekk til " +
      "innvintring). Forstår danske birøktere det slik, eller finnes et bedre ord?"],
];
const note = (path, daText) =>
  [
    MARK.test(daText) ? "PLASSHOLDER – må avklares" : "",
    ...TERMS.filter(([re]) => re.test(daText)).map(([, n]) => n),
    path.endsWith("()") ? "tekst med variabler, vist med eksempelverdier (1 eller x)" : "",
  ]
    .filter(Boolean)
    .join("; ");

// UI texts, paired by key.
const group = (list) => {
  const m = new Map();
  for (const { path, text } of list) m.set(path, [...new Set([...(m.get(path) ?? []), text])]);
  return m;
};
const nbMap = group(texts(nb));
const daMap = group(texts(da));
const rows = [];
for (const path of new Set([...nbMap.keys(), ...daMap.keys()])) {
  if (path.startsWith("meta.mapNameFields") || path === "meta.locale" || path === "meta.htmlLang") continue;
  const n = nbMap.get(path) ?? [];
  const d = daMap.get(path) ?? [];
  for (let i = 0; i < Math.max(n.length, d.length); i++) rows.push([path, n[i] ?? "", d[i] ?? "", note(path, d[i] ?? "")]);
}

// Login e-mail (one template, Norwegian or Danish by the user's language).
const tpl = readFileSync("supabase/templates/magic_link.html", "utf8");
const [daPart, nbPart] = tpl.split("{{ else }}");
const plain = (html) =>
  html
    .replace(/\{\{[^}]*\}\}/g, (m) => (m.includes("Token") ? "123456" : m.includes("ConfirmationURL") ? "" : ""))
    .replace(/<[^>]+>/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("<!doctype"));
const daLines = plain(daPart);
const nbLines = plain(nbPart);
const subject = readFileSync("supabase/config.toml", "utf8").match(/Log ind på Varroavarsel/)?.[0];
rows.push(["e-post.innlogging.emne", "Logg inn på Varroavarsel", subject ?? "", "emnefelt"]);
for (let i = 0; i < Math.max(daLines.length, nbLines.length); i++) {
  rows.push([`e-post.innlogging[${i}]`, nbLines[i] ?? "", daLines[i] ?? "", daLines[i] === "123456" ? "eksempelkode" : ""]);
}

// Reminder e-mails (after treatment, and monthly for treatment-free apiaries).
const items = [
  { apiary_id: "a1", apiary_name: "Lund", treatment_ended: "2026-08-20", due_on: "2026-09-10" },
  { apiary_id: "a2", apiary_name: "Li", kind: "monthly", treatment_ended: null, due_on: "2026-09-01" },
];
for (const [label, list] of [["etter-behandling", [items[0]]], ["maanedlig", [items[1]]], ["begge", items]]) {
  const n = reminderEmail("https://varroavarsel.org", "TOKEN", list, "nb");
  const d = reminderEmail("https://varroavarsel.org", "TOKEN", list, "da");
  rows.push([`e-post.paaminnelse.${label}.emne`, n.subject, d.subject, "eksempel med bigårdene Lund og Li"]);
  rows.push([`e-post.paaminnelse.${label}.tekst`, n.text, d.text, "eksempel med bigårdene Lund og Li"]);
}

// Term notes also for the e-mail rows.
for (const r of rows) {
  for (const [re, n] of TERMS) if (re.test(r[2]) && !r[3].includes(n)) r[3] = [r[3], n].filter(Boolean).join("; ");
}

const cell = (v) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv =
  "﻿" + [["nøkkel", "norsk", "dansk", "merknad"], ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
mkdirSync("oversettelse", { recursive: true });
writeFileSync("oversettelse/dansk-tekster.csv", csv);
console.log(`oversettelse/dansk-tekster.csv: ${rows.length} rader, ${rows.filter((r) => r[3].startsWith("PLASSHOLDER")).length} med plassholder`);
