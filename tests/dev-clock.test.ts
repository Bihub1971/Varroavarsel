// The development clock (private.dev_clock) only works on a database where a superuser has set
// varroavarsel.dev_clock_allowed = on for the whole database (local stack only).
// Runs as supabase_admin inside a transaction that is rolled back, so both states can be tested
// regardless of whether the local demo data is installed.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { DB_URL } from "./env";

pg.types.setTypeParser(1082, (v: string) => v);

const superUrl = new URL(DB_URL);
superUrl.username = "supabase_admin";
const su = new pg.Client({ connectionString: superUrl.toString() });
const pgUser = new pg.Client({ connectionString: DB_URL });

beforeAll(async () => {
  await su.connect();
  await pgUser.connect();
});
afterAll(async () => {
  await su.end();
  await pgUser.end();
});
beforeEach(() => su.query("begin; delete from private.dev_clock"));
afterEach(() => su.query("rollback"));

const allow = (on: boolean) =>
  su.query(
    on
      ? "alter database postgres set varroavarsel.dev_clock_allowed = 'on'"
      : "alter database postgres reset varroavarsel.dev_clock_allowed",
  );
const today = async () => (await su.query("select private.today() as d")).rows[0].d as string;
const osloToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" });

async function expectFail(sql: string, pattern: RegExp) {
  await su.query("savepoint f");
  try {
    await expect(su.query(sql)).rejects.toThrow(pattern);
  } finally {
    await su.query("rollback to savepoint f");
  }
}

describe("development clock guard", () => {
  it("works when the database-wide setting exists", async () => {
    await allow(true);
    await su.query("insert into private.dev_clock (today) values ('2026-09-25')");
    expect(await today()).toBe("2026-09-25");
  });

  it("cannot be written without the setting (as in production)", async () => {
    await allow(false);
    await expectFail("insert into private.dev_clock (today) values ('2026-09-25')", /only available on a local development/);
  });

  it("is ignored without the setting, even if the table has a row", async () => {
    await allow(true);
    await su.query("insert into private.dev_clock (today) values ('2026-09-25')");
    await allow(false);
    expect(await today()).toBe(osloToday());
    const { rows } = await su.query("select count(*)::int as n from public.public_cell_status(28) where updated_at > current_date");
    expect(rows[0].n).toBe(0);
  });

  it("is not enabled by a session-level setting", async () => {
    await allow(false);
    await su.query("set local varroavarsel.dev_clock_allowed = 'on'");
    expect((await su.query("select private.dev_clock_allowed() as a")).rows[0].a).toBe(false);
  });

  it("cannot be enabled by the postgres role", async () => {
    await expect(pgUser.query("alter database postgres set varroavarsel.dev_clock_allowed = 'on'")).rejects.toThrow(
      /permission denied/,
    );
    await expect(pgUser.query("alter role postgres set varroavarsel.dev_clock_allowed = 'on'")).rejects.toThrow(
      /permission denied/,
    );
  });

  it("is not reachable for API roles", async () => {
    await su.query("set local role authenticated");
    await expectFail("select * from private.dev_clock", /permission denied/);
  });
});
