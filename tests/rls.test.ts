// Mandatory RLS tests (CLAUDE.md):
//  - with the anon key, select on every table gives 0 rows or an error
//  - user A cannot see user B's apiaries
//  - insert with someone else's apiary_id is rejected
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latLngToCell } from "h3-js";
import { admin, anon, createUser, dbToday, deleteUser, insertApiary, insertLossDirect, type TestUser } from "./helpers";
import { openPeriod } from "../src/lib/seasons";

// The database's date (may be the local demo clock from scripts/seed-local-demo.mjs).
const open = openPeriod(await dbToday());
import { API_URL, ANON_KEY } from "./env";

const LAT = 59.91;
const LNG = 10.75;
const CELL = latLngToCell(LAT, LNG, 6);

let a: TestUser;
let b: TestUser;
let apiaryA: string;
let apiaryB: string;

beforeAll(async () => {
  a = await createUser();
  b = await createUser();
  apiaryA = await insertApiary(a.id, CELL, LAT, LNG);
  apiaryB = await insertApiary(b.id, CELL, LAT, LNG);
  // Make sure every table has data, so "0 rows" really means "blocked".
  for (const id of [apiaryA, apiaryB]) {
    const r1 = await admin.from("mite_counts").insert({ apiary_id: id, counted_on: "2026-08-10", method: "natural_drop", value: 3 });
    const r2 = await admin.from("treatments").insert({ apiary_id: id, method: "formic", started_on: "2026-08-01" });
    for (const r of [r1, r2]) if (r.error) throw r.error;
    await insertLossDirect(id, "2025/2026", "winter", 5);
  }
  for (const u of [a, b]) {
    const { error } = await admin.from("consents").insert({ user_id: u.id, policy_version: "test" });
    if (error) throw error;
  }
});

afterAll(async () => {
  await deleteUser(a);
  await deleteUser(b);
});

describe("anonymous visitor", () => {
  const tables = ["apiaries", "treatments", "mite_counts", "colony_losses", "consents", "reminder_settings", "reminder_log", "service_checks"];

  for (const table of tables) {
    it(`cannot read ${table}`, async () => {
      const { data, error } = await anon().from(table).select("*");
      expect(error !== null || (data ?? []).length === 0).toBe(true);
    });
  }

  it("cannot insert apiaries", async () => {
    const { error } = await anon().from("apiaries").insert({ owner_id: a.id, lat: 1, lng: 1, h3_cell: CELL });
    expect(error).not.toBeNull();
  });

  it("cannot insert mite counts", async () => {
    const { error } = await anon().from("mite_counts").insert({ apiary_id: apiaryA, counted_on: "2026-08-10", method: "natural_drop", value: 1 });
    expect(error).not.toBeNull();
  });

  it("can read thresholds but not change them", async () => {
    const { data, error } = await anon().from("thresholds").select("*");
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThan(0);
    const upd = await anon().from("thresholds").update({ red_above: 999 }).eq("method", "natural_drop").select();
    expect(upd.error !== null || (upd.data ?? []).length === 0).toBe(true);
  });

  it("can call public_cell_status, which exposes no private columns", async () => {
    const { data, error } = await anon().rpc("public_cell_status", { window_days: 28 });
    expect(error).toBeNull();
    for (const row of data ?? []) {
      expect(Object.keys(row).sort()).toEqual(["h3_cell", "reinvasion_flag", "reporters", "status", "updated_at"]);
    }
  });

  it("cannot call delete_my_account", async () => {
    const { error } = await anon().rpc("delete_my_account");
    expect(error).not.toBeNull();
  });

  it("cannot reach the private schema", async () => {
    const { error } = await anon().schema("private").rpc("cell_status", { window_days: 28, as_of: "2026-08-20" });
    expect(error).not.toBeNull();
  });
});

