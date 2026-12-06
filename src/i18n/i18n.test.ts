// Guards that all UI text lives in the language files (src/i18n), and that Norwegian and Danish have the same
// structure (keys, lists, functions).
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { nb } from "./nb";
import { da } from "./da";

const SRC = join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "i18n" ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = sourceFiles(SRC).map((path) => ({ path: relative(SRC, path), text: readFileSync(path, "utf8") }));

describe("UI text lives in src/i18n", () => {
  it("finds source files to check", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it("has no Norwegian or Danish letters outside src/i18n", () => {
    const hits = files.flatMap(({ path, text }) =>
      text.split("\n").flatMap((line, i) => (/[æøåÆØÅ]/.test(line) ? [`${path}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });

  it("has no literal JSX text or text attributes in components", () => {
    const hits = files
      .filter(({ path }) => path.endsWith(".tsx"))
      .flatMap(({ path, text }) => {
        const found: string[] = [];
        // Text between tags, e.g. <span>Lagre</span>
        for (const m of text.matchAll(/(?<!=)>([^<>{}=;()]*[A-Za-z]{2,}[^<>{}=;()]*)</g)) {
          if (m[1].trim()) found.push(`${path}: >${m[1].trim()}<`);
        }
        // Accessibility / placeholder attributes with literal text
        for (const m of text.matchAll(/\b(aria-label|title|placeholder|alt)="([^"]*[A-Za-z][^"]*)"/g)) {
          found.push(`${path}: ${m[1]}="${m[2]}"`);
        }
        return found;
      });
    expect(hits).toEqual([]);
  });
});

function emptyStrings(messages: unknown) {
  const empty: string[] = [];
  const walk = (value: unknown, key: string) => {
    if (typeof value === "string") {
      if (!value.trim() && key !== "consent.acceptSuffix") empty.push(key);
    } else if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${key}[${i}]`));
    } else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, key ? `${key}.${k}` : k);
    }
  };
  walk(messages, "");
  return empty;
}

/**
 * Differences in structure: keys missing in one language, different kinds of value (text, list, function,
 * flag), functions with a different number of parameters. Lists may differ in length (e.g. articles), but
 * their items must have the same shape.
 */
function structureDiff(a: unknown, b: unknown, path = ""): string[] {
  const kind = (v: unknown) => (Array.isArray(v) ? "list" : v === null ? "null" : typeof v);
  if (kind(a) !== kind(b)) return [`${path || "(root)"}: ${kind(a)} in nb, ${kind(b)} in da`];
  if (typeof a === "function" && typeof b === "function") {
    return a.length === b.length ? [] : [`${path}: ${a.length} vs ${b.length} parameters`];
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (!a.length || !b.length) return a.length === b.length ? [] : [`${path}: empty list in one language`];
    return [...a, ...b].flatMap((x, i) => structureDiff(a[0], x, `${path}[${i}]`));
  }
  if (a && typeof a === "object" && b && typeof b === "object") {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) => {
      const p = path ? `${path}.${k}` : k;
      if (!(k in a)) return [`${p}: missing in nb`];
      if (!(k in b)) return [`${p}: missing in da`];
      return structureDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], p);
    });
  }
  return [];
}

describe("languages", () => {
  it("nb and da have the same keys and structure", () => {
    expect(structureDiff(nb, da)).toEqual([]);
  });

  it("the check finds a missing key in either language", () => {
    expect(structureDiff({ a: "x", b: { c: "y" } }, { a: "x", b: {} })).toEqual(["b.c: missing in da"]);
    expect(structureDiff({ a: "x" }, { a: "x", extra: "y" })).toEqual(["extra: missing in nb"]);
    expect(structureDiff({ f: (n: number) => `${n}` }, { f: () => "" })).toEqual(["f: 1 vs 0 parameters"]);
  });

  it.each([
    ["nb", nb],
    ["da", da],
  ])("%s has no empty strings and twelve month names", (_, messages) => {
    expect(emptyStrings(messages)).toEqual([]);
    expect(messages.months).toHaveLength(12);
  });

  it("each language names its own html lang and locale", () => {
    expect([nb.meta.htmlLang, nb.meta.locale]).toEqual(["nb", "nb-NO"]);
    expect([da.meta.htmlLang, da.meta.locale]).toEqual(["da", "da-DK"]);
  });

  it("dates and numbers follow the language", () => {
    const d = new Date("2026-08-15T12:00:00");
    const opts = { day: "numeric", month: "long", year: "numeric" } as const;
    expect(d.toLocaleDateString(nb.meta.locale, opts)).toBe("15. august 2026");
    expect(d.toLocaleDateString(da.meta.locale, opts)).toBe("15. august 2026");
    expect(new Date("2026-05-15T12:00:00").toLocaleDateString(da.meta.locale, { month: "long" })).toBe("maj");
    expect((1234.5).toLocaleString(nb.meta.locale).replace(/\s/gu, " ")).toBe("1 234,5"); // no-break space
    expect((1234.5).toLocaleString(da.meta.locale)).toBe("1.234,5");
  });
});

describe("privacy texts while Danish is hidden", () => {
  it("the Norwegian banner and stored list do not mention Danish (that part is only shown with DANISH_ENABLED)", () => {
    const shown = [nb.about.policyUpdate.text, ...nb.about.stored].join(" ");
    expect(shown).not.toMatch(/dansk|Danmark/i);
    expect(nb.about.policyUpdate.languageText).toMatch(/dansk/);
    expect(nb.about.storedLanguage).toMatch(/dansk/);
  });
});
