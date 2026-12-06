import { describe, expect, it } from "vitest";
import { treatmentDropLevel } from "./mySide";
import {
  buildPlan,
  COLUMNS,
  markDuplicates,
  matchApiaries,
  mergeValue,
  nameKey,
  parseCsv,
  parseDate,
  parseNumber,
  payload,
  readImportFile,
  templateCsv,
  type ApiaryChoice,
  type ParsedRow,
} from "./csvImport";

const TODAY = "2026-12-04";
const HEADER = COLUMNS.join(";");
type Cells = Partial<Record<(typeof COLUMNS)[number], string>>;
const line = (c: Cells) => COLUMNS.map((k) => c[k] ?? "").join(";");
const file = (...rows: Cells[]) => [HEADER, ...rows.map(line)].join("\n");
const read = (text: string) => {
  const r = readImportFile(text, TODAY);
  if (!r.ok) throw new Error(`file error: ${r.error}`);
  return r.rows;
};
const codes = (r: ParsedRow) => r.errors.map((e) => `${e.field}:${e.code}`);

const A = "apiary-a";
const B = "apiary-b";
const choice = (entries: [string, string | null][]): ApiaryChoice => new Map(entries.map(([n, id]) => [nameKey(n), id]));
const both = choice([["Heimen", A], ["Bakken", B]]);

describe("parsing", () => {
  it("handles semicolons, quotes, CRLF and a BOM", () => {
    expect(parseCsv('﻿a;"b;c";"d ""x"""\r\n1;2;3\r\n')).toEqual([
      ["a", "b;c", 'd "x"'],
      ["1", "2", "3"],
    ]);
  });

  it("accepts decimal comma and point, rejects anything else", () => {
    expect(parseNumber("1,5")).toBe(1.5);
    expect(parseNumber(" 1.5 ")).toBe(1.5);
    expect(parseNumber("12")).toBe(12);
    expect(parseNumber("")).toBeUndefined();
    for (const bad of ["-1", "1,5,0", "abc", "1 000", "1e3"]) expect(parseNumber(bad)).toBeNaN();
  });

  it("only accepts real dates as dd.mm.yyyy", () => {
    expect(parseDate("05.08.2026")).toBe("2026-08-05");
    expect(parseDate("")).toBeUndefined();
    for (const bad of ["5.8.2026", "2026-08-05", "31.02.2026", "05/08/2026", "05.08.26"]) expect(parseDate(bad)).toBeNull();
  });

  it("reads the file with and without BOM, with columns in any order", () => {
    const reordered = [...COLUMNS].reverse();
    const text = [reordered.join(";"), reordered.map((c) => ({ bigard: "Heimen", dato: "15.08.2026", metode: "alkoholvask", prosent: "2,5" } as Cells)[c] ?? "").join(";")].join("\n");
    for (const t of [text, "﻿" + text]) {
      const [r] = read(t);
      expect(r).toMatchObject({ line: 2, apiaryName: "Heimen", date: "2026-08-15", method: "alcohol_wash", percent: 2.5, errors: [] });
    }
  });

  it("rejects a wrong header, empty and too large files", () => {
    expect(readImportFile("bigard;dato;metode;foo\n", TODAY)).toMatchObject({ ok: false, error: "header", unknown: ["foo"] });
    expect(readImportFile(HEADER + "\n", TODAY)).toEqual({ ok: false, error: "empty" });
    expect(readImportFile(file({ bigard: "x" }), TODAY, 2_000_000)).toEqual({ ok: false, error: "too_large" });
  });

  it("keeps file line numbers and skips blank lines", () => {
    const rows = read([HEADER, "", line({ bigard: "Heimen", dato: "15.08.2026", metode: "alkoholvask", prosent: "1" }), ";;;;;;;;;;;"].join("\n"));
    expect(rows.map((r) => r.line)).toEqual([3]);
  });

  it("maps the method and treatment codes, case-insensitive", () => {
    const [r] = read(file({
      bigard: "Heimen", dato: "20.08.2026", metode: "Naturlig_Nedfall", midd: "6", nedfall_dager: "3",
      behandling: " OKSALSYRE_DRYPPING ", produkt: "Oxuvar", behandling_start: "01.08.2026",
    }));
    expect(r.errors).toEqual([]);
    expect(r.method).toBe("natural_drop");
    expect(r.treatment).toEqual({ method: "oxalic_drip", product: "Oxuvar", start: "2026-08-01", end: undefined });
    const all = ["maursyre", "oksalsyre_drypping", "oksalsyre_fordamping", "tymol", "melkesyre", "yngelstopp", "droneyngelfjerning", "annet"];
    const ts = read(file(...all.map((b) => ({ bigard: "H", behandling: b, behandling_start: "01.08.2026" }))));
    expect(ts.map((x) => x.treatment?.method)).toEqual([
      "formic", "oxalic_drip", "oxalic_sublimation", "thymol", "lactic", "brood_break", "drone_brood_removal", "other",
    ]);
  });
});

