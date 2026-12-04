import { describe, expect, it } from "vitest";
import { feedbackEmail } from "./feedbackEmail.ts";

const f = { id: "f1", category: "bug" as const, message: "Kartet laster ikke på <iPad>.\nAndre linje.", created_at: "2026-12-04T13:05:00Z" };

describe("feedbackEmail", () => {
  it("has the category in the subject, never an e-mail address", () => {
    expect(feedbackEmail(f).subject).toBe("Nytt innspill til Varroavarsel: Feil");
    expect(feedbackEmail({ ...f, category: null }).subject).toBe("Nytt innspill til Varroavarsel: Uten kategori");
    for (const c of ["suggestion", "bug", "privacy", "other"] as const)
      expect(feedbackEmail({ ...f, category: c }).subject).not.toMatch(/@/);
  });

  it("contains the category, Norwegian time and the full message", () => {
    const e = feedbackEmail(f);
    expect(e.text).toContain("Kategori: Feil");
    expect(e.text).toContain("Mottatt: 4. desember 2026 kl. 14:05");
    expect(e.text).toContain("Kartet laster ikke på <iPad>.\nAndre linje.");
  });

  it("escapes the message in HTML", () => {
    const e = feedbackEmail(f);
    expect(e.html).not.toContain("<iPad>");
    expect(e.html).toContain("&#60;iPad&#62;");
  });
});
