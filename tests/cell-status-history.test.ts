// Development over time: the traffic light per completed calendar month.
// Runs against private.cell_status_history(season_year, as_of). Each test is rolled back.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { DB_URL } from "./env";

pg.types.setTypeParser(1082, (v: string) => v);

const db = new pg.Client({ connectionString: DB_URL });
beforeAll(() => db.connect());
afterAll(() => db.end());
beforeEach(() => db.query("begin; delete from private.dev_clock"));
afterEach(() => db.query("rollback"));

async function user() {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
  return id;
}
async function apiary(owner: string, cell: string, country = "NO") {
  const { rows } = await db.query(
    "insert into public.apiaries (owner_id, lat, lng, h3_cell, country) values ($1, 60, 10, $2, $3) returning id",
    [owner, cell, country],
  );
  return rows[0].id as string;
}
async function count(apiaryId: string, date: string, value: number, method = "natural_drop") {
  await db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, $2, $3, $4)", [
    apiaryId, date, method, value,
  ]);
}
/** One new user + apiary per entry, each with one count on `date`. */
async function reporters(cell: string, date: string, values: number[]) {
  for (const v of values) await count(await apiary(await user(), cell), date, v);
}

type Row = { month: string; h3_cell: string; status: string; reporters: string; reinvasion_flag: boolean; updated_at: string };
async function history(year = 2026, asOf = "2026-12-01") {
  const { rows } = await db.query<Row>("select * from private.cell_status_history($1, $2)", [year, asOf]);
  return rows;
}
const cellMonth = (rows: Row[], cell: string, month: string) => rows.find((r) => r.h3_cell === cell && r.month === month);

