// The support appeal (Vipps) is only shown on the About page and through the footer link, never on the map,
// in the forms or in e-mails.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
  });

describe("support appeal", () => {
  it("is not in any e-mail or Edge Function", () => {
    for (const f of files("supabase/functions")) expect(readFileSync(f, "utf8"), f).not.toMatch(/Vipps|3487SC|bidra|Støtt/i);
  });

  it("is only used by the About page and the layout footer", () => {
    const users = files("src")
      .filter((f) => !f.startsWith(join("src", "i18n")))
      .filter((f) => /t\.about\.support|t\.footer\.support|#bidra/.test(readFileSync(f, "utf8")));
    expect(users.sort()).toEqual([join("src", "components", "Layout.tsx"), join("src", "pages", "AboutPage.tsx")]);
  });
});
