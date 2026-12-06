import { describe, expect, it } from "vitest";
import { parseLang, pickLang } from "./lang";

describe("parseLang", () => {
  it.each([
    ["da", "da"], ["da-DK", "da"], ["DA", "da"], ["nb", "nb"], ["no", "nb"], ["nn-NO", "nb"], ["nb_NO", "nb"],
    ["sv", null], ["", null], [null, null], [undefined, null],
  ] as const)("%s -> %s", (v, want) => expect(parseLang(v)).toBe(want));
});

describe("pickLang: ?lang= > saved choice > browser language (Danish if da, otherwise Norwegian)", () => {
  it("first visit: Danish if the browser language is Danish, otherwise Norwegian", () => {
    expect(pickLang({ browser: ["da-DK", "en"] })).toBe("da");
    expect(pickLang({ browser: ["nb-NO"] })).toBe("nb");
    expect(pickLang({ browser: ["en-GB", "da"] })).toBe("nb"); // only the preferred language counts
    expect(pickLang({ browser: [] })).toBe("nb");
  });
  it("a saved choice wins over the browser language", () => {
    expect(pickLang({ stored: "nb", browser: ["da-DK"] })).toBe("nb");
    expect(pickLang({ stored: "da", browser: ["nb-NO"] })).toBe("da");
  });
  it("?lang= in a shared link wins over everything; unknown values are ignored", () => {
    expect(pickLang({ query: "da", stored: "nb", browser: ["nb"] })).toBe("da");
    expect(pickLang({ query: "nb", stored: "da", browser: ["da"] })).toBe("nb");
    expect(pickLang({ query: "en", stored: "da", browser: ["nb"] })).toBe("da");
  });
});