describe("minimum reporters per month (MIN_REPORTERS = 3)", () => {
  it("omits a cell-month with 2 reporters and shows it with 3", async () => {
    await reporters("two", "2026-08-10", [0.5, 0.5]);
    await reporters("three", "2026-08-10", [0.5, 0.5, 0.5]);
    const rows = await history();
    expect(cellMonth(rows, "two", "2026-08-01")).toBeUndefined();
    expect(cellMonth(rows, "three", "2026-08-01")).toMatchObject({ status: "green", reporters: "3+" });
  });

  it("does not combine reporters from two months, although a 4-week window would", async () => {
    await reporters("split", "2026-08-25", [3, 3]);
    await reporters("split", "2026-09-05", [3]);
    const rows = await history();
    expect(rows.filter((r) => r.h3_cell === "split")).toEqual([]);
    // The live map's rolling window on 2026-09-10 does see three reporters.
    const live = await db.query("select status from private.cell_status(28, '2026-09-10') where h3_cell = 'split'");
    expect(live.rows).toEqual([{ status: "red" }]);
  });

  it("evaluates every month on its own", async () => {
    await reporters("both", "2026-08-10", [0.5, 0.5, 0.5]); // green in August
    await reporters("both", "2026-09-10", [3, 3]); // only 2 in September
    await reporters("both", "2026-10-10", [3, 3, 3]); // red in October
    const rows = await history().then((r) => r.filter((x) => x.h3_cell === "both"));
    expect(rows.map((r) => [r.month, r.status])).toEqual([
      ["2026-08-01", "green"],
      ["2026-10-01", "red"],
    ]);
  });

  it("counts distinct users, not apiaries", async () => {
    const owner = await user();
    for (let i = 0; i < 3; i++) await count(await apiary(owner, "one-user"), "2026-08-10", 0.5);
    expect((await history()).some((r) => r.h3_cell === "one-user")).toBe(false);
  });

  it("reports buckets, not exact numbers", async () => {
    await reporters("six", "2026-08-10", [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    expect(cellMonth(await history(), "six", "2026-08-01")?.reporters).toBe("5+");
  });
});

describe("calendar months", () => {
  it("puts the last day in its month and the first day of the next month outside it", async () => {
    await reporters("edge", "2026-08-31", [3, 3, 3]);
    await reporters("edge", "2026-09-01", [0.5, 0.5, 0.5]);
    const rows = await history();
    expect(cellMonth(rows, "edge", "2026-08-01")).toMatchObject({ status: "red", updated_at: "2026-08-31" });
    expect(cellMonth(rows, "edge", "2026-09-01")).toMatchObject({ status: "green", updated_at: "2026-09-01" });
  });

  it("only returns completed months", async () => {
    await reporters("c", "2026-08-10", [0.5, 0.5, 0.5]);
    await reporters("c", "2026-09-10", [0.5, 0.5, 0.5]);
    // On 30 September, September is not complete; on 1 October it is.
    const months = async (asOf: string) => (await history(2026, asOf)).filter((r) => r.h3_cell === "c").map((r) => r.month);
    expect(await months("2026-09-30")).toEqual(["2026-08-01"]);
    expect(await months("2026-10-01")).toEqual(["2026-08-01", "2026-09-01"]);
  });

  it("returns nothing for future years or years before the service", async () => {
    await reporters("c", "2026-08-10", [0.5, 0.5, 0.5]);
    expect(await history(2027, "2026-12-01")).toEqual([]);
    expect(await history(2025, "2026-12-01")).toEqual([]);
  });

  it("uses the thresholds of the month and the apiary's country", async () => {
    // July: natural_drop green < 2, red > 5 — 1.5 is green in July but would be orange in August.
    await reporters("july", "2026-07-15", [1.5, 1.5, 1.5]);
    expect(cellMonth(await history(), "july", "2026-07-01")?.status).toBe("green");
    // Denmark has no thresholds yet: no colour, and DK users do not count as reporters.
    for (const v of [0.5, 0.5, 0.5]) await count(await apiary(await user(), "dk", "DK"), "2026-08-10", v);
    expect((await history()).some((r) => r.h3_cell === "dk")).toBe(false);
  });

  it("flags reinvasion with the latest count inside the month", async () => {
    for (let i = 0; i < 3; i++) {
      const a = await apiary(await user(), "re");
      await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'formic', '2026-08-01', '2026-08-20')", [a]);
      await count(a, "2026-08-25", 1);
      await count(a, "2026-09-15", i < 2 ? 3 : 1);
    }
    const rows = await history();
    expect(cellMonth(rows, "re", "2026-08-01")?.reinvasion_flag).toBe(false);
    expect(cellMonth(rows, "re", "2026-09-01")?.reinvasion_flag).toBe(true);
  });
});

describe("public_cell_status_history", () => {
  async function asRole(role: string, sql: string, params: unknown[] = []) {
    await db.query("savepoint priv");
    try {
      await db.query(`set local role ${role}`);
      return (await db.query(sql, params)).rows;
    } finally {
      await db.query("rollback to savepoint priv");
    }
  }

  it("is relative to today, with the same 3-reporter rule", async () => {
    await db.query("select set_config('varroavarsel.today', '2026-10-01', true)");
    await reporters("p", "2026-09-10", [0.5, 0.5, 0.5]);
    await reporters("p2", "2026-09-10", [0.5, 0.5]);
    const { rows } = await db.query("select * from public.public_cell_status_history(2026) where h3_cell in ('p', 'p2')");
    expect(rows.map((r) => [r.month, r.h3_cell, r.status])).toEqual([["2026-09-01", "p", "green"]]);
  });

  it("returns only cell ids and aggregates", async () => {
    const out = await db.query(
      "select proargnames from pg_proc where oid = 'public.public_cell_status_history(int)'::regprocedure",
    );
    expect(out.rows[0].proargnames).toEqual(["season_year", "month", "h3_cell", "status", "reporters", "reinvasion_flag", "updated_at"]);
  });

  it("lets anon and authenticated call the wrapper, but not choose the date", async () => {
    for (const role of ["anon", "authenticated"]) {
      await expect(asRole(role, "select * from public.public_cell_status_history(2026)")).resolves.toBeDefined();
      await expect(asRole(role, "select * from private.cell_status_history(2026, '2026-12-01')")).rejects.toThrow(/permission denied/);
    }
  });
});
