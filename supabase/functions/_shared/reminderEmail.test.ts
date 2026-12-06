import { describe, expect, it } from "vitest";
import { reminderEmail, reminderLang } from "./reminderEmail.ts";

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

  it("monthly reminder for treatment-free apiaries: own intro and reason, no treatment", () => {
    const e = reminderEmail("https://x.test", "t", [{ apiary_id: "a3", apiary_name: "Li", kind: "monthly", treatment_ended: null, due_on: "2026-06-01" }]);
    expect(e.subject).toBe("Tid for ny varroatelling: Li");
    expect(e.text).toContain("Det er tid for månedens varroatelling.");
    expect(e.text).toContain("Li: månedens telling (juni).");
    expect(e.text).toContain("den 1. i hver måned fra mai til oktober");
    expect(e.text).not.toMatch(/behandlingen ble avsluttet|hver 3\. uke/);
  });

  it("mixes both kinds in one e-mail with both reasons", () => {
    const e = reminderEmail("https://x.test", "t", [item, { apiary_id: "a3", apiary_name: "Li", kind: "monthly", treatment_ended: null, due_on: "2026-09-01" }]);
    expect(e.text).toContain("Lund: behandlingen ble avsluttet");
    expect(e.text).toContain("Li: månedens telling (september).");
    expect(e.text).toContain("hver 3. uke etter avsluttet behandling");
    expect(e.text).toContain("den 1. i hver måned");
  });

  it("escapes apiary names in HTML", () => {
    const e = reminderEmail("https://x.test", "t", [{ ...item, apiary_name: "<b>Ond</b>" }]);
    expect(e.html).not.toContain("<b>Ond</b>");
    expect(e.html).toContain("&#60;b&#62;Ond");
  });
});

describe("reminderEmail in Danish", () => {
  const item = { apiary_id: "a1", apiary_name: "Lund", treatment_ended: "2026-08-20", due_on: "2026-09-10" };
  it("is Danish when the user's language is Danish", () => {
    const e = reminderEmail("https://varroavarsel.org", "tok", [item], "da");
    expect(e.subject).toBe("Tid til en ny varroatælling: Lund");
    expect(e.text).toContain("Hej!");
    expect(e.text).toContain("behandlingen blev afsluttet 20. august (for 3 uger siden).");
    expect(e.html).toContain('<html lang="da">');
    expect(e.html).toContain("Frameld mig");
    expect(e.unsubscribeUrl).toBe("https://varroavarsel.org/avmeld?token=tok");
  });

  it("monthly reminders in Danish name the month in Danish", () => {
    const e = reminderEmail("https://x.test", "t", [{ apiary_id: "a3", apiary_name: "Li", kind: "monthly", treatment_ended: null, due_on: "2026-05-01" }], "da");
    expect(e.text).toContain("Li: månedens tælling (maj).");
  });

  it("reminderLang: Danish only for exactly \"da\"; missing or anything else is Norwegian", () => {
    expect(reminderLang("da")).toBe("da");
    for (const v of [undefined, null, "", "nb", "no", "en", "DA", "da-DK", "dansk", " da", 3, {}, ["da"]]) {
      expect(reminderLang(v)).toBe("nb");
    }
  });

  it("an e-mail without a language is Norwegian", () => {
    const e = reminderEmail("https://varroavarsel.org/", "tok-1", [item], reminderLang(undefined));
    expect(e.subject).toBe("Tid for ny varroatelling: Lund");
    expect(e.html).toContain('<html lang="nb"');
  });
});
