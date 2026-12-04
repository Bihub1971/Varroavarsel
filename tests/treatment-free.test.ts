// Treatment-free apiaries: management column (owner only), map invariance, reminders and national statistics.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { DB_URL } from "./env";

pg.types.setTypeParser(1082, (v: string) => v); // date -> 'YYYY-MM-DD'
pg.types.setTypeParser(1700, (v: string) => Number(v)); // numeric -> number

const db = new pg.Client({ connectionString: DB_URL });
beforeAll(() => db.connect());
afterAll(() => db.end());
// Demo data is hidden inside the rolled-back transaction.
beforeEach(() =>
  db.query(
    "begin; delete from private.dev_clock; delete from public.reminder_settings; delete from public.apiaries",
  ),
);
afterEach(() => db.query("rollback"));

const setToday = (d: string) => db.query(`select set_config('varroavarsel.today', $1, true)`, [d]);

async function user(reminders?: { monthly: boolean }) {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
  if (reminders)
    await db.query("insert into public.reminder_settings (user_id, enabled, monthly_counts) values ($1, true, $2)", [
      id,
      reminders.monthly,
    ]);
  return id;
}
async function apiary(owner: string, management: "treated" | "treatment_free" = "treated", cell = "c1") {
  const { rows } = await db.query(
    "insert into public.apiaries (owner_id, name, lat, lng, h3_cell, management) values ($1, 'A', 60, 10, $2, $3) returning id",
    [owner, cell, management],
  );
  return rows[0].id as string;
}
const count = (a: string, on: string, value: number, method = "natural_drop") =>
  db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, $2, $3, $4)", [a, on, method, value]);
const treatment = (a: string, start: string, end: string) =>
  db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'formic', $2, $3)", [a, start, end]);

async function asUser(id: string) {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: "authenticated" })]);
}
async function asAnon() {
  await db.query("set local role anon");
}
async function expectFail(sql: string, params: unknown[], pattern: RegExp) {
  await db.query("savepoint f");
  try {
    await expect(db.query(sql, params)).rejects.toThrow(pattern);
  } finally {
    await db.query("rollback to savepoint f");
  }
}

describe("management column", () => {
  it("defaults to treated and only accepts the two values", async () => {
    const u = await user();
    const { rows } = await db.query(
      "insert into public.apiaries (owner_id, lat, lng, h3_cell) values ($1, 60, 10, 'c') returning management",
      [u],
    );
    expect(rows[0].management).toBe("treated");
    await expectFail("update public.apiaries set management = 'organic'", [], /invalid input value for enum/);
  });

  it("the owner can change it, another user cannot see or change it, anon sees nothing", async () => {
    const a = await user();
    const b = await user();
    const id = await apiary(a);
    await asUser(b);
    expect((await db.query("update public.apiaries set management = 'treatment_free' where id = $1", [id])).rowCount).toBe(0);
    expect((await db.query("select management from public.apiaries")).rows).toEqual([]);
    await db.query("reset role");
    await asUser(a);
    expect((await db.query("update public.apiaries set management = 'treatment_free' where id = $1", [id])).rowCount).toBe(1);
    expect((await db.query("select management from public.apiaries")).rows).toEqual([{ management: "treatment_free" }]);
    await db.query("reset role");
    await asAnon();
    await expectFail("select management from public.apiaries", [], /permission denied/);
  });

  it("clients still cannot move an apiary directly", async () => {
    const a = await user();
    const id = await apiary(a);
    await asUser(a);
    await expectFail("update public.apiaries set lat = 61 where id = $1", [id], /permission denied/);
  });
});

describe("the map never depends on management", () => {
  async function snapshot() {
    const live = await db.query("select * from private.cell_status(28, '2026-09-20') order by h3_cell");
    const hist = await db.query("select * from private.cell_status_history(2026, '2026-12-04') order by month, h3_cell");
    const loss = await db.query("select * from private.cell_losses('2026/2027', 'autumn', '2027-01-02') order by h3_cell");
    return JSON.stringify([live.rows, hist.rows, loss.rows]);
  }

  it("flipping every apiary between treated and treatment-free gives identical public results", async () => {
    await setToday("2026-11-15"); // autumn loss reporting open
    for (let i = 0; i < 4; i++) {
      const u = await user();
      const a = await apiary(u, i % 2 ? "treatment_free" : "treated", "861f0d5c7ffffff");
      await count(a, "2026-09-10", 1 + i);
      await count(a, "2026-08-10", 3 + i);
      await db.query(
        "insert into public.colony_losses (apiary_id, season, period, colonies_start, lost_dead_or_empty) values ($1, '2026/2027', 'autumn', 10, $2)",
        [a, i],
      );
    }
    const before = await snapshot();
    expect(before).toContain("861f0d5c7ffffff");
    await db.query("update public.apiaries set management = 'treatment_free'");
    expect(await snapshot()).toBe(before);
    await db.query("update public.apiaries set management = 'treated'");
    expect(await snapshot()).toBe(before);
  });

  it("no public function returns a management column", async () => {
    const { rows } = await db.query(
      `select p.proname, array_to_string(p.proargnames, ',') as args
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'public_%'`,
    );
    expect(rows.length).toBeGreaterThan(3);
    for (const r of rows) expect(r.args ?? "", r.proname).not.toMatch(/management/);
  });
});

