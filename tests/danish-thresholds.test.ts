// Danish thresholds (varroa.dk, «Varroa – den bæredygtige strategi», 2026), ISO-week thresholds, equal limits
// without a moderate band, and CO2 counts doubled before colouring. Norwegian thresholds unchanged.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { cellToLatLng, latLngToCell } from "h3-js";
import { DB_URL } from "./env";
import { CO2_FACTOR, colourValue } from "../src/lib/methods";

/** Monday of ISO week `week` in `year`, plus `day` days (0 = Monday). */
function isoWeekDate(year: number, week: number, day = 2) {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 864e5 + (week - 1) * 7 * 864e5);
  return new Date(monday.getTime() + day * 864e5).toISOString().slice(0, 10);
}

// Separate cells far from the demo data, one per case.
let next = 0;
const dkCell = () => latLngToCell(55.2 + 0.1 * (next++ % 20), 9.2 + 0.15 * Math.floor(next / 20), 6);
const noCell = () => latLngToCell(60.2 + 0.1 * (next++ % 20), 11.2, 6);

describe("Danish thresholds and CO2", () => {
  const db = new pg.Client({ connectionString: DB_URL });
  beforeAll(() => db.connect());
  afterAll(() => db.end());
  beforeEach(() => db.query("begin"));
  afterEach(() => db.query("rollback"));

  /** 3 reporters in one cell, each with one count of the given method and value on the given day. */
  async function cellWith(country: "NO" | "DK", method: string, value: number, day: string) {
    const cell = country === "DK" ? dkCell() : noCell();
    const [lat, lng] = cellToLatLng(cell);
    for (let i = 0; i < 3; i++) {
      const owner = randomUUID();
      await db.query("insert into auth.users (id, email) values ($1, $2)", [owner, `${owner}@example.test`]);
      const { rows } = await db.query(
        "insert into public.apiaries (owner_id, lat, lng, h3_cell, country) values ($1, $2, $3, $4, $5) returning id",
        [owner, lat, lng, cell, country],
      );
      await db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, $2, $3, $4)", [
        rows[0].id, day, method, value,
      ]);
    }
    return cell;
  }
  async function statusOf(cell: string, asOf: string) {
    const { rows } = await db.query("select status from private.cell_status(28, $1) where h3_cell = $2", [asOf, cell]);
    return (rows[0]?.status as string | undefined) ?? "none";
  }
  const plusDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

  it("DK natural drop in week 25: 1 / 2.5 / 8 / 9 mites per day give low / moderate / moderate / high", async () => {
    const day = isoWeekDate(2031, 25);
    const cells = [];
    for (const v of [1, 2.5, 8, 9]) cells.push(await cellWith("DK", "natural_drop", v, day));
    const got = [];
    for (const c of cells) got.push(await statusOf(c, plusDays(day, 3)));
    expect(got).toEqual(["green", "orange", "orange", "red"]);
  });

  it("DK natural drop outside weeks 24-26 (week 23, week 30) gives no colour", async () => {
    for (const week of [23, 30]) {
      const day = isoWeekDate(2031, week);
      const cell = await cellWith("DK", "natural_drop", 9, day);
      expect(await statusOf(cell, plusDays(day, 3)), `week ${week}`).toBe("none");
    }
  });

  it("week 26 reaching into July still has the Danish threshold", async () => {
    // ISO week 26 of 2027 is 28 June - 4 July.
    expect(isoWeekDate(2027, 26, 4)).toBe("2027-07-02");
    const cell = await cellWith("DK", "natural_drop", 9, "2027-07-02");
    expect(await statusOf(cell, "2027-07-05")).toBe("red");
    const after = await cellWith("DK", "natural_drop", 9, "2027-07-06"); // week 27
    expect(await statusOf(after, "2027-07-08")).toBe("none");
  });

  it("DK sugar roll: 2.9 % low, 3.0 % and 5 % high", async () => {
    const day = "2031-08-12";
    const got = [];
    for (const v of [2.9, 3.0, 5]) got.push(await statusOf(await cellWith("DK", "sugar_roll", v, day), "2031-08-14"));
    expect(got).toEqual(["green", "red", "red"]);
  });

  it("no Danish percentage count is ever moderate", async () => {
    const { rows } = await db.query(
      `select distinct private.severity(private.colour_value(t.method, v), t.green_below, t.red_above) as s
       from public.thresholds t, generate_series(0, 200) g, lateral (select g / 10.0 as v) x
       where t.country = 'DK' and t.method in ('alcohol_wash', 'sugar_roll', 'co2')`,
    );
    expect(rows.map((r) => r.s).sort()).toEqual([1, 3]);
  });

  it("Norwegian thresholds are unchanged, and 3.0 % is still moderate in Norway", async () => {
    const { rows } = await db.query(
      `select method, month, green_below::float as g, red_above::float as r, week_from
       from public.thresholds where country = 'NO' and method <> 'co2' order by method, month`,
    );
    const expected = [
      ...[5, 6, 7, 8, 9, 10].map((m) => ({ method: "alcohol_wash", month: m, g: 1, r: 3, week_from: null })),
      ...[6, 7].map((m) => ({ method: "natural_drop", month: m, g: 2, r: 5, week_from: null })),
      ...[8, 9, 10].map((m) => ({ method: "natural_drop", month: m, g: 1, r: 2, week_from: null })),
      ...[5, 6, 7, 8, 9, 10].map((m) => ({ method: "sugar_roll", month: m, g: 1, r: 3, week_from: null })),
    ];
    expect(rows).toEqual(expected);
    expect(await statusOf(await cellWith("NO", "alcohol_wash", 3.0, "2031-08-12"), "2031-08-14")).toBe("orange");
    expect(await statusOf(await cellWith("NO", "natural_drop", 5, "2031-06-12"), "2031-06-14")).toBe("orange");
  });

  it("equal limits have no moderate band; unequal limits as before", async () => {
    const sev = async (v: number, g: number, r: number) =>
      (await db.query("select private.severity($1, $2, $3) as s", [v, g, r])).rows[0].s;
    expect([await sev(2.99, 3, 3), await sev(3, 3, 3), await sev(50, 3, 3)]).toEqual([1, 3, 3]);
    expect([await sev(0.9, 1, 3), await sev(1, 1, 3), await sev(3, 1, 3), await sev(3.01, 1, 3)]).toEqual([1, 2, 2, 3]);
  });

  it("the database refuses a green limit above the red limit and odd week ranges", async () => {
    for (const sql of [
      "insert into public.thresholds (country, method, month, green_below, red_above) values ('DK', 'natural_drop', 1, 5, 4)",
      "insert into public.thresholds (country, method, month, green_below, red_above, week_from, week_to) values ('DK', 'natural_drop', 1, 1, 2, 5, 3)",
      "insert into public.thresholds (country, method, month, green_below, red_above, week_from) values ('DK', 'natural_drop', 1, 1, 2, 5)",
    ]) {
      await db.query("savepoint s");
      await expect(db.query(sql)).rejects.toThrow(/check constraint/);
      await db.query("rollback to savepoint s");
    }
  });

  describe("CO2", () => {
    it("CO2 1.4 % is low in Denmark (2.8 %), 1.5 % is high (3.0 %)", async () => {
      const day = "2031-08-12";
      expect(await statusOf(await cellWith("DK", "co2", 1.4, day), "2031-08-14")).toBe("green");
      expect(await statusOf(await cellWith("DK", "co2", 1.5, day), "2031-08-14")).toBe("red");
    });

    it("CO2 is doubled in Norway too; sugar roll and alcohol wash are not adjusted", async () => {
      const day = "2031-08-12";
      expect(await statusOf(await cellWith("NO", "co2", 1.4, day), "2031-08-14")).toBe("orange"); // 2.8 %
      expect(await statusOf(await cellWith("NO", "co2", 1.6, day), "2031-08-14")).toBe("red"); // 3.2 %
      expect(await statusOf(await cellWith("DK", "sugar_roll", 1.5, day), "2031-08-14")).toBe("green");
      expect(await statusOf(await cellWith("NO", "alcohol_wash", 1.6, day), "2031-08-14")).toBe("orange");
    });

    it("the raw value is stored unchanged", async () => {
      const cell = await cellWith("DK", "co2", 1.4, "2031-08-12");
      const { rows } = await db.query(
        "select distinct m.value::float as v from public.mite_counts m join public.apiaries a on a.id = m.apiary_id where a.h3_cell = $1",
        [cell],
      );
      expect(rows).toEqual([{ v: 1.4 }]);
    });

    it("CO2 has the same limits as alcohol wash in each country", async () => {
      const { rows } = await db.query(
        `select count(*)::int as n from public.thresholds c
         full join (select * from public.thresholds where method = 'alcohol_wash') w
           on w.country = c.country and w.month = c.month
          and w.green_below = c.green_below and w.red_above = c.red_above
          and w.week_from is not distinct from c.week_from and w.week_to is not distinct from c.week_to
         where (c.method = 'co2' or c.method is null) and (c.method is null or w.method is null)`,
      );
      expect(rows[0].n).toBe(0);
    });

    it("the CO2 factor in the app equals the database", async () => {
      const { rows } = await db.query("select private.colour_value('co2', 1.25)::float as v, private.colour_value('sugar_roll', 1.25)::float as s");
      expect(rows[0]).toEqual({ v: colourValue("co2", 1.25), s: 1.25 });
      expect(CO2_FACTOR).toBe(2);
    });

    it("CO2 above 100 % is refused, like the other percentage methods", async () => {
      const cell = dkCell();
      const owner = randomUUID();
      await db.query("insert into auth.users (id, email) values ($1, $2)", [owner, `${owner}@example.test`]);
      const [lat, lng] = cellToLatLng(cell);
      const { rows } = await db.query(
        "insert into public.apiaries (owner_id, lat, lng, h3_cell, country) values ($1, $2, $3, $4, 'DK') returning id",
        [owner, lat, lng, cell],
      );
      await expect(
        db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, '2031-08-12', 'co2', 101)", [rows[0].id]),
      ).rejects.toThrow(/check constraint/);
    });
  });
});
