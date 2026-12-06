// CSV import of mite counts and treatments. Runs in the browser only: the file never leaves it; only the
// merged result is saved through public.import_counts (RLS applies).
//
// Format: semicolon, UTF-8 with or without BOM, decimal comma or point, dates dd.mm.yyyy.
// Rows with the same apiary, date and method are merged into one count (one row = one hive).
import type { CountMethod, TreatmentMethod } from "./types";

export const COLUMNS = [
  "bigard",
  "dato",
  "metode",
  "kube",
  "midd",
  "antall_bier",
  "prosent",
  "nedfall_dager",
  "behandling",
  "produkt",
  "behandling_start",
  "behandling_slutt",
] as const;
export type Column = (typeof COLUMNS)[number];

export const METHOD_CODES: Record<string, CountMethod> = {
  naturlig_nedfall: "natural_drop",
  alkoholvask: "alcohol_wash",
  melisrulling: "sugar_roll",
  co2: "co2", // varroa tester with CO2; doubled before colouring (src/lib/methods.ts)
  nedfall_etter_behandling: "treatment_drop",
};

export const TREATMENT_CODES: Record<string, TreatmentMethod> = {
  maursyre: "formic",
  oksalsyre_drypping: "oxalic_drip",
  oksalsyre_fordamping: "oxalic_sublimation",
  tymol: "thymol",
  melkesyre: "lactic",
  yngelstopp: "brood_break",
  droneyngelfjerning: "drone_brood_removal",
  annet: "other",
};

export const MAX_FILE_BYTES = 1_000_000;
export const MAX_ROWS = 5000;
const MAX_PRODUCT = 100;

export type ErrorCode =
  | "apiary_missing"
  | "date_missing"
  | "date_invalid"
  | "date_future"
  | "method_invalid"
  | "number_invalid"
  | "percent_range"
  | "bees_invalid"
  | "mites_exceed_bees"
  | "percent_missing"
  | "mites_missing"
  | "days_missing"
  | "days_invalid"
  | "treatment_invalid"
  | "treatment_missing"
  | "start_missing"
  | "end_before_start"
  | "product_too_long"
  | "hive_twice"
  | "treatment_conflict";

export type RowError = { field: Column; code: ErrorCode };

/** Accepted, but shown in yellow so the user can check it. */
export type WarningCode = "treatment_missing";
export type RowWarning = { field: Column; code: WarningCode };

export type ParsedRow = {
  line: number; // line in the file (header = 1)
  raw: Record<Column, string>;
  apiaryName: string;
  date?: string; // ISO
  method?: CountMethod;
  hive: string;
  mites?: number;
  bees?: number;
  percent?: number;
  days?: number;
  treatment?: { method: TreatmentMethod; product: string; start: string; end?: string };
  errors: RowError[];
  warnings?: RowWarning[]; // set by buildPlan
};

export type FileResult =
  | { ok: false; error: "empty" | "too_large" | "too_many_rows" | "header"; missing?: string[]; unknown?: string[] }
  | { ok: true; rows: ParsedRow[] };

const COUNT_FIELDS: Column[] = ["dato", "metode", "kube", "midd", "antall_bier", "prosent", "nedfall_dager"];
const TREATMENT_FIELDS: Column[] = ["behandling", "produkt", "behandling_start", "behandling_slutt"];

/** Splits CSV text (semicolon, optional double quotes with "" escapes) into rows of fields. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === ";") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Name used to compare apiary names: case and surrounding/multiple spaces do not matter. */
/** Removes leading and trailing whitespace, including no-break and zero-width spaces that spreadsheets leave behind. */
export const clean = (s: string) => s.replace(/^[\s\u200b\u200c\u200d\u2060\ufeff]+|[\s\u200b\u200c\u200d\u2060\ufeff]+$/g, "");
/** Apiary and hive names: trimmed, inner whitespace collapsed, case-insensitive. */
export const nameKey = (s: string) => clean(s).replace(/\s+/g, " ").toLocaleLowerCase("nb");
const codeKey = (s: string) => s.trim().toLocaleLowerCase("nb");

/** "1,5" or "1.5" → 1.5; empty → undefined; anything else (incl. negative) → NaN. */
export function parseNumber(s: string): number | undefined {
  const v = s.trim();
  if (v === "") return undefined;
  return /^\d+([.,]\d+)?$/.test(v) ? Number(v.replace(",", ".")) : NaN;
}

