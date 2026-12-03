// Guards that all UI text lives in the language files (src/i18n), so Danish can be added later.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { nb } from "./nb";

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

describe("nb", () => {
  it("has no empty strings", () => {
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
    walk(nb, "");
    expect(empty).toEqual([]);
  });

  it("has twelve month names", () => {
    expect(nb.months).toHaveLength(12);
  });
});
