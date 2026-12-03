// Colony losses: validation, reporting windows ("locked after the deadline") and the loss map aggregate.
// Direct postgres connection; "today" is set with the varroavarsel.today setting (postgres only).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { DB_URL } from "./env";

pg.types.setTypeParser(1700, (v: string) => Number(v)); // numeric -> number

const db = new pg.Client({ connectionString: DB_URL });

beforeAll(() => db.connect());
afterAll(() => db.end());
beforeEach(() => db.query("begin; delete from private.dev_clock"));
afterEach(() => db.query("rollback"));

const setToday = (d: string) => db.query(`select set_config('varroavarsel.today', $1, true)`, [d]);

async function apiary(cell: string, owner?: string, country = "NO"): Promise<string> {
  const id = owner ?? randomUUID();
  if (!owner) await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
  const { rows } = await db.query(
    "insert into public.apiaries (owner_id, lat, lng, h3_cell, country) values ($1, 60, 10, $2, $3) returning id, owner_id",
    [id, cell, country],
  );
  return rows[0].id;
}

type Loss = {
  season?: string;
  period?: "autumn" | "winter";
  colonies_start: number;
  lost_dead_or_empty?: number;
  lost_queen_problems?: number;
  lost_natural_disaster?: number;
  merged?: number;
  suspected_causes?: string[];
  signs?: string[];
};

