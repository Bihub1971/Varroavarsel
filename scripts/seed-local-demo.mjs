#!/usr/bin/env node
// Demo data for the LOCAL Supabase stack only: 5 test beekeepers around Mandal and Kristiansand
// with mite counts in September 2026, and the database clock set to 2026-09-25 so the map shows
// traffic lights and a reinvasion flag. Monthly natural-drop counts June–October in Agder and Vestfold
// feed the timeline and the Utvikling page (only counts up to the demo date are inserted). Sparse areas in
// Finnmark and Innlandet show the adaptive cell sizes (~16 and ~45 km) and the opt-in for sparse areas.
// Odense, Aarhus and Copenhagen show the Danish thresholds, CO2 and the Danish treatment drop interpretation.
//
//   node scripts/seed-local-demo.mjs            seed (replaces earlier demo data)
//   node scripts/seed-local-demo.mjs --date 2026-12-04   whole season complete (timeline May–October)
//   node scripts/seed-local-demo.mjs --remove   remove demo users and reset the clock
//
// Test users log in with magic link in Mailpit (http://127.0.0.1:54324): demo1@example.test … demo5@example.test.
// Refuses to run against anything but localhost.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { cellToChildren, cellToLatLng, cellToParent, getResolution, latLngToCell } from "h3-js";

const dateArg = process.argv.indexOf("--date");
const DEMO_DATE = dateArg > 0 ? process.argv[dateArg + 1] : "2026-09-25";
if (!/^\d{4}-\d{2}-\d{2}$/.test(DEMO_DATE)) throw new Error("--date must be YYYY-MM-DD");
const POLICY_VERSION = "2026-12-03.2"; // one of ACCEPTED_CONSENT_VERSIONS in src/lib/labels.ts (older: shows the update notice)

