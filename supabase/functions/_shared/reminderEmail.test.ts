import { describe, expect, it } from "vitest";
import { reminderEmail } from "./reminderEmail.ts";

const item = { apiary_id: "a1", apiary_name: "Lund", treatment_ended: "2026-08-20", due_on: "2026-09-10" };

describe("reminderEmail", () => {
  it("names the apiary, the treatment end and links to report and unsubscribe", () => {
    const e = reminderEmail("https://varroavarsel.org/", "tok-1", [item]);
    expect(e.subject).toBe("Tid for ny varroatelling: Lund");
    expect(e.text).toContain("Lund: behandlingen ble avsluttet 20. august (3 uker siden).");
    expect(e.text).toContain("https://varroavarsel.org/meld-inn?bigard=a1");
    expect(e.unsubscribeUrl).toBe("https://varroavarsel.org/avmeld?token=tok-1");
    expect(e.html).toContain('href="https://varroavarsel.org/avmeld?token=tok-1"');
  });

  it("groups several apiaries in one e-mail and falls back to a numbered name", () => {
    const e = reminderEmail("https://x.test", "t", [item, { ...item, apiary_id: "a2", apiary_name: null, due_on: "2026-10-01" }]);
    expect(e.subject).toBe("Tid for ny varroatelling");
    expect(e.text).toContain("Bigård 2: behandlingen ble avsluttet 20. august (6 uker siden).");
  });

  it("escapes apiary names in HTML", () => {
    const e = reminderEmail("https://x.test", "t", [{ ...item, apiary_name: "<b>Ond</b>" }]);
    expect(e.html).not.toContain("<b>Ond</b>");
    expect(e.html).toContain("&#60;b&#62;Ond");
  });
});