async function report(apiaryId: string, l: Loss) {
  await db.query(
    `insert into public.colony_losses (apiary_id, season, period, colonies_start, lost_dead_or_empty,
       lost_queen_problems, lost_natural_disaster, merged, suspected_causes, signs)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      apiaryId,
      l.season ?? "2026/2027",
      l.period ?? "autumn",
      l.colonies_start,
      l.lost_dead_or_empty ?? 0,
      l.lost_queen_problems ?? 0,
      l.lost_natural_disaster ?? 0,
      l.merged ?? 0,
      l.suspected_causes ?? [],
      l.signs ?? [],
    ],
  );
}

/** Runs fn and expects it to fail, without aborting the surrounding transaction. */
async function expectFail(fn: () => Promise<unknown>, pattern?: RegExp) {
  await db.query("savepoint f");
  try {
    await expect(fn()).rejects.toThrow(pattern);
  } finally {
    await db.query("rollback to savepoint f");
  }
}

type Row = { h3_cell: string; status: string; loss_pct: number; reporters: string; varroa_share_pct: number };
async function losses(season = "2026/2027", period = "autumn", asOf = "2027-01-02") {
  const { rows } = await db.query<Row>("select * from private.cell_losses($1, $2, $3)", [season, period, asOf]);
  return new Map(rows.map((r) => [r.h3_cell, r]));
}

describe("reporting windows", () => {
  it.each([
    ["2026-10-01", "autumn", true],
    ["2026-12-31", "autumn", true],
    ["2026-09-30", "autumn", false],
    ["2027-01-01", "autumn", false],
    ["2027-03-01", "winter", true],
    ["2027-05-31", "winter", true],
    ["2027-02-28", "winter", false],
    ["2027-06-01", "winter", false],
  ] as const)("on %s, %s 2026/2027 is open: %s", async (today, period, open) => {
    await setToday(today);
    const id = await apiary("c");
    const run = () => report(id, { period, colonies_start: 5 });
    if (open) await run();
    else await expectFail(run, /reporting period closed/);
  });

  it("locks changes after the deadline but still allows deletion", async () => {
    await setToday("2026-11-01");
    const id = await apiary("c");
    await report(id, { colonies_start: 5, lost_dead_or_empty: 1 });
    await setToday("2027-01-05");
    await expectFail(() => db.query("update public.colony_losses set lost_dead_or_empty = 2 where apiary_id = $1", [id]), /reporting period closed/);
    const del = await db.query("delete from public.colony_losses where apiary_id = $1", [id]);
    expect(del.rowCount).toBe(1);
  });

  it("cannot move a report into a closed period", async () => {
    await setToday("2026-11-01");
    const id = await apiary("c");
    await report(id, { colonies_start: 5 });
    await expectFail(
      () => db.query("update public.colony_losses set season = '2025/2026' where apiary_id = $1", [id]),
      /reporting period closed/,
    );
  });

  it("allows only one report per apiary, season and period", async () => {
    await setToday("2026-11-01");
    const id = await apiary("c");
    await report(id, { colonies_start: 5 });
    await expectFail(() => report(id, { colonies_start: 6 }), /duplicate key/);
  });
});

describe("validation", () => {
  beforeEach(() => setToday("2026-11-01"));

  it.each([
    ["losses + merged above colonies at start", { colonies_start: 3, lost_dead_or_empty: 2, merged: 2 }],
    ["zero colonies at start", { colonies_start: 0 }],
    ["unknown suspected cause", { colonies_start: 3, suspected_causes: ["aliens"] }],
    ["unknown sign", { colonies_start: 3, signs: ["glitter"] }],
    ["season with non-consecutive years", { colonies_start: 3, season: "2026/2028" }],
  ])("rejects %s", async (_name, l) => {
    const id = await apiary("c");
    await expectFail(() => report(id, l as Loss));
  });

  it("accepts all known causes and signs", async () => {
    const id = await apiary("c");
    await report(id, {
      colonies_start: 10,
      lost_dead_or_empty: 2,
      lost_queen_problems: 1,
      lost_natural_disaster: 1,
      merged: 2,
      suspected_causes: ["varroa_virus", "starvation", "nosema", "queen", "robbing", "weather", "unknown", "other"],
      signs: ["dead_bees_head_in_cells", "empty_hive_few_bees", "deformed_wings", "dysentery", "mites_on_bottom", "stores_left"],
    });
  });
});

describe("loss map aggregate", () => {
  beforeEach(() => setToday("2026-11-01"));

  it("is hidden until the reporting period has ended", async () => {
    for (let i = 0; i < 3; i++) await report(await apiary("c"), { colonies_start: 10, lost_dead_or_empty: 1 });
    expect((await losses("2026/2027", "autumn", "2026-12-31")).size).toBe(0);
    expect((await losses("2026/2027", "autumn", "2027-01-01")).size).toBe(1);
  });

  it("winter is published from 1 June", async () => {
    await setToday("2027-04-01");
    for (let i = 0; i < 3; i++) await report(await apiary("w"), { period: "winter", colonies_start: 10, lost_dead_or_empty: 1 });
    expect((await losses("2026/2027", "winter", "2027-05-31")).size).toBe(0);
    expect((await losses("2026/2027", "winter", "2027-06-01")).get("w")?.loss_pct).toBe(10);
  });

  it("omits cells with fewer than 3 distinct reporters", async () => {
    for (let i = 0; i < 2; i++) await report(await apiary("two"), { colonies_start: 10 });
    const ownerApiary = await apiary("same");
    const { rows } = await db.query("select owner_id from public.apiaries where id = $1", [ownerApiary]);
    await report(ownerApiary, { colonies_start: 10 });
    for (let i = 0; i < 2; i++) await report(await apiary("same", rows[0].owner_id), { colonies_start: 10 });
    const s = await losses();
    expect(s.has("two")).toBe(false);
    expect(s.has("same")).toBe(false);
  });

  it("computes loss % over all colonies (merged colonies are not losses)", async () => {
    await report(await apiary("c"), { colonies_start: 10, lost_dead_or_empty: 2, merged: 3 });
    await report(await apiary("c"), { colonies_start: 20, lost_queen_problems: 1, lost_natural_disaster: 1 });
    await report(await apiary("c"), { colonies_start: 10 });
    const row = (await losses()).get("c")!;
    expect(row.loss_pct).toBe(10); // 4 of 40
    expect(row.status).toBe("orange"); // 10 % is not below 10
    expect(row.reporters).toBe("3+");
  });

  it.each([
    [[0, 0, 0], "green"],
    [[1, 0, 0], "green"], // 3.3 %
    [[2, 2, 2], "orange"], // 20 %
    [[3, 3, 3], "red"], // 30 %
  ])("losses %j of 10 each give %s", async (lost, expected) => {
    for (const l of lost) await report(await apiary("c"), { colonies_start: 10, lost_dead_or_empty: l });
    expect((await losses()).get("c")?.status).toBe(expected);
  });

  it("reports the share of reports with suspected varroa/virus, rounded to 10 %", async () => {
    await report(await apiary("c"), { colonies_start: 10, lost_dead_or_empty: 3, suspected_causes: ["varroa_virus", "starvation"] });
    await report(await apiary("c"), { colonies_start: 10, suspected_causes: ["unknown"] });
    await report(await apiary("c"), { colonies_start: 10 });
    expect((await losses()).get("c")?.varroa_share_pct).toBe(30); // 1 of 3 = 33 %
  });

  it("returns nothing for invalid input", async () => {
    expect((await losses("2026", "autumn")).size).toBe(0);
    expect((await losses("2026/2027", "spring")).size).toBe(0);
  });

  it("public_cell_losses wraps today's date and exposes only aggregate columns", async () => {
    for (let i = 0; i < 3; i++) await report(await apiary("c"), { colonies_start: 10, lost_dead_or_empty: 1 });
    await setToday("2027-01-02");
    const { rows, fields } = await db.query("select * from public.public_cell_losses('2026/2027', 'autumn')");
    expect(fields.map((f) => f.name)).toEqual(["h3_cell", "status", "loss_pct", "reporters", "varroa_share_pct"]);
    expect(rows).toHaveLength(1);
  });

  it("anon can call public_cell_losses but not the private function with a chosen date", async () => {
    await db.query("savepoint r");
    await db.query("set local role anon");
    await db.query("select * from public.public_cell_losses('2026/2027', 'autumn')");
    await db.query("rollback to savepoint r");
    await db.query("set local role anon");
    await expectFail(() => db.query("select * from private.cell_losses('2026/2027', 'autumn', '2027-01-02')"), /permission denied/);
  });
});