const env = Object.fromEntries(
  execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    .split("\n")
    .map((l) => l.match(/^([A-Z_0-9]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
for (const key of ["API_URL", "DB_URL"]) {
  const host = new URL(env[key]).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing non-local ${key}: ${host}`);
}

// The demo clock only works when this database-wide setting exists. Only a superuser can set it,
// which is only possible locally (supabase_admin with the local stack's default password).
async function setDevClockAllowed(on) {
  const url = new URL(env.DB_URL);
  url.username = "supabase_admin";
  const su = new pg.Client({ connectionString: url.toString() });
  await su.connect();
  try {
    await su.query(
      on
        ? "alter database postgres set varroavarsel.dev_clock_allowed = 'on'"
        : "alter database postgres reset varroavarsel.dev_clock_allowed",
    );
  } finally {
    await su.end();
  }
}

const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const db = new pg.Client({ connectionString: env.DB_URL });
await db.connect();

// Remove earlier demo users (cascades to apiaries, counts, treatments, losses, consents).
const { rows: old } = await db.query("select id from auth.users where email like 'demo_@example.test'");
for (const { id } of old) await admin.auth.admin.deleteUser(id);
await db.query("delete from private.dev_clock");

if (process.argv.includes("--remove")) {
  await setDevClockAllowed(false);
  console.log(`Removed ${old.length} demo users and reset the clock.`);
  await db.end();
  process.exit(0);
}

const users = [];
for (let i = 1; i <= 5; i++) {
  const { data, error } = await admin.auth.admin.createUser({ email: `demo${i}@example.test`, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  await db.query("insert into public.consents (user_id, policy_version) values ($1, $2)", [data.user.id, POLICY_VERSION]);
}
const U = (n) => users[n - 1];

// Places (one H3 cell each). Values: natural_drop = mites/day; wash/roll = % infestation.
// September thresholds (NO): natural_drop green < 1, red > 2; alcohol_wash/sugar_roll green < 1, red > 3.
const places = {
  kristiansand: [58.147, 7.995], // orange + reinvasion (demo1 and demo2 rising after treatment)
  mandal: [58.029, 7.459], // green
  sogne: [58.094, 7.789], // red
  vennesla: [58.268, 7.969], // only 2 beekeepers: grey on the map
  // Timeline only (monthly counts below): Agder gets 6 coloured cells, Vestfold 2 (too few for its chart).
  lillesand: [58.249, 8.377],
  grimstad: [58.341, 8.593],
  arendal: [58.461, 8.772],
  larvik: [59.053, 10.027],
  sandefjord: [59.131, 10.216],
};

const apiaries = [
  // [owner, place, name, colonies, offset]
  { owner: 1, place: "kristiansand", name: "Lund", colonies: 6, d: [0.004, -0.006],
    treatment: ["formic", "2026-08-01", "2026-08-20"],
    counts: [["2026-08-27", "natural_drop", 0.6], ["2026-09-08", "natural_drop", 1.0], ["2026-09-22", "natural_drop", 1.8]] },
  { owner: 2, place: "kristiansand", name: "Gimle", colonies: 4, d: [-0.006, 0.008],
    treatment: ["oxalic_drip", "2026-08-05", "2026-08-19"],
    counts: [["2026-08-28", "natural_drop", 0.5], ["2026-09-21", "natural_drop", 1.6]] },
  { owner: 3, place: "kristiansand", name: "Hannevika", colonies: 3, d: [0.01, 0.012],
    counts: [["2026-09-15", "natural_drop", 1.2]] },
  { owner: 4, place: "kristiansand", name: "Justvik", colonies: 8, d: [-0.012, -0.01],
    counts: [["2026-09-18", "alcohol_wash", 1.5], ["2026-09-18", "natural_drop", 1.4]] },

  { owner: 3, place: "mandal", name: "Sjøsanden", colonies: 5, d: [0.003, 0.004],
    treatment: ["oxalic_drip", "2026-08-25", "2026-09-05"],
    counts: [["2026-09-10", "treatment_drop", 320], ["2026-09-19", "natural_drop", 0.3]] },
  { owner: 4, place: "mandal", name: "Skjebstad", colonies: 2, d: [-0.008, 0.01],
    counts: [["2026-09-12", "natural_drop", 0.5], ["2026-09-23", "natural_drop", 0.4]] },
  { owner: 5, place: "mandal", name: "Harkmark", colonies: 10, d: [0.01, -0.012],
    counts: [["2026-09-20", "sugar_roll", 0.5], ["2026-09-20", "natural_drop", 0.2]] },

  { owner: 1, place: "sogne", name: "Tangvall", colonies: 3, d: [0.002, 0.003],
    counts: [["2026-09-14", "natural_drop", 3.5]] },
  { owner: 2, place: "sogne", name: "Lohne", colonies: 5, d: [-0.009, 0.006],
    counts: [["2026-09-16", "natural_drop", 2.8]] },
  { owner: 5, place: "sogne", name: "Høllen", colonies: 7, d: [0.008, -0.01],
    counts: [["2026-09-20", "alcohol_wash", 4.2]] },

  { owner: 3, place: "vennesla", name: "Moseidmoen", colonies: 2, d: [0, 0],
    counts: [["2026-09-17", "natural_drop", 0.4]] },
  { owner: 5, place: "vennesla", name: "Hunsfoss", colonies: 4, d: [0.006, -0.008],
    counts: [["2026-09-18", "natural_drop", 0.6]] },
];

// Timeline places: one apiary per owner.
const timelineOwners = { lillesand: [1, 2, 4], grimstad: [2, 3, 5], arendal: [1, 3, 4], larvik: [1, 2, 5], sandefjord: [3, 4, 5] };
const offsets = [[0.004, -0.006], [-0.006, 0.008], [0.009, 0.01]];
for (const [place, owners] of Object.entries(timelineOwners)) {
  owners.forEach((owner, i) => apiaries.push({ owner, place, name: `${place[0].toUpperCase()}${place.slice(1)} ${i + 1}`, colonies: 4, d: offsets[i], counts: [] }));
}

// Monthly natural drop (mites/day) on the 15th, one value per apiary of the place (in list order).
// June–July: green < 2, red > 5; August–October: green < 1, red > 2.
const monthly = {
  kristiansand: { "06": [0.5, 0.8, 0.6, 1.0], "07": [1.5, 1.8, 1.2, 2.5], "08": [null, null, 1.4, 1.2], "10": [2.4, 2.1, 1.5, 2.6] },
  mandal: { "06": [0.3, 0.5, 0.2], "07": [0.8, 1.0, 0.6], "08": [0.4, 0.6, 0.5], "10": [0.5, 0.4, 0.6] },
  sogne: { "06": [1.0, 1.5, 1.2], "07": [3.0, 2.5, 4.0], "08": [2.5, 3.0, 2.2], "10": [1.8, 2.4, 2.6] },
  lillesand: { "06": [0.4, 0.6, 0.5], "07": [1.0, 2.4, 1.5], "08": [0.8, 1.4, 1.2], "09": [0.9, 0.7, 1.1], "10": [0.6, 0.5, 0.4] },
  grimstad: { "06": [0.8, 1.1, 0.9], "07": [2.2, 2.8, 1.9], "08": [1.5, 1.8, 2.6], "09": [2.5, 3.1, 2.2], "10": [1.2, 1.6, 1.4] },
  arendal: { "06": [0.3, 0.4, 0.6], "07": [0.9, 1.2, 0.7], "08": [0.6, 0.5, 0.9], "09": [0.8, 0.6, 0.7], "10": [0.5, 0.3, 0.6] },
  larvik: { "07": [1.2, 0.9, 1.5], "08": [1.2, 1.6, 0.9] },
  sandefjord: { "07": [2.6, 3.1, 2.2], "08": [2.1, 2.5, 1.9] },
};
for (const [place, byMonth] of Object.entries(monthly)) {
  const list = apiaries.filter((a) => a.place === place);
  for (const [mm, values] of Object.entries(byMonth)) {
    const date = `2026-${mm}-15`;
    if (date > DEMO_DATE) continue;
    values.forEach((v, i) => v !== null && list[i].counts.push([date, "natural_drop", v]));
  }
}

const cells = {};
for (const a of apiaries) {
  // Offsets (< 1.5 km) from the centre of the place's cell, so all apiaries stay in that cell.
  const [lat0, lng0] = cellToLatLng(latLngToCell(...places[a.place], 6));
  const lat = lat0 + a.d[0];
  const lng = lng0 + a.d[1];
  const h3 = latLngToCell(lat, lng, 6);
  (cells[a.place] ??= new Set()).add(h3);
  const { rows } = await db.query(
    `insert into public.apiaries (owner_id, name, lat, lng, h3_cell, country, colony_count)
     values ($1, $2, $3, $4, $5, 'NO', $6) returning id`,
    [U(a.owner), a.name, lat, lng, h3, a.colonies],
  );
  const id = rows[0].id;
  if (a.treatment) {
    await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, $2, $3, $4)", [
      id,
      ...a.treatment,
    ]);
  }
  for (const [date, method, value] of a.counts) {
    await db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, $2, $3, $4)", [
      id,
      date,
      method,
      value,
    ]);
  }
}
for (const [place, set] of Object.entries(cells)) {
  if (set.size !== 1) throw new Error(`${place}: apiaries ended up in ${set.size} cells, adjust offsets`);
}

// Sparse areas (adaptive cell sizes): apiaries placed at the centre of chosen 6 km cells, so the pooling is
// exact. Counts on the 15th of August–October and a few days before the demo date ("now").
//   finnmark:   2 beekeepers in one 6 km cell + 1 in a neighbouring cell of the same ~16 km cell -> ~16 km
//   tynset:     1 beekeeper in each of three ~16 km cells of one ~45 km cell                        -> ~45 km
//   karasjok:   2 beekeepers, both opted in to show the area                                         -> ~45 km, "few"
//   varanger:   1 beekeeper, not opted in                                                            -> grey
const sparseNow = new Date(Date.parse(DEMO_DATE) - 3 * 86400000).toISOString().slice(0, 10);
const r4 = (lat, lng) => latLngToCell(lat, lng, 4);
const kids = (cell, res) => cellToChildren(cell, res);
const fin5 = kids(r4(69.95, 23.3), 5)[0];
const tyn5 = kids(r4(62.27, 10.78), 5);
const kar5 = kids(r4(69.47, 25.51), 5);
const sparse = [
  // [area, owner, name, 6 km cell, value (mites/day), opted in]
  ["finnmark", 1, "Alta 1", kids(fin5, 6)[0], 0.4, false],
  ["finnmark", 2, "Alta 2", kids(fin5, 6)[0], 0.6, false],
  ["finnmark", 3, "Alta 3", kids(fin5, 6)[1], 0.5, false],
  ["tynset", 2, "Tynset", kids(tyn5[0], 6)[0], 1.4, false],
  ["tynset", 4, "Tolga", kids(tyn5[1], 6)[0], 1.6, false],
  ["tynset", 5, "Alvdal", kids(tyn5[2], 6)[0], 1.2, false],
  ["karasjok", 1, "Karasjok 1", kids(kar5[0], 6)[0], 2.6, true],
  ["karasjok", 4, "Karasjok 2", kids(kar5[1], 6)[0], 3.1, true],
  ["varanger", 3, "Vadsø", latLngToCell(70.07, 29.75, 6), 0.8, false],
];
const sparseCells = {};
for (const [area, owner, name, cell, value, optedIn] of sparse) {
  const [lat, lng] = cellToLatLng(cell);
  const { rows } = await db.query(
    `insert into public.apiaries (owner_id, name, lat, lng, h3_cell, country, colony_count, show_sparse)
     values ($1, $2, $3, $4, $5, 'NO', 3, $6) returning id`,
    [U(owner), name, lat, lng, cell, optedIn],
  );
  for (const date of ["2026-08-15", "2026-09-15", "2026-10-15", sparseNow]) {
    if (date > DEMO_DATE) continue;
    await db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, $2, 'natural_drop', $3)", [
      rows[0].id,
      date,
      value,
    ]);
  }
  for (const c of [cell, cellToParent(cell, 5), cellToParent(cell, 4)]) sparseCells[c] = area;
}

// Denmark (Danish thresholds, CO2, treatment drop). Three beekeepers per 6 km cell, so the cells show without
// pooling. Expected in the timeline (season 2026):
//   odense:     June (natural drop, week 25, median 2.5) orange; natural drop in week 30 gives no colour;
//               August (sugar roll, median 3.0 %) red; September (CO2 1.3 % -> 2.6 %) green
//   aarhus:     natural drop in August only (no Danish threshold) -> grey
//   kobenhavn:  October (CO2 1.5 % -> 3.0 %) red; demo1's "Valby" also has treatment drop (summer 1200, December 180)
const dkPlaces = { odense: [55.396, 10.388], aarhus: [56.157, 10.211], kobenhavn: [55.665, 12.515] };
const dkApiaries = [
  // [place, owner, name, counts [date, method, value][]]
  ["odense", 1, "Odense 1", [["2026-06-17", "natural_drop", 1.5], ["2026-07-22", "natural_drop", 9], ["2026-08-12", "sugar_roll", 2.0], ["2026-09-10", "co2", 1.2]]],
  ["odense", 2, "Odense 2", [["2026-06-17", "natural_drop", 2.5], ["2026-08-12", "sugar_roll", 3.0], ["2026-09-10", "co2", 1.3]]],
  ["odense", 3, "Odense 3", [["2026-06-18", "natural_drop", 3.0], ["2026-08-13", "sugar_roll", 3.5], ["2026-09-11", "co2", 1.4]]],
  ["aarhus", 2, "Aarhus 1", [["2026-08-20", "natural_drop", 4]]],
  ["aarhus", 4, "Aarhus 2", [["2026-08-20", "natural_drop", 5]]],
  ["aarhus", 5, "Aarhus 3", [["2026-08-21", "natural_drop", 6]]],
  ["kobenhavn", 1, "Valby", [["2026-07-25", "treatment_drop", 1200], ["2026-10-10", "co2", 1.5], ["2026-12-02", "treatment_drop", 180]]],
  ["kobenhavn", 4, "Frederiksberg", [["2026-10-10", "co2", 1.6]]],
  ["kobenhavn", 5, "Vanløse", [["2026-10-11", "co2", 1.5]]],
];
const dkCells = {};
for (const [place, owner, name, counts] of dkApiaries) {
  const cell = latLngToCell(...dkPlaces[place], 6);
  const [lat, lng] = cellToLatLng(cell);
  dkCells[cell] = place;
  const { rows } = await db.query(
    `insert into public.apiaries (owner_id, name, lat, lng, h3_cell, country, colony_count)
     values ($1, $2, $3, $4, $5, 'DK', 4) returning id`,
    [U(owner), name, lat, lng, cell],
  );
  if (name === "Valby") {
    await db.query("insert into public.treatments (apiary_id, method, started_on, ended_on) values ($1, 'formic', '2026-07-10', '2026-07-24')", [rows[0].id]);
  }
  for (const [date, method, value] of counts) {
    if (date > DEMO_DATE) continue;
    await db.query("insert into public.mite_counts (apiary_id, counted_on, method, value) values ($1, $2, $3, $4)", [
      rows[0].id,
      date,
      method,
      value,
    ]);
  }
}

await setDevClockAllowed(true);
await db.query("insert into private.dev_clock (today) values ($1)", [DEMO_DATE]);

// Reminders: demo1 and demo3 opt in (demo2 does not).
await db.query(
  `insert into public.reminder_settings (user_id, enabled) values ($1, true), ($2, true)
   on conflict (user_id) do update set enabled = true`,
  [U(1), U(3)],
);

// Local pg_cron -> send-reminders wiring, from the git-ignored supabase/functions/.env.
const fnEnv = new URL("../supabase/functions/.env", import.meta.url);
if (existsSync(fnEnv)) {
  const secret = readFileSync(fnEnv, "utf8").match(/^REMINDERS_CRON_SECRET=(.+)$/m)?.[1]?.trim();
  if (secret) {
    const secrets = {
      reminders_function_url: "http://supabase_kong_varroavarsel:8000/functions/v1/send-reminders",
      reminders_cron_secret: secret,
    };
    for (const [name, value] of Object.entries(secrets)) {
      const { rows } = await db.query("select id from vault.secrets where name = $1", [name]);
      if (rows.length) await db.query("select vault.update_secret($1, $2)", [rows[0].id, value]);
      else await db.query("select vault.create_secret($1, $2)", [value, name]);
    }
    console.log("Vault secrets for the local reminder job are set.");
  }
}

const { rows: status } = await db.query("select * from public.public_cell_status(28)");
const name = Object.fromEntries(Object.entries(cells).map(([p, s]) => [[...s][0], p]));
console.log(`Seeded 5 demo users, ${apiaries.length} apiaries. Database clock: ${DEMO_DATE}.`);
const { rows: hist } = await db.query(
  "select to_char(month, 'YYYY-MM') as month, count(*)::int as n from public.public_cell_status_history(2026) group by month order by month",
);
console.log(`Timeline: ${hist.map((h) => `${h.month}: ${h.n} cells`).join(", ") || "no completed months yet"}`);
for (const r of status) {
  const where = name[r.h3_cell] ?? sparseCells[r.h3_cell] ?? r.h3_cell;
  const size = { 6: "6 km", 5: "~16 km", 4: "~45 km" }[getResolution(r.h3_cell)];
  console.log(`  ${where} (${size}): ${r.status}, ${r.reporters}${r.reinvasion_flag ? ", reinvasion ⚠" : ""}`);
}
console.log("  not shown (too few, no consent) -> grey, e.g. varanger");
const { rows: dkHist } = await db.query(
  "select to_char(month, 'YYYY-MM') as month, h3_cell, status from public.public_cell_status_history(2026) where h3_cell = any($1) order by 1, 2",
  [Object.keys(dkCells)],
);
console.log(`Denmark (timeline): ${dkHist.map((r) => `${dkCells[r.h3_cell]} ${r.month} ${r.status}`).join(", ") || "none"}`);
await db.end();
