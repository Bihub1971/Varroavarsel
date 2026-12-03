// E-mail reminders: schedule, opt-in, de-duplication, unsubscribe and privileges.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { DB_URL } from "./env";

pg.types.setTypeParser(1082, (v: string) => v);

const db = new pg.Client({ connectionString: DB_URL });
beforeAll(() => db.connect());
afterAll(() => db.end());
// Demo data (scripts/seed-local-demo.mjs) is hidden inside the rolled-back transaction.
beforeEach(() => db.query("begin; delete from private.dev_clock; delete from public.reminder_settings"));
afterEach(() => db.query("rollback"));

async function user(optIn = true) {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
  if (optIn) await db.query("insert into public.reminder_settings (user_id, enabled) values ($1, true)", [id]);
  return id;
}
async function apiary(owner: string, ended: string | null = "2026-08-20") {
  const { rows } = await db.query(
    "insert into public.apiaries (owner_id, name, lat, lng, h3_cell) values ($1, 'A', 60, 10, 'c') returning id",
    [owner],
  );
  if (ended) {
    await db.query(
      "insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'formic', '2026-08-01', $2)",
      [rows[0].id, ended],
    );
  }
  return rows[0].id as string;
}
async function due(asOf: string) {
  const { rows } = await db.query("select apiary_id, due_on from private.due_reminders($1)", [asOf]);
  return rows as { apiary_id: string; due_on: string }[];
}
async function expectFail(sql: string, params: unknown[], pattern: RegExp) {
  await db.query("savepoint f");
  try {
    await expect(db.query(sql, params)).rejects.toThrow(pattern);
  } finally {
    await db.query("rollback to savepoint f");
  }
}
async function asUser(id: string) {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: "authenticated" })]);
}

describe("schedule: 3 weeks after the treatment ended, then every 3 weeks through October", () => {
  it.each([
    ["2026-09-09", []],
    ["2026-09-10", ["2026-09-10"]],
    ["2026-10-01", ["2026-10-01"]],
    ["2026-10-22", ["2026-10-22"]],
    ["2026-11-12", []], // after 31 October
  ])("on %s due: %j", async (asOf, expected) => {
    await apiary(await user());
    expect((await due(asOf)).map((d) => d.due_on)).toEqual(expected);
  });

  it("catches up a missed day within a week, not later", async () => {
    await apiary(await user());
    expect((await due("2026-09-16")).map((d) => d.due_on)).toEqual(["2026-09-10"]);
    expect(await due("2026-09-17")).toEqual([]);
  });

  it("restarts from the latest ended treatment", async () => {
    const a = await apiary(await user());
    await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'thymol', '2026-09-01', '2026-09-15')", [a]);
    expect((await due("2026-10-06")).map((d) => d.due_on)).toEqual(["2026-10-06"]);
    expect(await due("2026-10-01")).toEqual([]); // 08-20 + 6 weeks no longer applies
  });

  it("sends nothing while a treatment is ongoing", async () => {
    const a = await apiary(await user());
    await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'thymol', '2026-09-01', '2026-09-15')", [a]);
    expect(await due("2026-09-10")).toEqual([]); // thymol ongoing on the 08-20 + 3 weeks date
    await db.query("insert into public.treatments (apiary_id, method, started_on) values ($1, 'other', '2026-09-20')", [a]);
    expect(await due("2026-10-06")).toEqual([]); // still ongoing, no end date
  });

  it("sends nothing for treatments ending after October", async () => {
    await apiary(await user(), "2026-10-20");
    expect(await due("2026-11-10")).toEqual([]);
  });
});

