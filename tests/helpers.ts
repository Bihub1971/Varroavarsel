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
