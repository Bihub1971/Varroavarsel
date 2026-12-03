import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { API_URL, ANON_KEY, SERVICE_ROLE_KEY } from "./env";

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin = createClient(API_URL, SERVICE_ROLE_KEY, opts);
export const anon = () => createClient(API_URL, ANON_KEY, opts);

export type TestUser = { id: string; email: string; client: SupabaseClient };

export async function createUser(): Promise<TestUser> {
  const email = `test-${randomUUID()}@example.test`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(API_URL, ANON_KEY, opts);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user!.id, email, client };
}

export async function deleteUser(u: TestUser) {
  await admin.auth.admin.deleteUser(u.id);
}

/** Inserts an apiary directly with the service role (bypasses Edge Function). */
export async function insertApiary(ownerId: string, h3_cell: string, lat = 60, lng = 10) {
  const { data, error } = await admin
    .from("apiaries")
    .insert({ owner_id: ownerId, lat, lng, h3_cell, name: "Test" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

/** "Today" as the database sees it (includes the local demo clock, if set). */
export async function dbToday(): Promise<string> {
  const { default: pg } = await import("pg");
  const { DB_URL } = await import("./env");
  const client = new pg.Client({ connectionString: DB_URL });
  await client.connect();
  try {
    const { rows } = await client.query("select private.today()::text as d");
    return rows[0].d;
  } finally {
    await client.end();
  }
}

/**
 * Inserts a loss report directly in Postgres, pretending "today" is inside the reporting window
 * (the window guard only accepts the override from postgres sessions).
 */
export async function insertLossDirect(apiaryId: string, season: string, period: "autumn" | "winter", coloniesStart: number) {
  const { default: pg } = await import("pg");
  const { DB_URL } = await import("./env");
  const client = new pg.Client({ connectionString: DB_URL });
  await client.connect();
  try {
    const y = Number(season.slice(0, 4));
    const inside = period === "autumn" ? `${y}-11-01` : `${y + 1}-04-01`;
    await client.query("begin");
    await client.query("select set_config('varroavarsel.today', $1, true)", [inside]);
    await client.query(
      "insert into public.colony_losses (apiary_id, season, period, colonies_start) values ($1, $2, $3, $4)",
      [apiaryId, season, period, coloniesStart],
    );
    await client.query("commit");
  } finally {
    await client.end();
  }
}