describe("row errors", () => {
  const one = (c: Cells) => codes(read(file(c))[0]);

  it("marks each problem on its field", () => {
    expect(one({ dato: "15.08.2026", metode: "alkoholvask", prosent: "1" })).toEqual(["bigard:apiary_missing"]);
    expect(one({ bigard: "H", metode: "alkoholvask", prosent: "1" })).toEqual(["dato:date_missing"]);
    expect(one({ bigard: "H", dato: "32.08.2026", metode: "alkoholvask", prosent: "1" })).toEqual(["dato:date_invalid"]);
    expect(one({ bigard: "H", dato: "05.12.2026", metode: "alkoholvask", prosent: "1" })).toEqual(["dato:date_future"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "vask", prosent: "1" })).toEqual(["metode:method_invalid"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "alkoholvask", prosent: "101" })).toEqual(["prosent:percent_range"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "alkoholvask", prosent: "-1" })).toEqual(["prosent:number_invalid"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "alkoholvask" })).toEqual(["prosent:percent_missing"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "alkoholvask", midd: "5", antall_bier: "0" })).toEqual(["antall_bier:bees_invalid"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "alkoholvask", midd: "400", antall_bier: "300" })).toEqual(["midd:mites_exceed_bees"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "naturlig_nedfall", nedfall_dager: "3" })).toEqual(["midd:mites_missing"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "naturlig_nedfall", midd: "3" })).toEqual(["nedfall_dager:days_missing"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "naturlig_nedfall", midd: "3", nedfall_dager: "0" })).toEqual(["nedfall_dager:days_invalid"]);
    expect(one({ bigard: "H", dato: "15.08.2026", metode: "nedfall_etter_behandling" })).toEqual(["midd:mites_missing"]);
  });

  it("checks the treatment columns", () => {
    expect(one({ bigard: "H", behandling: "eddik", behandling_start: "01.08.2026" })).toEqual(["behandling:treatment_invalid"]);
    expect(one({ bigard: "H", behandling: "maursyre" })).toEqual(["behandling_start:start_missing"]);
    expect(one({ bigard: "H", behandling: "maursyre", behandling_start: "10.08.2026", behandling_slutt: "01.08.2026" })).toEqual(["behandling_slutt:end_before_start"]);
    expect(one({ bigard: "H", produkt: "MAQS", behandling_start: "01.08.2026" })).toEqual(["behandling:treatment_missing"]);
    expect(one({ bigard: "H", behandling: "maursyre", behandling_start: "01.08.2026", produkt: "x".repeat(101) })).toEqual(["produkt:product_too_long"]);
  });
});

