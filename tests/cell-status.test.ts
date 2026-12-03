// Threshold calculation for the public traffic light.
// Runs against private.cell_status(window_days, as_of) so results do not depend on today's date.
// Every test runs in a transaction that is rolled back.
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { DB_URL } from "./env";

// Return SQL dates as plain "YYYY-MM-DD" strings (no timezone shifting).
pg.types.setTypeParser(1082, (v: string) => v);

const db = new pg.Client({ connectionString: DB_URL });

beforeAll(() => db.connect());
afterAll(() => db.end());
// The demo clock (scripts/seed-local-demo.mjs) is cleared inside the rolled-back transaction.
beforeEach(() => db.query("begin; delete from private.dev_clock"));
afterEach(() => db.query("rollback"));

async function user(): Promise<string> {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
  return id;
}

async function apiary(owner: string, cell: string, country = "NO"): Promise<string> {
  const { rows } = await db.query(
    "insert into public.apiaries (owner_id, lat, lng, h3_cell, country) values ($1, 60, 10, $2, $3) returning id",
    [owner, cell, country],
  );
  return rows[0].id;
}

async function count(apiaryId: string, date: string, method: string, value: number) {
  await db.query(
    "insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, $2, $3, $4)",
    [apiaryId, date, method, value],
  );
}

/** n distinct users, each with one apiary in `cell` and one count. */
async function reporters(
  cell: string,
  values: number[],
  date = "2026-08-15",
  method = "natural_drop",
  country = "NO",
) {
  const apiaries: string[] = [];
  for (const v of values) {
    const id = await apiary(await user(), cell, country);
    await count(id, date, method, v);
    apiaries.push(id);
  }
  return apiaries;
}

type Row = { h3_cell: string; status: string; reporters: string; reinvasion_flag: boolean; updated_at: string };

async function status(asOf = "2026-08-20", windowDays = 28): Promise<Map<string, Row>> {
  const { rows } = await db.query<Row>("select * from private.cell_status($1, $2)", [windowDays, asOf]);
  return new Map(rows.map((r) => [r.h3_cell, r]));
}

describe("minimum reporters (MIN_REPORTERS = 3)", () => {
  it("omits a cell with 2 reporters and shows it with 3", async () => {
    await reporters("two", [0.5, 0.5]);
    await reporters("three", [0.5, 0.5, 0.5]);
    const s = await status();
    expect(s.has("two")).toBe(false);
    expect(s.get("three")?.status).toBe("green");
  });

  it("counts distinct users, not apiaries", async () => {
    const owner = await user();
    for (let i = 0; i < 3; i++) await count(await apiary(owner, "one-user"), "2026-08-15", "natural_drop", 0.5);
    expect((await status()).has("one-user")).toBe(false);
  });

  it("reports buckets 3+, 5+ and 10+ instead of exact numbers", async () => {
    await reporters("four", Array(4).fill(0.5));
    await reporters("five", Array(5).fill(0.5));
    await reporters("nine", Array(9).fill(0.5));
    await reporters("ten", Array(10).fill(0.5));
    const s = await status();
    expect(s.get("four")?.reporters).toBe("3+");
    expect(s.get("five")?.reporters).toBe("5+");
    expect(s.get("nine")?.reporters).toBe("5+");
    expect(s.get("ten")?.reporters).toBe("10+");
  });
});