describe("who gets reminders", () => {
  it("only users who opted in", async () => {
    await apiary(await user(false));
    const off = await user();
    await db.query("update public.reminder_settings set enabled = false where user_id = $1", [off]);
    await apiary(off);
    expect(await due("2026-09-10")).toEqual([]);
  });

  it("not twice for the same apiary and due date", async () => {
    const a = await apiary(await user());
    await db.query("insert into public.reminder_log (apiary_id, due_on) values ($1, '2026-09-10')", [a]);
    expect(await due("2026-09-10")).toEqual([]);
  });

  it("not when the apiary was counted from 3 days before the due date", async () => {
    const a = await apiary(await user());
    await db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, '2026-09-07', 'natural_drop', 1)", [a]);
    expect(await due("2026-09-10")).toEqual([]);
  });

  it("still when the last count is older, or only treatment_drop", async () => {
    const a = await apiary(await user());
    await db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, '2026-09-06', 'natural_drop', 1)", [a]);
    await db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, '2026-09-09', 'treatment_drop', 300)", [a]);
    expect(await due("2026-09-10")).toHaveLength(1);
  });
});

describe("settings, consent and unsubscribe", () => {
  it("sets the consent time in the database when switched on", async () => {
    const id = await user(false);
    await asUser(id);
    const { rows } = await db.query(
      "insert into public.reminder_settings (user_id, enabled) values ($1, true) returning consented_at",
      [id],
    );
    expect(rows[0].consented_at).not.toBeNull();
  });

  it("users cannot set the consent time or the token themselves", async () => {
    const id = await user();
    await asUser(id);
    await expectFail("update public.reminder_settings set consented_at = now() where user_id = $1", [id], /permission denied/);
    await expectFail("update public.reminder_settings set unsubscribe_token = gen_random_uuid() where user_id = $1", [id], /permission denied/);
  });

  it("users see and change only their own settings", async () => {
    const a = await user();
    const b = await user();
    await asUser(a);
    const { rows } = await db.query("select user_id from public.reminder_settings");
    expect(rows.map((r) => r.user_id)).toEqual([a]);
    const upd = await db.query("update public.reminder_settings set enabled = false where user_id = $1", [b]);
    expect(upd.rowCount).toBe(0);
  });

  it("unsubscribes with the token, without login", async () => {
    const id = await user();
    const { rows } = await db.query("select unsubscribe_token from public.reminder_settings where user_id = $1", [id]);
    await db.query("set local role anon");
    const ok = await db.query("select public.unsubscribe_reminders($1) as ok", [rows[0].unsubscribe_token]);
    expect(ok.rows[0].ok).toBe(true);
    const unknown = await db.query("select public.unsubscribe_reminders($1) as ok", [randomUUID()]);
    expect(unknown.rows[0].ok).toBe(false);
    await db.query("reset role");
    const { rows: s } = await db.query("select enabled from public.reminder_settings where user_id = $1", [id]);
    expect(s[0].enabled).toBe(false);
  });

  it("is removed with the account", async () => {
    const id = await user();
    await db.query("delete from auth.users where id = $1", [id]);
    const { rows } = await db.query("select 1 from public.reminder_settings where user_id = $1", [id]);
    expect(rows).toHaveLength(0);
  });
});

describe("privileges", () => {
  it.each(["anon", "authenticated"])("%s cannot list due reminders or read the log", async (role) => {
    await db.query(`set local role ${role}`);
    await expectFail("select * from public.due_reminders()", [], /permission denied/);
    await expectFail("select * from public.reminder_log", [], /permission denied/);
  });

  it("anon cannot read reminder settings", async () => {
    await db.query("set local role anon");
    await expectFail("select * from public.reminder_settings", [], /permission denied/);
  });

  it("service_role can list due reminders (used by send-reminders)", async () => {
    await db.query("set local role service_role");
    await db.query("select * from public.due_reminders()");
  });

  it.each(["anon", "authenticated"])("%s cannot read service checks", async (role) => {
    await db.query(`set local role ${role}`);
    await expectFail("select * from public.service_checks", [], /permission denied/);
  });

  it("schedules the weekly Brevo keepalive (Mondays 07:00 UTC)", async () => {
    const { rows } = await db.query("select schedule, command from cron.job where jobname = 'brevo-keepalive'");
    expect(rows).toEqual([{ schedule: "0 7 * * 1", command: "select private.run_brevo_keepalive()" }]);
  });

  it("schedules the daily job", async () => {
    const { rows } = await db.query("select schedule, command from cron.job where jobname = 'send-reminders'");
    expect(rows).toEqual([{ schedule: "0 6 * * *", command: "select private.run_send_reminders()" }]);
  });
});