describe("reminders", () => {
  async function due(asOf: string) {
    const { rows } = await db.query("select apiary_id, kind, treatment_ended, due_on from private.due_reminders($1) order by due_on", [asOf]);
    return rows as { apiary_id: string; kind: string; treatment_ended: string | null; due_on: string }[];
  }

  it("no after-treatment reminders for treatment-free apiaries", async () => {
    const u = await user({ monthly: false });
    const treated = await apiary(u);
    const free = await apiary(u, "treatment_free");
    await treatment(treated, "2026-08-01", "2026-08-20");
    await treatment(free, "2026-08-01", "2026-08-20");
    expect(await due("2026-09-10")).toEqual([
      { apiary_id: treated, kind: "after_treatment", treatment_ended: "2026-08-20", due_on: "2026-09-10" },
    ]);
  });

  it.each([
    ["2026-04-30", []],
    ["2026-05-01", ["2026-05-01"]],
    ["2026-05-07", ["2026-05-01"]], // catch-up within a week
    ["2026-05-08", []],
    ["2026-08-01", ["2026-08-01"]],
    ["2026-10-01", ["2026-10-01"]],
    ["2026-11-01", []],
  ])("monthly reminder for treatment-free apiaries on %s: %j", async (asOf, expected) => {
    const u = await user({ monthly: true });
    const free = await apiary(u, "treatment_free");
    const rows = await due(asOf);
    expect(rows.map((r) => r.due_on)).toEqual(expected);
    for (const r of rows) expect(r).toMatchObject({ apiary_id: free, kind: "monthly", treatment_ended: null });
  });

  it("monthly only when opted in, reminders are on and the apiary is treatment-free", async () => {
    await apiary(await user({ monthly: false }), "treatment_free");
    await apiary(await user({ monthly: true }), "treated");
    const off = await user({ monthly: true });
    await db.query("update public.reminder_settings set enabled = false where user_id = $1", [off]);
    await apiary(off, "treatment_free");
    await apiary(await user(), "treatment_free"); // no settings at all
    expect(await due("2026-06-01")).toEqual([]);
  });

  it("skipped when counted in the 14 days before, sent when the count is older", async () => {
    const u = await user({ monthly: true });
    const a = await apiary(u, "treatment_free");
    const b = await apiary(u, "treatment_free");
    await count(a, "2026-05-18", 2); // 14 days before 06-01
    await count(b, "2026-05-17", 2); // 15 days before
    expect((await due("2026-06-01")).map((r) => r.apiary_id)).toEqual([b]);
    await count(b, "2026-06-03", 1, "alcohol_wash"); // counted after the due date
    expect(await due("2026-06-04")).toEqual([]);
  });

  it("is not sent twice, and treatments do not hold it back", async () => {
    const u = await user({ monthly: true });
    const a = await apiary(u, "treatment_free");
    await db.query("insert into public.treatments (apiary_id, method, started_on) values ($1, 'brood_break', '2026-06-20')", [a]);
    expect((await due("2026-07-01")).map((r) => r.due_on)).toEqual(["2026-07-01"]);
    await db.query("insert into public.reminder_log (apiary_id, due_on) values ($1, '2026-07-01')", [a]);
    expect(await due("2026-07-02")).toEqual([]);
  });

  it("users can switch the monthly reminder on and off for themselves only", async () => {
    const a = await user({ monthly: false });
    const b = await user({ monthly: false });
    await asUser(a);
    expect((await db.query("update public.reminder_settings set monthly_counts = true")).rowCount).toBe(1);
    await db.query("reset role");
    const { rows } = await db.query("select user_id, monthly_counts from public.reminder_settings order by monthly_counts");
    expect(rows).toEqual([
      { user_id: b, monthly_counts: false },
      { user_id: a, monthly_counts: true },
    ]);
  });
});