describe("merging (one count per apiary, date and method)", () => {
  const rows = (...cs: Cells[]) => read(file(...cs.map((c) => ({ bigard: "Heimen", dato: "15.08.2026", ...c }))));

  it("alcohol wash: pooled sum mites / sum bees when every hive has bees", () => {
    const r = rows(
      { metode: "alkoholvask", kube: "1", midd: "6", antall_bier: "300" },
      { metode: "alkoholvask", kube: "2", midd: "3", antall_bier: "200" },
    );
    expect(mergeValue("alcohol_wash", r)).toBe(1.8); // 9 / 500
    const [g] = buildPlan(r, both).counts;
    expect(g).toMatchObject({ method: "alcohol_wash", value: 1.8, colonies: 2, status: "new", lines: [2, 3] });
  });

  it("sugar roll: mean of percentages when not every hive has bees", () => {
    const r = rows(
      { metode: "melisrulling", kube: "1", prosent: "1" },
      { metode: "melisrulling", kube: "2", midd: "6", antall_bier: "200" }, // 3 %
      { metode: "melisrulling", kube: "3", prosent: "2,5" },
    );
    expect(buildPlan(r, both).counts[0]).toMatchObject({ value: 2.17, colonies: 3 });
  });

  it("natural drop: mites per day per hive, then the mean", () => {
    const r = rows(
      { metode: "naturlig_nedfall", kube: "1", midd: "6", nedfall_dager: "3" }, // 2
      { metode: "naturlig_nedfall", kube: "2", midd: "7", nedfall_dager: "7" }, // 1
    );
    expect(buildPlan(r, both).counts[0]).toMatchObject({ method: "natural_drop", value: 1.5, colonies: 2 });
  });

  it("treatment drop: sum of mites divided by the number of hives", () => {
    const r = rows(
      { metode: "nedfall_etter_behandling", kube: "1", midd: "300" },
      { metode: "nedfall_etter_behandling", kube: "2", midd: "500" },
    );
    expect(buildPlan(r, both).counts[0]).toMatchObject({ method: "treatment_drop", value: 400, colonies: 2 });
  });

  it("treatment drop is the total for the whole period, never divided by nedfall_dager", () => {
    // Denmark, oxalic acid in December: board in during the drip and up to 14 days after.
    const low = rows({ metode: "nedfall_etter_behandling", dato: "20.12.2025", kube: "1", midd: "180", nedfall_dager: "14" });
    const high = rows({ metode: "nedfall_etter_behandling", dato: "20.12.2025", kube: "1", midd: "210", nedfall_dager: "14" });
    const lowCount = buildPlan(low, both).counts[0];
    const highCount = buildPlan(high, both).counts[0];
    expect(lowCount).toMatchObject({ method: "treatment_drop", value: 180 });
    expect(highCount).toMatchObject({ method: "treatment_drop", value: 210 });
    expect(treatmentDropLevel(lowCount.value!, "DK", "2025-12-20")).toBe("low");
    expect(treatmentDropLevel(highCount.value!, "DK", "2025-12-20")).toBe("high");
  });

  it("treatment drop without a treatment is accepted with a warning", () => {
    const r = rows(
      { metode: "nedfall_etter_behandling", kube: "1", midd: "300" },
      { metode: "nedfall_etter_behandling", kube: "2", midd: "500" },
    );
    const plan = buildPlan(r, both);
    expect(plan.counts[0]).toMatchObject({ status: "new", value: 400, warning: "treatment_missing" });
    expect(plan.rows.map((x) => x.warnings)).toEqual([
      [{ field: "behandling", code: "treatment_missing" }],
      [{ field: "behandling", code: "treatment_missing" }],
    ]);
    expect(plan.rows.every((x) => x.errors.length === 0)).toBe(true);
    expect(payload(plan).counts).toHaveLength(1);
  });

  it("no warning when a row in the group carries the treatment, or for other methods", () => {
    const r = rows(
      { metode: "nedfall_etter_behandling", kube: "1", midd: "300", behandling: "oksalsyre_fordamping", behandling_start: "01.12.2026" },
      { metode: "nedfall_etter_behandling", kube: "2", midd: "500" },
      { metode: "naturlig_nedfall", kube: "1", midd: "3", nedfall_dager: "3" },
    );
    const plan = buildPlan(r, both);
    expect(plan.counts.map((g) => g.warning)).toEqual([undefined, undefined]);
    expect(plan.rows.every((x) => !x.warnings)).toBe(true);
  });

  it("keeps different apiaries, dates and methods apart", () => {
    const r = read(file(
      { bigard: "Heimen", dato: "15.08.2026", metode: "alkoholvask", prosent: "1" },
      { bigard: "heimen ", dato: "15.08.2026", metode: "alkoholvask", prosent: "3" },
      { bigard: "Heimen", dato: "16.08.2026", metode: "alkoholvask", prosent: "1" },
      { bigard: "Heimen", dato: "15.08.2026", metode: "melisrulling", prosent: "1" },
      { bigard: "Bakken", dato: "15.08.2026", metode: "alkoholvask", prosent: "1" },
    ));
    const counts = buildPlan(r, both).counts;
    expect(counts.map((g) => [g.apiaryId, g.date, g.method, g.value, g.colonies])).toEqual([
      [A, "2026-08-15", "alcohol_wash", 2, 2],
      [A, "2026-08-16", "alcohol_wash", 1, 1],
      [A, "2026-08-15", "sugar_roll", 1, 1],
      [B, "2026-08-15", "alcohol_wash", 1, 1],
    ]);
  });

  it("skips a whole group when one of its rows has an error", () => {
    const r = rows(
      { metode: "alkoholvask", kube: "1", prosent: "1" },
      { metode: "alkoholvask", kube: "2", prosent: "150" },
      { metode: "melisrulling", kube: "1", prosent: "1" },
    );
    const plan = buildPlan(r, both);
    expect(plan.counts.map((g) => [g.method, g.status, g.value])).toEqual([
      ["alcohol_wash", "error", undefined],
      ["sugar_roll", "new", 1],
    ]);
    expect(payload(plan).counts).toHaveLength(1);
  });

  it("treats the same hive twice in one group as an error", () => {
    const plan = buildPlan(rows(
      { metode: "alkoholvask", kube: "Kube 1", prosent: "1" },
      { metode: "alkoholvask", kube: "kube 1", prosent: "2" },
    ), both);
    expect(plan.counts[0].status).toBe("error");
    expect(codes(plan.rows[1])).toEqual(["kube:hive_twice"]);
  });

  it("creates one treatment per apiary, treatment and start, and never stores hive names", () => {
    const r = rows(
      { metode: "alkoholvask", kube: "1", prosent: "1", behandling: "maursyre", produkt: "MAQS", behandling_start: "01.08.2026", behandling_slutt: "08.08.2026" },
      { metode: "alkoholvask", kube: "2", prosent: "1", behandling: "maursyre", produkt: "MAQS", behandling_start: "01.08.2026" },
      { behandling: "oksalsyre_drypping", behandling_start: "01.12.2026" },
    );
    const p = payload(buildPlan(r, both));
    expect(p.treatments).toEqual([
      { apiary_id: A, method: "formic", product: "MAQS", started_on: "2026-08-01", ended_on: "2026-08-08" },
      { apiary_id: A, method: "oxalic_drip", product: null, started_on: "2026-12-01", ended_on: null },
    ]);
    expect(JSON.stringify(p)).not.toMatch(/kube|"1"|"2"/i);
  });

  it("flags conflicting end dates or products for the same treatment", () => {
    const plan = buildPlan(rows(
      { behandling: "maursyre", behandling_start: "01.08.2026", behandling_slutt: "08.08.2026" },
      { behandling: "maursyre", behandling_start: "01.08.2026", behandling_slutt: "09.08.2026" },
    ), both);
    expect(plan.treatments[0].status).toBe("error");
    expect(payload(plan).treatments).toEqual([]);
  });
});