describe("thresholds (natural_drop in August: green < 1, red > 2)", () => {
  it.each([
    [[0.5, 0.5, 0.9], "green"],
    [[1, 1, 1], "orange"],
    [[1.5, 1.5, 1.5], "orange"],
    [[2, 2, 2], "orange"],
    [[2.5, 2.5, 2.5], "red"],
    [[0, 0, 10], "green"], // median, not mean
    [[0, 3, 3], "red"],
  ])("median of %j gives %s", async (values, expected) => {
    await reporters("c", values);
    expect((await status()).get("c")?.status).toBe(expected);
  });

  it("uses the month's thresholds (3 mites/day is orange in July, red in August)", async () => {
    await reporters("july", [3, 3, 3], "2026-07-10");
    await reporters("aug", [3, 3, 3], "2026-08-15");
    expect((await status("2026-07-20")).get("july")?.status).toBe("orange");
    expect((await status("2026-08-20")).get("aug")?.status).toBe("red");
  });

  it("alcohol_wash and sugar_roll use % thresholds (green < 1, red > 3)", async () => {
    await reporters("wash-green", [0.5, 0.5, 0.5], "2026-08-15", "alcohol_wash");
    await reporters("roll-orange", [2, 2, 2], "2026-08-15", "sugar_roll");
    await reporters("wash-red", [4, 4, 4], "2026-08-15", "alcohol_wash");
    const s = await status();
    expect(s.get("wash-green")?.status).toBe("green");
    expect(s.get("roll-orange")?.status).toBe("orange");
    expect(s.get("wash-red")?.status).toBe("red");
  });

  it("uses the worst status when methods disagree", async () => {
    await reporters("mixed", [0.5, 0.5], "2026-08-15", "natural_drop");
    await reporters("mixed", [5], "2026-08-15", "alcohol_wash");
    const s = await status();
    expect(s.get("mixed")?.status).toBe("red");
  });

  it("ignores treatment_drop for the traffic light", async () => {
    await reporters("only-treatment", [500, 500, 500], "2026-08-15", "treatment_drop");
    const ids = await reporters("green-plus-treatment", [0.5, 0.5, 0.5]);
    for (const id of ids) await count(id, "2026-08-16", "treatment_drop", 1000);
    const s = await status();
    expect(s.has("only-treatment")).toBe(false);
    expect(s.get("green-plus-treatment")?.status).toBe("green");
  });

  it("omits months without thresholds (e.g. December)", async () => {
    await reporters("winter", [5, 5, 5], "2026-12-01");
    expect((await status("2026-12-03")).has("winter")).toBe(false);
  });
});

describe("thresholds per country", () => {
  async function danishThresholds(greenBelow: number, redAbove: number) {
    await db.query(
      `insert into public.thresholds (country, method, month, green_below, red_above)
       values ('DK', 'natural_drop', 8, $1, $2)`,
      [greenBelow, redAbove],
    );
  }

  it("gives Danish apiaries no colour while Denmark has no thresholds", async () => {
    await reporters("dk", [3, 3, 3], "2026-08-15", "natural_drop", "DK");
    expect((await status()).has("dk")).toBe(false);
  });

  it("uses Danish thresholds for Danish apiaries", async () => {
    await danishThresholds(5, 10); // 3 mites/day: red in Norway in August, green in this DK setup
    await reporters("dk", [3, 3, 3], "2026-08-15", "natural_drop", "DK");
    await reporters("no", [3, 3, 3], "2026-08-15", "natural_drop", "NO");
    const s = await status();
    expect(s.get("dk")?.status).toBe("green");
    expect(s.get("no")?.status).toBe("red");
  });

  it("counts only reporters whose country has thresholds", async () => {
    await reporters("mixed", [0.5, 0.5], "2026-08-15", "natural_drop", "NO");
    await reporters("mixed", [0.5], "2026-08-15", "natural_drop", "DK");
    expect((await status()).has("mixed")).toBe(false); // only 2 eligible reporters
  });

  it("applies each country's thresholds within a border cell and shows the worst", async () => {
    await danishThresholds(5, 10);
    await reporters("border", [3, 3], "2026-08-15", "natural_drop", "DK"); // green under DK limits
    await reporters("border", [3], "2026-08-15", "natural_drop", "NO"); // red under NO limits
    const row = (await status()).get("border");
    expect(row?.status).toBe("red");
    expect(row?.reporters).toBe("3+");
  });

  it("rejects thresholds without a country or with an unknown country", async () => {
    await db.query("savepoint sp");
    await expect(
      db.query("insert into public.thresholds (method, month, green_below, red_above) values ('sugar_roll', 4, 1, 3)"),
    ).rejects.toThrow();
    await db.query("rollback to savepoint sp");
    await expect(
      db.query("insert into public.thresholds (country, method, month, green_below, red_above) values ('SE', 'sugar_roll', 4, 1, 3)"),
    ).rejects.toThrow();
    await db.query("rollback to savepoint sp");
  });
});

describe("October thresholds (natural_drop: green < 1, red > 2, as August–September)", () => {
  it.each([
    [0.5, "green"],
    [1.5, "orange"],
    [3, "red"],
  ])("%s mites/day in October is %s", async (v, expected) => {
    await reporters("oct", [v, v, v], "2026-10-10");
    expect((await status("2026-10-15")).get("oct")?.status).toBe(expected);
  });
});

