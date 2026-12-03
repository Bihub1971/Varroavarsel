import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  throw new Error("VITE_SUPABASE_URL og VITE_SUPABASE_ANON_KEY må settes i .env");
}

// Only the public anon/publishable key is used in the frontend.
export const supabase = createClient(url, anonKey);
