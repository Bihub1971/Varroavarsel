// Adaptive cell sizes and voluntary visibility (privacy rule 3 in CLAUDE.md):
// - a shown cell has at least 3 distinct reporters; sparse cells are pooled at resolution 5, then 4;
// - every apiary (and so every count) is used in at most one shown cell;
// - exception for mite pressure only: a resolution 4 cell with fewer than 3 reporters is shown if ALL its
//   apiaries opted in; consent never shows a cell at resolution 5 or 6, and never on the loss map.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { cellToChildren, cellToParent, getResolution, latLngToCell, cellToLatLng } from "h3-js";
import { DB_URL } from "./env";

// A year far from the demo data, so only the rows of each test are in the window.
const AS_OF = "2031-06-30";
const COUNTED = "2031-06-20";

// Sparse area in Finnmark: one resolution 4 cell and some of its descendants.
const R4 = latLngToCell(69.9, 25.0, 4);
const R5 = cellToChildren(R4, 5);
const c6 = (r5: string, i: number) => cellToChildren(r5, 6)[i];

describe("adaptive cells", () => {
  const db = new pg.Client({ connectionString: DB_URL });
  beforeAll(() => db.connect());
  afterAll(() => db.end());
  beforeEach(() => db.query("begin"));
  afterEach(() => db.query("rollback"));

  async function owner() {
    const id = randomUUID();
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
    return id;
  }
  /** An apiary in the given resolution 6 cell, with one natural drop count (mites/day). */
  async function report(ownerId: string, cell6: string, value = 0.5, showSparse = false) {
    const [lat, lng] = cellToLatLng(cell6);
    const { rows } = await db.query(
      `insert into public.apiaries (owner_id, lat, lng, h3_cell, country, show_sparse)
       values ($1, $2, $3, $4, 'NO', $5) returning id`,
      [ownerId, lat, lng, cell6, showSparse],
    );
    await db.query(
      "insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, $2, 'natural_drop', $3)",
      [rows[0].id, COUNTED, value],
    );
    return rows[0].id as string;
  }
  async function reportLoss(ownerId: string, cell6: string, start = 10, lost = 1) {
    const [lat, lng] = cellToLatLng(cell6);
    const { rows } = await db.query(
      "insert into public.apiaries (owner_id, lat, lng, h3_cell, country, show_sparse) values ($1, $2, $3, $4, 'NO', true) returning id",
      [ownerId, lat, lng, cell6],
    );
    // Insert as postgres with the window guard bypassed for this transaction.
    await db.query("alter table public.colony_losses disable trigger user");
    await db.query(
      `insert into public.colony_losses (apiary_id, season, period, colonies_start, lost_dead_or_empty)
       values ($1, '2030/2031', 'winter', $2, $3)`,
      [rows[0].id, start, lost],
    );
    await db.query("alter table public.colony_losses enable trigger user");
    return rows[0].id as string;
  }
  const status = async () =>
    (await db.query("select h3_cell, status, reporters from private.cell_status(28, $1) order by h3_cell", [AS_OF])).rows as {
      h3_cell: string;
      status: string;
      reporters: string;
    }[];
  const losses = async () =>
    (await db.query("select h3_cell, reporters from private.cell_losses('2030/2031', 'winter', '2031-07-01')")).rows as {
      h3_cell: string;
      reporters: string;
    }[];

  it("the database computes the same parent cells as h3-js", async () => {
    const cells: string[] = [];
    for (let lat = 57.9; lat < 71.2; lat += 0.37) for (let lng = 4.6; lng < 31; lng += 0.53) cells.push(latLngToCell(lat, lng, 6));
    const { rows } = await db.query(
      "select c, private.h3_parent(c, 5) as p5, private.h3_parent(c, 4) as p4, private.h3_parent(c, 7) as p7 from unnest($1::text[]) c",
      [cells],
    );
    expect(rows.length).toBeGreaterThan(1500);
    for (const r of rows) {
      expect(r.p5).toBe(cellToParent(r.c, 5));
      expect(r.p4).toBe(cellToParent(r.c, 4));
      expect(r.p7).toBeNull(); // never a finer cell
    }
  });

  it("3 reporters in a 6 km cell: shown there", async () => {
    const cell = c6(R5[0], 0);
    for (let i = 0; i < 3; i++) await report(await owner(), cell);
    expect(await status()).toEqual([{ h3_cell: cell, status: "green", reporters: "3+" }]);
  });

  it("2 + 1 reporters in two 6 km cells of the same parent: shown at resolution 5 only", async () => {
    await report(await owner(), c6(R5[0], 0));
    await report(await owner(), c6(R5[0], 0));
    await report(await owner(), c6(R5[0], 1));
    const s = await status();
    expect(s).toEqual([{ h3_cell: R5[0], status: "green", reporters: "3+" }]);
    expect(getResolution(s[0].h3_cell)).toBe(5);
  });

  it("1 reporter in each of three resolution 5 cells: shown at resolution 4", async () => {
    for (let i = 0; i < 3; i++) await report(await owner(), c6(R5[i], 0));
    expect(await status()).toEqual([{ h3_cell: R4, status: "green", reporters: "3+" }]);
  });

  it("counts of a shown 6 km cell are never pooled again in its parent", async () => {
    const shown = c6(R5[0], 0);
    for (let i = 0; i < 3; i++) await report(await owner(), shown, 0.5);
    // Two more nearby: on their own too few at every level.
    await report(await owner(), c6(R5[0], 1), 9);
    await report(await owner(), c6(R5[1], 0), 9);
    expect(await status()).toEqual([{ h3_cell: shown, status: "green", reporters: "3+" }]);
  });

  it("consent: a resolution 4 cell with fewer than 3 reporters is shown only if all opted in", async () => {
    const a = await owner();
    const b = await owner();
    await report(a, c6(R5[0], 0), 6, true);
    const bApiary = await report(b, c6(R5[1], 0), 6, true);
    expect(await status()).toEqual([{ h3_cell: R4, status: "red", reporters: "few" }]);

    // One reporter withdraws: hidden at once.
    await db.query("update public.apiaries set show_sparse = false where id = $1", [bApiary]);
    expect(await status()).toEqual([]);
  });

  it("consent never shows a cell at resolution 5 or 6", async () => {
    // Two consenting reporters in the same 6 km cell: shown only as the large cell.
    const cell = c6(R5[0], 0);
    await report(await owner(), cell, 0.5, true);
    await report(await owner(), cell, 0.5, true);
    const s = await status();
    expect(s).toEqual([{ h3_cell: R4, status: "green", reporters: "few" }]);
  });

  it("one apiary without consent hides the whole resolution 4 cell, even for the same owner", async () => {
    const a = await owner();
    await report(a, c6(R5[0], 0), 1, true);
    await report(a, c6(R5[1], 0), 1, false); // same beekeeper, second apiary not opted in
    await report(await owner(), c6(R5[2], 0), 1, true);
    expect(await status()).toEqual([]);
  });

  it("the time of consent is set by the database and cleared on withdrawal", async () => {
    const id = await report(await owner(), c6(R5[0], 0), 1, false);
    const get = async () => (await db.query("select show_sparse_consented_at as t from public.apiaries where id = $1", [id])).rows[0].t;
    expect(await get()).toBeNull();
    await db.query("update public.apiaries set show_sparse = true, show_sparse_consented_at = '2000-01-01' where id = $1", [id]);
    const t = await get();
    expect(t).not.toBeNull();
    expect(new Date(t).getFullYear()).toBeGreaterThan(2000);
    await db.query("update public.apiaries set show_sparse = false where id = $1", [id]);
    expect(await get()).toBeNull();
  });

  it("users can change show_sparse on their own apiaries but never the time of consent", async () => {
    const a = await owner();
    const id = await report(a, c6(R5[0], 0));
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: a, role: "authenticated" })]);
    await db.query("update public.apiaries set show_sparse = true where id = $1", [id]);
    await db.query("savepoint s");
    await expect(db.query("update public.apiaries set show_sparse_consented_at = now() where id = $1", [id])).rejects.toThrow(
      /permission denied/,
    );
    await db.query("rollback to savepoint s");
    await db.query("reset role");
  });

  it("loss map: same pooling, but consent never lowers the limit", async () => {
    await reportLoss(await owner(), c6(R5[0], 0));
    await reportLoss(await owner(), c6(R5[0], 1));
    expect(await losses()).toEqual([]); // 2 reporters, both opted in: still hidden
    await reportLoss(await owner(), c6(R5[3], 0));
    expect(await losses()).toEqual([{ h3_cell: R4, reporters: "3+" }]);
  });

  it("random data: no shown cell ever has fewer than 3 reporters unless all opted in at resolution 4", async () => {
    // Deterministic pseudo-random generator.
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const r4s = [R4, latLngToCell(61.5, 10.5, 4), latLngToCell(65.5, 13.5, 4)];
    const owners = await Promise.all(Array.from({ length: 25 }, () => owner()));
    for (let i = 0; i < 70; i++) {
      const r5 = cellToChildren(r4s[Math.floor(rnd() * r4s.length)], 5);
      const cell = cellToChildren(r5[Math.floor(rnd() * 3)], 6)[Math.floor(rnd() * 3)];
      await report(owners[Math.floor(rnd() * owners.length)], cell, rnd() * 4, rnd() < 0.5);
    }
    const { rows: apiaries } = await db.query(
      `select a.id, a.owner_id, a.h3_cell, a.show_sparse from public.apiaries a
       join public.mite_counts m on m.apiary_id = a.id where m.counted_on = $1`,
      [COUNTED],
    );
    const { rows: assigned } = await db.query("select * from private.assign_cells($1::jsonb, true)", [
      JSON.stringify(apiaries.map((a) => ({ apiary_id: a.id, owner_id: a.owner_id, h3_cell: a.h3_cell, show_sparse: a.show_sparse }))),
    ]);
    // Every apiary in at most one shown cell, and that cell contains it.
    expect(new Set(assigned.map((r) => r.apiary_id)).size).toBe(assigned.length);
    const byId = new Map(apiaries.map((a) => [a.id, a]));
    const cells = new Map<string, { owners: Set<string>; consent: boolean; reporters: number; byConsent: boolean }>();
    for (const r of assigned) {
      const a = byId.get(r.apiary_id)!;
      const res = getResolution(r.cell);
      expect([4, 5, 6]).toContain(res);
      expect(res === 6 ? a.h3_cell : cellToParent(a.h3_cell, res)).toBe(r.cell);
      const c = cells.get(r.cell) ?? { owners: new Set(), consent: true, reporters: r.reporters, byConsent: r.by_consent };
      c.owners.add(a.owner_id);
      c.consent &&= a.show_sparse;
      cells.set(r.cell, c);
    }
    let byConsent = 0;
    for (const [cell, c] of cells) {
      expect(c.reporters).toBe(c.owners.size);
      if (c.owners.size < 3) {
        byConsent++;
        expect(getResolution(cell)).toBe(4);
        expect(c.consent).toBe(true);
        expect(c.byConsent).toBe(true);
      }
    }
    // The public result uses exactly these cells, with 'few' only for the consent cells.
    const shown = await status();
    expect(new Set(shown.map((s) => s.h3_cell))).toEqual(new Set(cells.keys()));
    for (const s of shown) expect(s.reporters === "few").toBe(cells.get(s.h3_cell)!.owners.size < 3);
    expect(cells.size).toBeGreaterThan(2);
    expect(byConsent + [...cells.values()].filter((c) => c.owners.size >= 3).length).toBe(cells.size);
  });
});