/** "dd.mm.yyyy" → "yyyy-mm-dd"; empty → undefined; invalid → null. */
export function parseDate(s: string): string | null | undefined {
  const v = s.trim();
  if (v === "") return undefined;
  const m = v.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  if (d.getUTCFullYear() !== Number(yyyy) || d.getUTCMonth() !== Number(mm) - 1 || d.getUTCDate() !== Number(dd)) {
    return null;
  }
  return `${yyyy}-${mm}-${dd}`;
}

function validateRow(line: number, raw: Record<Column, string>, today: string): ParsedRow {
  const errors: RowError[] = [];
  const err = (field: Column, code: ErrorCode) => errors.push({ field, code });
  const num = (field: Column) => {
    const v = parseNumber(raw[field]);
    if (Number.isNaN(v)) err(field, "number_invalid");
    return Number.isNaN(v) ? undefined : v;
  };
  const date = (field: Column) => {
    const v = parseDate(raw[field]);
    if (v === null) err(field, "date_invalid");
    else if (v && v > today) err(field, "date_future");
    return v ?? undefined;
  };

  const row: ParsedRow = { line, raw, apiaryName: raw.bigard.replace(/\s+/g, " "), hive: raw.kube, errors };
  if (!row.apiaryName) err("bigard", "apiary_missing");

  // Count
  const methodText = codeKey(raw.metode);
  if (methodText) {
    row.method = METHOD_CODES[methodText];
    if (!row.method) err("metode", "method_invalid");
    if (!raw.dato.trim()) err("dato", "date_missing");
    row.date = date("dato");
    row.mites = num("midd");
    row.bees = num("antall_bier");
    row.percent = num("prosent");
    row.days = num("nedfall_dager");
    if (row.method === "alcohol_wash" || row.method === "sugar_roll" || row.method === "co2") {
      if (row.percent !== undefined && row.percent > 100) err("prosent", "percent_range");
      if (row.bees !== undefined && (row.bees <= 0 || !Number.isInteger(row.bees))) err("antall_bier", "bees_invalid");
      if (row.percent === undefined) {
        if (row.mites === undefined || row.bees === undefined) {
          if (!errors.some((e) => ["prosent", "midd", "antall_bier"].includes(e.field))) err("prosent", "percent_missing");
        } else if (row.bees > 0 && row.mites > row.bees) err("midd", "mites_exceed_bees");
      }
    } else if (row.method === "natural_drop") {
      if (row.mites === undefined && !errors.some((e) => e.field === "midd")) err("midd", "mites_missing");
      if (row.days === undefined && !errors.some((e) => e.field === "nedfall_dager")) err("nedfall_dager", "days_missing");
      else if (row.days !== undefined && row.days <= 0) err("nedfall_dager", "days_invalid");
    } else if (row.method === "treatment_drop") {
      if (row.mites === undefined && !errors.some((e) => e.field === "midd")) err("midd", "mites_missing");
    }
  }

  // Treatment
  const treatmentText = codeKey(raw.behandling);
  if (treatmentText) {
    const method = TREATMENT_CODES[treatmentText];
    if (!method) err("behandling", "treatment_invalid");
    if (!raw.behandling_start.trim()) err("behandling_start", "start_missing");
    const start = date("behandling_start");
    const end = date("behandling_slutt");
    if (start && end && end < start) err("behandling_slutt", "end_before_start");
    const product = raw.produkt.trim();
    if (product.length > MAX_PRODUCT) err("produkt", "product_too_long");
    if (method && start) row.treatment = { method, product, start, end };
  } else if (raw.produkt.trim() || raw.behandling_start.trim() || raw.behandling_slutt.trim()) {
    err("behandling", "treatment_missing");
  }

  return row;
}

/** Reads the file text: header check, then one ParsedRow per non-empty line. */
export function readImportFile(text: string, today: string, bytes = new Blob([text]).size): FileResult {
  if (bytes > MAX_FILE_BYTES) return { ok: false, error: "too_large" };
  const table = parseCsv(text).filter((r) => r.some((f) => f.trim() !== ""));
  if (table.length === 0) return { ok: false, error: "empty" };
  const header = table[0].map((h) => clean(h).toLowerCase());
  const missing = COLUMNS.filter((c) => !header.includes(c));
  const unknown = header.filter((h) => h && !(COLUMNS as readonly string[]).includes(h));
  if (missing.length || unknown.length) return { ok: false, error: "header", missing, unknown };
  if (table.length < 2) return { ok: false, error: "empty" };
  if (table.length - 1 > MAX_ROWS) return { ok: false, error: "too_many_rows" };

  // Line numbers in the file (blank lines are skipped above, so track them separately).
  const lines = parseCsv(text);
  const rows: ParsedRow[] = [];
  lines.forEach((fields, i) => {
    if (i === 0 || !fields.some((f) => f.trim() !== "")) return;
    // Every field is trimmed before it is validated or matched.
    const raw = Object.fromEntries(COLUMNS.map((c) => [c, clean(fields[header.indexOf(c)] ?? "")])) as Record<Column, string>;
    rows.push(validateRow(i + 1, raw, today));
  });
  return { ok: true, rows };
}

