// Production check: the development clock must be empty and disabled in the cloud project.
// Read-only queries through the Supabase CLI (linked project). Not part of the normal test run:
//
//   npm run test:prod                         against the linked cloud project (read-only)
//   PROD_CHECK_TARGET=local npm run test:prod self-test against the local stack (fails while demo data is installed)
//
// Run it after every `supabase db push`.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const remote = process.env.PROD_CHECK_TARGET !== "local";

function query<T>(sql: string): T[] {
  const args = ["db", "query", "--read-only", "-o", "json", ...(remote ? ["--remote"] : []), sql];
  const out = execFileSync("supabase", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const start = out.indexOf("{");
  // The CLI may print more after the JSON document; parse only the first one.
  let depth = 0;
  let end = start;
  for (let i = start; i < out.length; i++) {
    if (out[i] === "{") depth++;
    else if (out[i] === "}" && --depth === 0) {
      end = i + 1;
      break;
    }
  }
  return JSON.parse(out.slice(start, end)).rows as T[];
}

describe(`development clock on ${remote ? "the cloud project" : "the LOCAL stack"}`, () => {
  it("has no database or role setting that enables it", () => {
    const rows = query<{ n: number }>(
      `select count(*)::int as n from pg_catalog.pg_db_role_setting
       where exists (select 1 from unnest(setconfig) c where c like 'varroavarsel.dev_clock_allowed=%')`,
    );
    expect(rows[0].n).toBe(0);
  });

  it("has an empty private.dev_clock (or none at all)", () => {
    const [{ exists }] = query<{ exists: boolean }>("select to_regclass('private.dev_clock') is not null as exists");
    if (!exists) return; // migration not applied yet: nothing can be set
    const rows = query<{ n: number }>("select count(*)::int as n from private.dev_clock");
    expect(rows[0].n).toBe(0);
  });

  // The read-only role may not execute private.today() (no API role may), so check the deployed definition.
  it("only reads the clock behind the guard in private.today()", () => {
    const [{ exists }] = query<{ exists: boolean }>("select to_regprocedure('private.today()') is not null as exists");
    if (!exists) return;
    const [{ src }] = query<{ src: string }>("select prosrc as src from pg_catalog.pg_proc where oid = 'private.today()'::regprocedure");
    expect(src).toMatch(/if private\.dev_clock_allowed\(\) then\s+select c\.today into fixed from private\.dev_clock c;/);
    expect(src).toContain("(now() at time zone 'Europe/Oslo')::date");
  });
});