describe("signed-in user", () => {
  it("sees only own apiaries", async () => {
    const { data, error } = await a.client.from("apiaries").select("id, lat, lng");
    expect(error).toBeNull();
    expect(data!.map((r) => r.id)).toEqual([apiaryA]);
  });

  it("cannot read another user's apiary by id", async () => {
    const { data } = await a.client.from("apiaries").select("*").eq("id", apiaryB);
    expect(data).toEqual([]);
  });

  it("sees only own mite counts, treatments, losses and consents", async () => {
    for (const table of ["mite_counts", "treatments", "colony_losses"]) {
      const { data, error } = await a.client.from(table).select("apiary_id");
      expect(error).toBeNull();
      expect(data!.every((r) => r.apiary_id === apiaryA)).toBe(true);
      expect(data!.length).toBeGreaterThan(0);
    }
    const { data } = await a.client.from("consents").select("user_id");
    expect(data!.map((r) => r.user_id)).toEqual([a.id]);
  });

  it("cannot insert a mite count with someone else's apiary_id", async () => {
    const { error } = await a.client.from("mite_counts").insert({ apiary_id: apiaryB, counted_on: "2026-08-11", method: "natural_drop", value: 1 });
    expect(error).not.toBeNull();
  });

  it("cannot insert a treatment or loss with someone else's apiary_id", async () => {
    const t = await a.client.from("treatments").insert({ apiary_id: apiaryB, method: "thymol", started_on: "2026-08-01" });
    expect(t.error).not.toBeNull();
    const l = await a.client.from("colony_losses").insert({ apiary_id: apiaryB, season: "2026/2027", period: "autumn", colonies_start: 2 });
    expect(l.error).not.toBeNull();
  });

  it("cannot report losses for a closed period", async () => {
    const { error } = await a.client
      .from("colony_losses")
      .insert({ apiary_id: apiaryA, season: "2020/2021", period: "autumn", colonies_start: 4 });
    expect(error?.hint).toBe("loss_period_closed");
  });

  it.skipIf(!open)("can report and correct own losses in the open period", async () => {
    const row = { apiary_id: apiaryA, season: open!.season, period: open!.period, colonies_start: 6, lost_dead_or_empty: 1 };
    const ins = await a.client.from("colony_losses").upsert(row, { onConflict: "apiary_id,season,period" });
    expect(ins.error).toBeNull();
    const upd = await a.client
      .from("colony_losses")
      .upsert({ ...row, lost_dead_or_empty: 2 }, { onConflict: "apiary_id,season,period" })
      .select("lost_dead_or_empty")
      .single();
    expect(upd.data?.lost_dead_or_empty).toBe(2);
  });

  it("cannot move own mite count to someone else's apiary", async () => {
    const { data: own } = await a.client.from("mite_counts").select("id").limit(1).single();
    const { error } = await a.client.from("mite_counts").update({ apiary_id: apiaryB }).eq("id", own!.id);
    expect(error).not.toBeNull();
  });

  it("cannot update or delete another user's rows", async () => {
    const upd = await a.client.from("apiaries").update({ name: "hacked" }).eq("id", apiaryB).select();
    expect(upd.data ?? []).toEqual([]);
    const del = await a.client.from("mite_counts").delete().eq("apiary_id", apiaryB).select();
    expect(del.data ?? []).toEqual([]);
    const { count } = await admin.from("mite_counts").select("*", { count: "exact", head: true }).eq("apiary_id", apiaryB);
    expect(count).toBe(1);
  });

  it("cannot insert apiaries directly or forge owner_id (must use save-apiary)", async () => {
    const own = await a.client.from("apiaries").insert({ owner_id: a.id, lat: LAT, lng: LNG, h3_cell: "bogus" });
    expect(own.error).not.toBeNull();
    const forged = await a.client.from("apiaries").insert({ owner_id: b.id, lat: LAT, lng: LNG, h3_cell: CELL });
    expect(forged.error).not.toBeNull();
  });

  it("cannot change the country of own apiary directly", async () => {
    const { error } = await a.client.from("apiaries").update({ country: "DK" }).eq("id", apiaryA);
    expect(error).not.toBeNull();
  });

  it("can rename own apiary but not change its position or cell directly", async () => {
    const ok = await a.client.from("apiaries").update({ name: "Heimen", colony_count: 4 }).eq("id", apiaryA);
    expect(ok.error).toBeNull();
    const pos = await a.client.from("apiaries").update({ lat: 0 }).eq("id", apiaryA);
    expect(pos.error).not.toBeNull();
    const cell = await a.client.from("apiaries").update({ h3_cell: "bogus" }).eq("id", apiaryA);
    expect(cell.error).not.toBeNull();
  });
});