describe("apiaries", () => {
  const rs = read(file(
    { bigard: "Heimen", dato: "15.08.2026", metode: "alkoholvask", prosent: "1" },
    { bigard: "  HEIMEN", dato: "16.08.2026", metode: "alkoholvask", prosent: "1" },
    { bigard: "Ukjent", dato: "15.08.2026", metode: "alkoholvask", prosent: "1" },
  ));

  it("matches names regardless of case and spaces", () => {
    const m = matchApiaries(rs, [{ id: A, name: "Heimen" }, { id: B, name: null }]);
    expect([...m]).toEqual([["heimen", A], ["ukjent", undefined]]);
  });

  it("trims every field (also no-break and zero-width spaces) and matches names case-insensitively", () => {
    const text = [
      HEADER,
      " heimen\u00a0; 15.08.2026 ;\tAlkoholvask ; K1 ; 6 ; 300 ;;;;;;",
      "\u200bHEIMEN  ;16.08.2026;alkoholvask;K1;;;1,5;;\u00a0maursyre ; MAQS ; 01.08.2026 ;",
      "Lille  Heimen;16.08.2026;alkoholvask;K1;;;1;;;;;",
    ].join("\r\n");
    const r = read(text);
    expect(r.map(codes)).toEqual([[], [], []]);
    expect(r[0]).toMatchObject({ apiaryName: "heimen", hive: "K1", date: "2026-08-15", method: "alcohol_wash", mites: 6, bees: 300 });
    expect(r[1].treatment).toEqual({ method: "formic", product: "MAQS", start: "2026-08-01", end: undefined });
    const m = matchApiaries(r, [{ id: A, name: " Heimen " }, { id: B, name: "lille heimen" }]);
    expect([...m]).toEqual([["heimen", A], ["lille heimen", B]]);
  });

  it("uses the user's choice for unknown names, or skips them", () => {
    expect(buildPlan(rs, choice([["Heimen", A], ["Ukjent", B]])).counts.map((g) => g.apiaryId)).toEqual([A, A, B]);
    const skipped = buildPlan(rs, choice([["Heimen", A], ["Ukjent", null]]));
    expect(skipped.counts).toHaveLength(2);
    expect(skipped.skippedApiaryLines).toEqual([4]);
  });
});

