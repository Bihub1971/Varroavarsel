// Reads connection details for the LOCAL Supabase stack (`supabase start`).
// These tests create users and data, so they refuse to run against anything but localhost.
import { execSync } from "node:child_process";

function load(): Record<string, string> {
  const out = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const env: Record<string, string> = {};
  for (const line of out.split("\n")) {
    const m = line.match(/^([A-Z_0-9]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const env = load();

for (const key of ["API_URL", "DB_URL"]) {
  const host = new URL(env[key]).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`Refusing to run DB tests against non-local ${key}: ${host}`);
  }
}

export const API_URL = env.API_URL;
export const DB_URL = env.DB_URL;
export const ANON_KEY = env.ANON_KEY;
export const SERVICE_ROLE_KEY = env.SERVICE_ROLE_KEY;
