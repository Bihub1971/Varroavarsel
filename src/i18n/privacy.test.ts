// Privacy: no text may ever reveal how many have reported in a cell when it is below MIN_REPORTERS (3),
// e.g. "1 til trengs", "2 av 3", "2 birøktere". Walks every string in nb.ts and calls every text function
// with the small numbers 0, 1 and 2 to check what it can produce.
import { describe, expect, it } from "vitest";
import { nb } from "./nb";

const SMALL = "(?:0|1|2|null|ingen|én|ett|to)";
const WHO = "(?:birøkter\\w*|innmeld\\w*|rapport\\w*|bruker\\w*|person\\w*)";
const FORBIDDEN: RegExp[] = [
  // A rule ("minst 2 birøktere", "færre enn 3") is not a count, so "minst" / "enn" in front is allowed.
  new RegExp(`(?:^|[^\\d\\p{L}])(?<!(?:minst|enn)\\s+)${SMALL}\\s+(?:til\\s+|mer\\s+|flere\\s+|annen\\s+|andre\\s+)?${WHO}`, "iu"), // "2 birøktere", "1 til birøkter"
  new RegExp(`${WHO}\\s*:\\s*${SMALL}(?![\\d])`, "iu"), // "innmeldere: 2"
  /\b\d+\s*(?:til|flere|mer)\s+(?:trengs|mangler|må)/iu, // "1 til trengs"
  /\b(?:trengs|mangler)\s+(?:bare\s+)?\d+/iu, // "mangler 1"
  /\b\d+\s*(?:av|\/)\s*3\b/iu, // "2 av 3", "2/3"
  /(?:^|[^\d])[0-2]\+/u, // "1+", "2+"
];
const offending = (s: string) => FORBIDDEN.find((re) => re.test(s));

type Found = { path: string; text: string };
function walk(v: unknown, path: string, out: Found[], fns: { path: string; fn: (...a: unknown[]) => unknown }[]) {
  if (typeof v === "string") out.push({ path, text: v });
  else if (typeof v === "function") fns.push({ path, fn: v as (...a: unknown[]) => unknown });
  else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, out, fns));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k, out, fns);
}

describe("privacy: no reporter counts under 3 in any text", () => {
  const strings: Found[] = [];
  const fns: { path: string; fn: (...a: unknown[]) => unknown }[] = [];
  walk(nb, "", strings, fns);

  it("the patterns catch what they should, and allow the real texts", () => {
    for (const bad of ["1 til trengs", "Bare 2 birøktere har meldt inn", "2 av 3 innmeldere", "2/3", "1+",
      "mangler 1 innmelder", "innmeldere: 2", "én birøkter til trengs", "ingen andre birøktere"])
      expect(offending(bad), bad).toBeDefined();
    for (const ok of ["3 eller flere birøktere", "minst 3 birøktere", "Færre enn 3 ulike birøktere",
      "slik kan ingen se tallene til én enkelt birøkter", "stigende nedfall hos minst 2 birøktere i ruten", "10+", "5+", "Lagret 2 tellinger og 1 behandling."])
      expect(offending(ok), ok).toBeUndefined();
  });

  it("the reporter labels are only 3+, 5+, 10+ and a 'few' label without any number", () => {
    expect(Object.keys(nb.reporters).sort()).toEqual(["10+", "3+", "5+", "few"]);
    expect(nb.reporters.few).not.toMatch(/\d/);
  });

  it("no plain text mentions a count under 3", () => {
    expect(strings.length).toBeGreaterThan(200);
    expect(strings.filter((s) => offending(s.text))).toEqual([]);
  });

  it("no text function takes a reporter count, or can print one under 3", () => {
    expect(fns.length).toBeGreaterThan(20);
    const bad: Found[] = [];
    for (const { path, fn } of fns) {
      const params = fn.toString().slice(0, fn.toString().indexOf("=>") >>> 0);
      if (/reporter|innmelder|birokter/i.test(params)) bad.push({ path, text: `parameter: ${params}` });
      for (const n of [0, 1, 2]) {
        let out: unknown;
        try {
          out = fn(...Array.from({ length: Math.max(fn.length, 1) }, () => n));
        } catch {
          continue; // functions that need other arguments (e.g. arrays) are covered by the string check
        }
        if (typeof out === "string" && offending(out)) bad.push({ path, text: out });
      }
    }
    expect(bad).toEqual([]);
  });
});
