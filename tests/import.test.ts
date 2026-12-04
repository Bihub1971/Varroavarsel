// public.import_counts: CSV import saved in one transaction under the caller's RLS.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, anon, createUser, deleteUser, insertApiary, type TestUser } from "./helpers";

let a: TestUser;
let b: TestUser;
let apiaryA: string;
let apiaryB: string;

beforeAll(async () => {
  a = await createUser();
  b = await createUser();
  apiaryA = await insertApiary(a.id, "86099e837ffffff");
  apiaryB = await insertApiary(b.id, "86099e837ffffff");
});
afterAll(async () => {
  await deleteUser(a);
  await deleteUser(b);
});

const count = (apiary_id: string, counted_on: string, method = "alcohol_wash", value = 1.5, colonies_counted = 2) => ({
  apiary_id, counted_on, method, value, colonies_counted,
});
const treatment = (apiary_id: string, started_on: string, product: string | null = "MAQS", ended_on: string | null = null) => ({
  apiary_id, method: "formic", product, started_on, ended_on,
});

describe("import_counts", () => {
  it("saves counts and treatments for the user's own apiary", async () => {
    const { data, error } = await a.client.rpc("import_counts", {
      payload: { counts: [count(apiaryA, "2026-08-15"), count(apiaryA, "2026-08-15", "natural_drop", 2)], treatments: [treatment(apiaryA, "2026-08-01", "MAQS", "2026-08-08")] },
    });
    expect(error).toBeNull();
    expect(data).toEqual({ inserted_counts: 2, skipped_counts: [], inserted_treatments: 1, skipped_treatments: [] });
    const { data: rows } = await a.client
      .from("mite_counts").select("counted_on, method, value, colonies_counted").eq("apiary_id", apiaryA).order("method");
    expect(rows).toEqual([
      { counted_on: "2026-08-15", method: "alcohol_wash", value: 1.5, colonies_counted: 2 },
      { counted_on: "2026-08-15", method: "natural_drop", value: 2, colonies_counted: 2 },
    ]);
    const { data: tr } = await a.client.from("treatments").select("method, product, started_on, ended_on").eq("apiary_id", apiaryA);
    expect(tr).toEqual([{ method: "formic", product: "MAQS", started_on: "2026-08-01", ended_on: "2026-08-08" }]);
  });

  it("skips duplicates (existing and within the same import) and reports them", async () => {
    const { data, error } = await a.client.rpc("import_counts", {
      payload: {
        counts: [count(apiaryA, "2026-08-15"), count(apiaryA, "2026-08-20"), count(apiaryA, "2026-08-20")],
        treatments: [treatment(apiaryA, "2026-08-01", "Annet produkt")],
      },
    });
    expect(error).toBeNull();
    expect(data).toEqual({
      inserted_counts: 1,
      skipped_counts: [
        { apiary_id: apiaryA, counted_on: "2026-08-15", method: "alcohol_wash" },
        { apiary_id: apiaryA, counted_on: "2026-08-20", method: "alcohol_wash" },
      ],
      inserted_treatments: 0,
      skipped_treatments: [{ apiary_id: apiaryA, method: "formic", started_on: "2026-08-01" }],
    });
    const { count: n } = await a.client.from("mite_counts").select("*", { count: "exact", head: true }).eq("apiary_id", apiaryA);
    expect(n).toBe(3);
  });

  it("rejects another user's apiary and rolls back the whole import", async () => {
    // B already has a count on this date: A must get an error, not a 'duplicate' that would reveal it.
    await admin.from("mite_counts").insert(count(apiaryB, "2026-09-01"));
    const { data, error } = await a.client.rpc("import_counts", {
      payload: { counts: [count(apiaryA, "2026-09-02"), count(apiaryB, "2026-09-01"), count(apiaryB, "2026-09-03")], treatments: [] },
    });
    expect(data).toBeNull();
    expect(error?.message).toMatch(/row-level security/);
    const { data: own } = await a.client.from("mite_counts").select("id").eq("counted_on", "2026-09-02");
    expect(own).toEqual([]);
    const { data: theirs } = await admin.from("mite_counts").select("counted_on").eq("apiary_id", apiaryB);
    expect(theirs).toEqual([{ counted_on: "2026-09-01" }]);
  });

  it("rolls back when a value breaks a constraint", async () => {
    const { error } = await a.client.rpc("import_counts", {
      payload: { counts: [count(apiaryA, "2026-09-10")], treatments: [treatment(apiaryA, "2026-09-01", "x".repeat(101))] },
    });
    expect(error?.message).toMatch(/check constraint/);
    const { data } = await a.client.from("mite_counts").select("id").eq("counted_on", "2026-09-10");
    expect(data).toEqual([]);
  });

  it("validates the payload shape and size", async () => {
    const r1 = await a.client.rpc("import_counts", { payload: { counts: [] } });
    expect(r1.error?.message).toMatch(/arrays counts and treatments/);
    const many = Array.from({ length: 10001 }, (_, i) => count(apiaryA, "2026-06-01", "alcohol_wash", i));
    const r2 = await a.client.rpc("import_counts", { payload: { counts: many, treatments: [] } });
    expect(r2.error?.message).toMatch(/too many rows/);
  });

  it("is not available to anonymous users", async () => {
    const { error } = await anon().rpc("import_counts", { payload: { counts: [], treatments: [] } });
    expect(error?.message).toMatch(/permission denied/);
  });

  it("keeps the product owner-only", async () => {
    const { data } = await b.client.from("treatments").select("product").eq("apiary_id", apiaryA);
    expect(data).toEqual([]);
  });
});
