// Open points in the Danish texts are marked [DA-PLASSHOLDER: …]. This test lists them on every run; with
// DANISH_LAUNCH=1 (npm run check:danish) it fails while any are left, so Danish is not launched with them.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nb } from "./nb";
import { da } from "./da";
import { texts } from "./texts";

const MARK = /\[DA-PLASSHOLDER: [^\]]+\]/g;

/** Placeholders in the UI texts and in the other Danish texts (e-mails, migration comments). */
export function danishPlaceholders() {
  const ui = texts(da).flatMap((x) => [...x.text.matchAll(MARK)].map((m) => `${x.path}: ${m[0]}`));
  const files = [
    "supabase/templates/magic_link.html",
    "supabase/functions/_shared/reminderEmail.ts",
    "supabase/migrations/20261206000001_danish_thresholds.sql",
  ].flatMap((f) => {
    const text = readFileSync(join(__dirname, "../..", f), "utf8");
    return [...text.matchAll(MARK)].map((m) => `${f}: ${m[0]}`);
  });
  return [...new Set([...ui, ...files])];
}

describe("Danish placeholders", () => {
  it("are only in Danish text, never in Norwegian", () => {
    expect(texts(nb).filter((x) => x.text.includes("DA-PLASSHOLDER"))).toEqual([]);
  });

  it("are listed", () => {
    const list = danishPlaceholders();
    console.info(`Danish placeholders (${list.length}):\n  ${list.join("\n  ")}`);
    expect(list.length).toBeGreaterThanOrEqual(0);
  });

  it.runIf(process.env.DANISH_LAUNCH === "1")("none are left before the Danish launch", () => {
    expect(danishPlaceholders()).toEqual([]);
  });
});