async function treatment(apiaryId: string, started: string, ended: string | null) {
  await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'oxalic_drip', $2, $3)", [
    apiaryId,
    started,
    ended,
  ]);
}

/** Apiary with a treatment ended on 2026-08-20 and natural_drop counts afterwards. */
async function treatedApiary(owner: string, cell: string, drops: [string, number][], ended: string | null = "2026-08-20") {
  const id = await apiary(owner, cell);
  await treatment(id, "2026-08-01", ended);
  for (const [d, v] of drops) await count(id, d, "natural_drop", v);
  return id;
}

async function flagged(asOf = "2026-09-25") {
  const { rows } = await db.query<{ apiary_id: string }>("select apiary_id from private.apiary_reinvasion(28, $1)", [asOf]);
  return new Set(rows.map((r) => r.apiary_id));
}

const RISING: [string, number][] = [["2026-08-28", 0.5], ["2026-09-20", 1.5]];

describe("reinvasion flag per apiary", () => {
  it("flags rising drop after treatment: latest at least double the first and above green", async () => {
    const id = await treatedApiary(await user(), "c", RISING);
    expect((await flagged()).has(id)).toBe(true);
  });

  it.each([
    ["latest below double the first", [["2026-08-28", 1], ["2026-09-20", 1.5]]],
    ["latest not above green (1 mite/day in September)", [["2026-08-28", 0.2], ["2026-09-20", 0.9]]],
    ["only one count after treatment", [["2026-09-20", 3]]],
  ] as const)("does not flag when %s", async (_name, drops) => {
    const id = await treatedApiary(await user(), "c", drops as unknown as [string, number][]);
    expect((await flagged()).has(id)).toBe(false);
  });

  it("ignores counts before the treatment ended and treatments not yet ended", async () => {
    const before = await treatedApiary(await user(), "c", [["2026-08-10", 0.2], ["2026-09-20", 3]]);
    const ongoing = await treatedApiary(await user(), "c", RISING, null);
    const f = await flagged();
    expect(f.has(before)).toBe(false);
    expect(f.has(ongoing)).toBe(false);
  });

  it("uses only the latest ended treatment", async () => {
    const id = await treatedApiary(await user(), "c", RISING);
    await treatment(id, "2026-09-01", "2026-09-10"); // later treatment: only the 09-20 count remains
    expect((await flagged()).has(id)).toBe(false);
  });

  it("needs the latest count inside the window", async () => {
    const id = await treatedApiary(await user(), "c", RISING);
    expect((await flagged("2026-10-30")).has(id)).toBe(false);
  });

  it("ignores treatment_drop", async () => {
    const id = await treatedApiary(await user(), "c", [["2026-08-28", 0.5]]);
    await count(id, "2026-09-20", "treatment_drop", 900);
    expect((await flagged()).has(id)).toBe(false);
  });
});

describe("reinvasion flag per cell", () => {
  it("is set when flagged apiaries belong to 2 different beekeepers", async () => {
    await treatedApiary(await user(), "c", RISING);
    await treatedApiary(await user(), "c", RISING);
    await reporters("c", [0.5], "2026-09-20");
    expect((await status("2026-09-25")).get("c")?.reinvasion_flag).toBe(true);
  });

  it("is not set for 2 flagged apiaries of the same beekeeper", async () => {
    const owner = await user();
    await treatedApiary(owner, "c", RISING);
    await treatedApiary(owner, "c", RISING);
    await reporters("c", [0.5, 0.5], "2026-09-20");
    const row = (await status("2026-09-25")).get("c");
    expect(row).toBeDefined();
    expect(row?.reinvasion_flag).toBe(false);
  });

  it("is never shown for a cell with fewer than 3 reporters", async () => {
    await treatedApiary(await user(), "c", RISING);
    await treatedApiary(await user(), "c", RISING);
    expect((await status("2026-09-25")).has("c")).toBe(false);
  });
});