// ---------------------------------------------------------------------------
// Apiaries
// ---------------------------------------------------------------------------

export type ApiaryRef = { id: string; name: string | null; management?: "treated" | "treatment_free" };

/** Apiary id per name in the file (by nameKey), or undefined when no apiary has that name. */
export function matchApiaries(rows: ParsedRow[], apiaries: ApiaryRef[]): Map<string, string | undefined> {
  const byName = new Map(apiaries.filter((a) => a.name).map((a) => [nameKey(a.name!), a.id]));
  const out = new Map<string, string | undefined>();
  for (const r of rows) {
    if (!r.apiaryName) continue;
    const k = nameKey(r.apiaryName);
    if (!out.has(k)) out.set(k, byName.get(k));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Merging
// ---------------------------------------------------------------------------

/** Choice per apiary name: an apiary id, or null = skip these rows. */
export type ApiaryChoice = Map<string, string | null | undefined>;

export type CountGroup = {
  key: string;
  apiaryId: string;
  apiaryName: string;
  date: string;
  method: CountMethod;
  lines: number[];
  value?: number;
  colonies: number;
  status: "new" | "duplicate" | "error";
  warning?: WarningCode;
};

export type TreatmentItem = {
  key: string;
  apiaryId: string;
  apiaryName: string;
  method: TreatmentMethod;
  product: string;
  start: string;
  end?: string;
  lines: number[];
  status: "new" | "duplicate" | "error";
};

export type ImportPlan = {
  rows: ParsedRow[]; // with errors added during merging (hive twice, treatment conflict)
  counts: CountGroup[];
  treatments: TreatmentItem[];
  skippedApiaryLines: number[]; // rows of apiaries the user chose to skip (or not yet chosen)
};

const round2 = (v: number) => Math.round(v * 100) / 100;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Merged value for one apiary + date + method (all rows valid). */
export function mergeValue(method: CountMethod, rows: ParsedRow[]): number {
  switch (method) {
    case "alcohol_wash":
    case "sugar_roll":
    case "co2": {
      // Pooled when every row has mites and bees; otherwise the mean of the per-row percentages.
      if (rows.every((r) => r.mites !== undefined && r.bees !== undefined)) {
        return round2((100 * sum(rows.map((r) => r.mites!))) / sum(rows.map((r) => r.bees!)));
      }
      return round2(avg(rows.map((r) => r.percent ?? (100 * r.mites!) / r.bees!)));
    }
    case "natural_drop":
      return round2(avg(rows.map((r) => r.mites! / r.days!)));
    case "treatment_drop":
      return round2(sum(rows.map((r) => r.mites!)) / rows.length);
  }
}

const COUNT_ERROR_FIELDS = new Set<Column>(["bigard", ...COUNT_FIELDS]);
const TREATMENT_ERROR_FIELDS = new Set<Column>(["bigard", ...TREATMENT_FIELDS]);

/** Groups rows into counts and treatments. A group containing an error row is not saved at all. */
export function buildPlan(parsed: ParsedRow[], choice: ApiaryChoice): ImportPlan {
  const rows = parsed.map((r) => ({ ...r, errors: [...r.errors] }));
  const skippedApiaryLines: number[] = [];
  const apiaryOf = (r: ParsedRow) => (r.apiaryName ? choice.get(nameKey(r.apiaryName)) : undefined);

  // Counts
  const groups = new Map<string, ParsedRow[]>();
  for (const r of rows) {
    const id = apiaryOf(r);
    if (r.apiaryName && !id) {
      skippedApiaryLines.push(r.line);
      continue;
    }
    if (!id || !r.method || !r.date) continue;
    const key = `${id}|${r.date}|${r.method}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const counts: CountGroup[] = [];
  for (const [key, g] of groups) {
    // The same hive twice in one group is most likely a double entry.
    const seen = new Set<string>();
    for (const r of g) {
      const h = nameKey(r.hive);
      if (h && seen.has(h)) r.errors.push({ field: "kube", code: "hive_twice" });
      if (h) seen.add(h);
    }
    const bad = g.some((r) => r.errors.some((e) => COUNT_ERROR_FIELDS.has(e.field)));
    const [apiaryId, date, method] = key.split("|") as [string, string, CountMethod];
    // Drop after treatment without a treatment in the group: accepted, with a yellow warning on each row.
    const warn = method === "treatment_drop" && !g.some((r) => r.raw.behandling);
    if (warn) for (const r of g) r.warnings = [...(r.warnings ?? []), { field: "behandling", code: "treatment_missing" }];
    counts.push({
      key,
      apiaryId,
      apiaryName: g[0].apiaryName,
      date,
      method,
      lines: g.map((r) => r.line),
      value: bad ? undefined : mergeValue(method, g),
      colonies: g.length,
      status: bad ? "error" : "new",
      warning: warn ? "treatment_missing" : undefined,
    });
  }

  // Treatments: one per apiary + treatment + start date.
  const tGroups = new Map<string, ParsedRow[]>();
  for (const r of rows) {
    const id = apiaryOf(r);
    if (!id || !r.treatment) continue;
    const key = `${id}|${r.treatment.method}|${r.treatment.start}`;
    tGroups.set(key, [...(tGroups.get(key) ?? []), r]);
  }
  const treatments: TreatmentItem[] = [];
  for (const [key, g] of tGroups) {
    const ends = new Set(g.map((r) => r.treatment!.end).filter(Boolean));
    const products = new Set(g.map((r) => r.treatment!.product).filter(Boolean));
    if (ends.size > 1) g.forEach((r) => r.errors.push({ field: "behandling_slutt", code: "treatment_conflict" }));
    if (products.size > 1) g.forEach((r) => r.errors.push({ field: "produkt", code: "treatment_conflict" }));
    const bad = g.some((r) => r.errors.some((e) => TREATMENT_ERROR_FIELDS.has(e.field)));
    const [apiaryId, method, start] = key.split("|") as [string, TreatmentMethod, string];
    treatments.push({
      key,
      apiaryId,
      apiaryName: g[0].apiaryName,
      method,
      product: [...products][0] ?? "",
      start,
      end: [...ends][0],
      lines: g.map((r) => r.line),
      status: bad ? "error" : "new",
    });
  }

  const byDate = (a: { lines: number[] }, b: { lines: number[] }) => a.lines[0] - b.lines[0];
  return { rows, counts: counts.sort(byDate), treatments: treatments.sort(byDate), skippedApiaryLines };
}

export type Existing = {
  counts: { apiary_id: string; counted_on: string; method: string }[];
  treatments: { apiary_id: string; method: string; started_on: string }[];
};

/** Marks counts and treatments that already exist (same apiary, date, method / treatment and start). */
export function markDuplicates(plan: ImportPlan, existing: Existing): ImportPlan {
  const c = new Set(existing.counts.map((x) => `${x.apiary_id}|${x.counted_on}|${x.method}`));
  const tr = new Set(existing.treatments.map((x) => `${x.apiary_id}|${x.method}|${x.started_on}`));
  return {
    ...plan,
    counts: plan.counts.map((g) => (g.status === "new" && c.has(g.key) ? { ...g, status: "duplicate" } : g)),
    treatments: plan.treatments.map((x) => (x.status === "new" && tr.has(x.key) ? { ...x, status: "duplicate" } : x)),
  };
}

/** What public.import_counts receives: only new, valid items. */
export function payload(plan: ImportPlan) {
  return {
    counts: plan.counts
      .filter((g) => g.status === "new")
      .map((g) => ({ apiary_id: g.apiaryId, counted_on: g.date, method: g.method, value: g.value!, colonies_counted: g.colonies })),
    treatments: plan.treatments
      .filter((x) => x.status === "new")
      .map((x) => ({
        apiary_id: x.apiaryId,
        method: x.method,
        product: x.product || null,
        started_on: x.start,
        ended_on: x.end ?? null,
      })),
  };
}

// ---------------------------------------------------------------------------
// Template
// ---------------------------------------------------------------------------

export const TEMPLATE_ROWS = [
  ["Heimen", "15.08.2026", "alkoholvask", "Kube 1", "6", "300", "", "", "", "", "", ""],
  ["Heimen", "15.08.2026", "co2", "Kube 3", "2", "300", "", "", "", "", "", ""],
  ["Heimen", "22.08.2026", "naturlig_nedfall", "Kube 2", "12", "", "", "3", "maursyre", "MAQS", "01.08.2026", "08.08.2026"],
];

/** Template file contents: UTF-8 with BOM (so Excel shows Norwegian letters), semicolons, CRLF. */
export function templateCsv(): string {
  return "﻿" + [COLUMNS.join(";"), ...TEMPLATE_ROWS.map((r) => r.join(";"))].join("\r\n") + "\r\n";
}