describe("Edge Function save-apiary", () => {
  const url = `${API_URL}/functions/v1/save-apiary`;
  const call = (token: string | null, body: unknown) =>
    fetch(url, {
      method: "POST",
      headers: {
        apikey: ANON_KEY,
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  const token = async (u: TestUser) => (await u.client.auth.getSession()).data.session!.access_token;

  it("rejects anonymous callers", async () => {
    const res = await call(null, { lat: LAT, lng: LNG, h3_cell: CELL });
    expect(res.status).toBe(401);
  });

  it("rejects an h3_cell that does not match the position", async () => {
    const res = await call(await token(a), { lat: LAT, lng: LNG, h3_cell: latLngToCell(63.4, 10.4, 6) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("h3_cell_mismatch");
  });

  it("creates an apiary owned by the caller, in Norway", async () => {
    const res = await call(await token(a), { name: "Ny", lat: LAT, lng: LNG, h3_cell: CELL, colony_count: 3 });
    expect(res.status).toBe(201);
    const row = await res.json();
    const { data } = await admin.from("apiaries").select("owner_id, h3_cell, country").eq("id", row.id).single();
    expect(data).toEqual({ owner_id: a.id, h3_cell: CELL, country: "NO" });
  });

  it("derives country DK from a Danish position, ignoring a client-supplied country", async () => {
    const [lat, lng] = [55.68, 12.57]; // Copenhagen
    const res = await call(await token(a), { lat, lng, h3_cell: latLngToCell(lat, lng, 6), country: "NO" });
    expect(res.status).toBe(201);
    expect((await res.json()).country).toBe("DK");
  });

  it("updates the country when an apiary is moved", async () => {
    const created = await (await call(await token(a), { lat: LAT, lng: LNG, h3_cell: CELL })).json();
    const [lat, lng] = [56.16, 10.2]; // Aarhus
    const res = await call(await token(a), { id: created.id, lat, lng, h3_cell: latLngToCell(lat, lng, 6) });
    expect(res.status).toBe(200);
    expect((await res.json()).country).toBe("DK");
  });

  it("rejects positions outside Norway and Denmark", async () => {
    const [lat, lng] = [59.33, 18.07]; // Stockholm
    const res = await call(await token(a), { lat, lng, h3_cell: latLngToCell(lat, lng, 6) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("outside_supported_countries");
  });

  it("stores the management, keeps it when an update leaves it out, and rejects unknown values", async () => {
    const created = await (await call(await token(a), { lat: LAT, lng: LNG, h3_cell: CELL, management: "treatment_free" })).json();
    expect(created.management).toBe("treatment_free");
    const updated = await (await call(await token(a), { id: created.id, name: "Ny", lat: LAT, lng: LNG, h3_cell: CELL })).json();
    expect(updated.management).toBe("treatment_free");
    const back = await (await call(await token(a), { id: created.id, lat: LAT, lng: LNG, h3_cell: CELL, management: "treated" })).json();
    expect(back.management).toBe("treated");
    const def = await (await call(await token(a), { lat: LAT, lng: LNG, h3_cell: CELL })).json();
    expect(def.management).toBe("treated");
    const bad = await call(await token(a), { lat: LAT, lng: LNG, h3_cell: CELL, management: "organic" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("invalid_management");
  });

  it("cannot move another user's apiary", async () => {
    const res = await call(await token(a), { id: apiaryB, lat: 63.4, lng: 10.4, h3_cell: latLngToCell(63.4, 10.4, 6) });
    expect(res.status).toBe(404);
    const { data } = await admin.from("apiaries").select("lat").eq("id", apiaryB).single();
    expect(data!.lat).toBe(LAT);
  });
});

describe("account deletion", () => {
  it("deletes the user and cascades to all their data", async () => {
    const c = await createUser();
    const id = await insertApiary(c.id, CELL);
    await admin.from("mite_counts").insert({ apiary_id: id, counted_on: "2026-08-10", method: "natural_drop", value: 1 });
    const { error } = await c.client.rpc("delete_my_account");
    expect(error).toBeNull();
    const { count: apiaries } = await admin.from("apiaries").select("*", { count: "exact", head: true }).eq("owner_id", c.id);
    const { count: counts } = await admin.from("mite_counts").select("*", { count: "exact", head: true }).eq("apiary_id", id);
    expect(apiaries).toBe(0);
    expect(counts).toBe(0);
    const { data } = await admin.auth.admin.getUserById(c.id);
    expect(data.user).toBeNull();
  });
});