describe("duplicates", () => {
  it("marks counts and treatments that already exist and leaves them out of the payload", () => {
    const r = read(file(
      { bigard: "Heimen", dato: "15.08.2026", metode: "alkoholvask", prosent: "1", behandling: "maursyre", behandling_start: "01.08.2026" },
      { bigard: "Heimen", dato: "16.08.2026", metode: "alkoholvask", prosent: "1" },
    ));
    const plan = markDuplicates(buildPlan(r, both), {
      counts: [{ apiary_id: A, counted_on: "2026-08-15", method: "alcohol_wash" }],
      treatments: [{ apiary_id: A, method: "formic", started_on: "2026-08-01" }],
    });
    expect(plan.counts.map((g) => g.status)).toEqual(["duplicate", "new"]);
    expect(plan.treatments.map((x) => x.status)).toEqual(["duplicate"]);
    expect(payload(plan)).toEqual({
      counts: [{ apiary_id: A, counted_on: "2026-08-16", method: "alcohol_wash", value: 1, colonies_counted: 1 }],
      treatments: [],
    });
  });
});

describe("template", () => {
  it("has a BOM, the columns and three example rows (one CO2) that import without errors", () => {
    const csv = templateCsv();
    expect(csv.startsWith("﻿" + HEADER + "\r\n")).toBe(true);
    const rows = read(csv);
    expect(rows).toHaveLength(3);
    expect(rows.flatMap((r) => r.errors)).toEqual([]);
    const plan = buildPlan(rows, choice([["Heimen", A]]));
    expect(payload(plan)).toEqual({
      counts: [
        { apiary_id: A, counted_on: "2026-08-15", method: "alcohol_wash", value: 2, colonies_counted: 1 },
        // CO2 is stored as measured (2 of 300 bees); it is doubled only when compared with the limits.
        { apiary_id: A, counted_on: "2026-08-15", method: "co2", value: 0.67, colonies_counted: 1 },
        { apiary_id: A, counted_on: "2026-08-22", method: "natural_drop", value: 4, colonies_counted: 1 },
      ],
      treatments: [{ apiary_id: A, method: "formic", product: "MAQS", started_on: "2026-08-01", ended_on: "2026-08-08" }],
    });
  });
});