describe("national statistics by management", () => {
  async function group(management: "treated" | "treatment_free", users: number, value: number, apiariesEach = 1) {
    for (let i = 0; i < users; i++) {
      const u = await user();
      for (let j = 0; j < apiariesEach; j++) await count(await apiary(u, management, `cell-${management}-${i}`), "2026-08-12", value);
    }
  }
  const counts = async () => (await db.query("select * from private.management_counts(2026, '2026-12-04')")).rows;

  it("nothing until both groups have at least 10 distinct beekeepers", async () => {
    await group("treated", 10, 2);
    await group("treatment_free", 9, 4, 3); // 27 apiaries, but only 9 beekeepers
    expect(await counts()).toEqual([]);
  });

  it("medians for both groups per country, month and method, without reporter counts", async () => {
    await group("treated", 10, 2);
    await group("treatment_free", 10, 4);
    const { rows, fields } = await db.query("select * from private.management_counts(2026, '2026-12-04')");
    expect(rows).toEqual([
      { country: "NO", month: "2026-08-01", method: "natural_drop", treated_median: 2, treatment_free_median: 4 },
    ]);
    expect(fields.map((f) => f.name)).toEqual(["country", "month", "method", "treated_median", "treatment_free_median"]);
  });

  it("also requires 10 treated beekeepers, so the treatment-free figure cannot be derived from a total", async () => {
    await group("treated", 9, 2);
    await group("treatment_free", 12, 4);
    expect(await counts()).toEqual([]);
  });

  it("only completed months", async () => {
    await group("treated", 10, 2);
    await group("treatment_free", 10, 4);
    expect((await db.query("select * from private.management_counts(2026, '2026-08-31')")).rows).toEqual([]);
    expect((await db.query("select * from private.management_counts(2026, '2026-09-01')")).rows).toHaveLength(1);
  });

  it("a marked treatment-free apiary treated in the 12 months before the count counts as treated", async () => {
    await group("treated", 10, 2);
    await group("treatment_free", 10, 4);
    expect(await counts()).toHaveLength(1);
    const { rows } = await db.query("select id from public.apiaries where management = 'treatment_free' limit 1");
    // Brood break and drone brood removal are not treatments.
    await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'brood_break', '2026-06-01', '2026-06-25'), ($1, 'drone_brood_removal', '2026-05-01', null)", [rows[0].id]);
    expect(await counts()).toHaveLength(1);
    // Oxalic acid in the winter before: now only 9 treatment-free beekeepers, and the treated median shifts.
    await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'oxalic_drip', '2025-12-10', '2025-12-10')", [rows[0].id]);
    expect(await counts()).toEqual([]);
  });

  it.each([
    ["oxalic_drip", "2025-08-12", "2025-08-12", false], // exactly 12 months before: no longer counts
    ["oxalic_drip", "2025-08-13", "2025-08-13", true],
    ["formic", "2025-07-20", "2025-08-20", true], // ended within the 12 months
    ["thymol", "2026-08-13", "2026-09-01", false], // started after the count
    ["other", "2026-05-01", null, true],
    ["brood_break", "2026-07-01", "2026-07-25", false],
    ["drone_brood_removal", "2026-05-01", null, false],
  ])("treated_within_year: %s %s-%s before 2026-08-12 -> %s", async (method, start, end, expected) => {
    const a = await apiary(await user(), "treatment_free");
    await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, $2, $3, $4)", [a, method, start, end]);
    const { rows } = await db.query("select private.treated_within_year($1, '2026-08-12') as t, private.effective_management($1, 'treatment_free', '2026-08-12') as m", [a]);
    expect(rows[0]).toEqual({ t: expected, m: expected ? "treated" : "treatment_free" });
  });

  it("losses: only after publication and with 10 + 10 beekeepers", async () => {
    await setToday("2026-11-15");
    for (const [management, lost] of [["treated", 1], ["treatment_free", 3]] as const)
      for (let i = 0; i < 10; i++) {
        const a = await apiary(await user(), management);
        await db.query(
          "insert into public.colony_losses (apiary_id, season, period, colonies_start, lost_dead_or_empty) values ($1, '2026/2027', 'autumn', 10, $2)",
          [a, lost],
        );
      }
    const q = (asOf: string) => db.query("select * from private.management_losses('2026/2027', 'autumn', $1)", [asOf]);
    expect((await q("2026-12-31")).rows).toEqual([]);
    expect((await q("2027-01-01")).rows).toEqual([{ country: "NO", treated_loss_pct: 10, treatment_free_loss_pct: 30 }]);
    // A summer treatment (before the end of the autumn period) moves one apiary to the treated group.
    const free = (await db.query("select id from public.apiaries where management = 'treatment_free' limit 1")).rows[0].id;
    await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'formic', '2026-08-01', '2026-08-08')", [free]);
    expect((await q("2027-01-01")).rows).toEqual([]);
    await db.query("delete from public.treatments where apiary_id = $1", [free]);
    await db.query("delete from public.colony_losses where apiary_id = $1", [free]);
    expect((await q("2027-01-01")).rows).toEqual([]);
  });

  it("anon can call the public wrappers, not the private functions", async () => {
    await asAnon();
    await expect(db.query("select * from public.public_management_counts(2026)")).resolves.toBeDefined();
    await expect(db.query("select * from public.public_management_losses('2026/2027', 'autumn')")).resolves.toBeDefined();
    await expectFail("select * from private.management_counts(2026, '2026-12-04')", [], /permission denied/);
    await expectFail("select * from private.min_management_reporters()", [], /permission denied/);
  });
});