describe("development clock", () => {
  it("public_cell_status follows private.dev_clock when set", async () => {
    await reporters("c", [0.5, 0.5, 0.5], "2026-09-20");
    await db.query("insert into private.dev_clock (today) values ('2026-09-25')");
    const { rows } = await db.query("select * from public.public_cell_status(28)");
    expect(rows.map((r) => r.h3_cell)).toContain("c");
  });

  it("is not readable or writable for API roles", async () => {
    await db.query("set local role authenticated");
    await expect(db.query("select * from private.dev_clock")).rejects.toThrow(/permission denied/);
  });
});

describe("time window", () => {
  it("includes the last 28 days only and ignores future dates", async () => {
    await reporters("old", [3, 3, 3], "2026-07-23"); // 28 days before 2026-08-20 -> outside
    await reporters("edge", [3, 3, 3], "2026-07-24"); // 27 days before -> inside
    await reporters("future", [3, 3, 3], "2026-08-21");
    const s = await status("2026-08-20");
    expect(s.has("old")).toBe(false);
    expect(s.has("edge")).toBe(true);
    expect(s.has("future")).toBe(false);
  });

  it("clamps the window to at least 7 days", async () => {
    await reporters("week", [0.5, 0.5, 0.5], "2026-08-15");
    expect((await status("2026-08-20", 1)).has("week")).toBe(true);
  });

  it("reports the date of the latest count", async () => {
    const ids = await reporters("dated", [0.5, 0.5, 0.5], "2026-08-10");
    await count(ids[0], "2026-08-18", "natural_drop", 0.5);
    const row = (await status()).get("dated")!;
    expect(row.updated_at).toBe("2026-08-18");
    expect(row.reinvasion_flag).toBe(false);
  });
});

describe("public_cell_status", () => {
  it("is the wrapper over today's date and returns only aggregate columns", async () => {
    const { rows, fields } = await db.query("select * from public.public_cell_status(28)");
    expect(fields.map((f) => f.name)).toEqual(["h3_cell", "status", "reporters", "reinvasion_flag", "updated_at"]);
    const { rows: expected } = await db.query("select * from private.cell_status(28, current_date)");
    expect(rows).toEqual(expected);
  });
});

describe("performance", () => {
  it("handles 500 cells quickly even with stale planner statistics", async () => {
    // Set-based insert inside the test transaction: the planner has no statistics for these rows.
    await db.query(`
      with u as (
        insert into auth.users (id, email)
        select gen_random_uuid(), 'perf-' || g || '@example.test' from generate_series(1, 1500) g
        returning id
      ), numbered as (
        select id, row_number() over () as rn from u
      ), a as (
        insert into public.apiaries (owner_id, lat, lng, h3_cell)
        select id, 60, 10, 'perf-cell-' || (rn % 500) from numbered
        returning id
      )
      insert into public.mite_counts (apiary_id, counted_on, method, value)
      select id, date '2026-08-15', 'natural_drop', 1.5 from a`);
    const t0 = performance.now();
    const s = await status();
    const ms = performance.now() - t0;
    expect([...s.keys()].filter((k) => k.startsWith("perf-cell-"))).toHaveLength(500);
    expect(ms).toBeLessThan(1000);
  });
});

describe("function privileges", () => {
  async function asRole<T>(role: string, sql: string): Promise<T[]> {
    await db.query("savepoint priv");
    try {
      await db.query(`set local role ${role}`);
      const { rows } = await db.query(sql);
      return rows as T[];
    } finally {
      await db.query("rollback to savepoint priv");
    }
  }

  it("lets anon read today's status but not choose the date", async () => {
    await expect(asRole("anon", "select * from public.public_cell_status(28)")).resolves.toBeDefined();
    await expect(asRole("anon", "select * from private.cell_status(28, '2026-08-20')")).rejects.toThrow(/permission denied/);
    await expect(asRole("authenticated", "select * from private.cell_status(28, '2026-08-20')")).rejects.toThrow(/permission denied/);
  });

  it("does not let anon delete accounts", async () => {
    await expect(asRole("anon", "select private.delete_current_user()")).rejects.toThrow(/permission denied/);
    await expect(asRole("anon", "select public.delete_my_account()")).rejects.toThrow(/permission denied/);
  });

  it("keeps SECURITY DEFINER out of the public schema", async () => {
    const { rows } = await db.query(
      "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef",
    );
    expect(rows).toEqual([]);
  });
});
