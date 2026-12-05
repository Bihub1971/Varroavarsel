// Sharing preview: Open Graph tags in index.html and the image in public/.
import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";

const html = readFileSync("index.html", "utf8");
const meta = (attr: "property" | "name", key: string) =>
  html.match(new RegExp(`<meta ${attr}="${key.replace(/[:.]/g, "\\$&")}" content="([^"]*)"`))?.[1];

describe("Open Graph", () => {
  it("has the tags Facebook needs, with an absolute image URL", () => {
    expect(meta("property", "og:image")).toBe("https://varroavarsel.org/og-image.png");
    expect(meta("property", "og:image:width")).toBe("1200");
    expect(meta("property", "og:image:height")).toBe("630");
    expect(meta("property", "og:image:alt")).toBeTruthy();
    expect(meta("property", "og:description")).toBe(
      "Meld inn varroatellinger og se middtrykket i området der du bor. Gratis, anonymt og uten reklame.",
    );
    expect(meta("property", "og:type")).toBe("website");
    expect(meta("property", "og:locale")).toBe("nb_NO");
    expect(meta("property", "og:site_name")).toBe("Varroavarsel");
    expect(meta("name", "twitter:card")).toBe("summary_large_image");
  });

  it("the image is a 1200x630 PNG under 1 MB", () => {
    const png = readFileSync("public/og-image.png");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(statSync("public/og-image.png").size).toBeLessThan(1024 * 1024);
  });
});
