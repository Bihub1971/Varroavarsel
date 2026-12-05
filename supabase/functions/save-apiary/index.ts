// save-apiary: creates an apiary or moves an existing one.
//
// Supabase Postgres has no H3 extension, so h3_cell cannot be validated in a
// trigger. Clients therefore have no INSERT/UPDATE grant on apiaries.lat/lng/h3_cell;
// this function authenticates the caller, recomputes the H3 cell with h3-js and
// rejects the request if it does not match what the client computed. It also derives the
// country (NO/DK) and rejects positions outside the supported countries.
//
// The service role key is only used here, server-side, and every write is
// scoped to owner_id = the authenticated user.

import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { latLngToCell } from "npm:h3-js@4";
import { countryFor } from "../_shared/country.ts";

const H3_RESOLUTION = 6;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

type Payload = {
  id?: string;
  name?: string | null;
  lat: number;
  lng: number;
  h3_cell: string;
  colony_count?: number | null;
  management?: "treated" | "treatment_free";
  show_sparse?: boolean; // voluntary visibility in sparse areas; the time of consent is set by the database
};

const MANAGEMENT = ["treated", "treatment_free"];

function validate(p: Partial<Payload>): string | null {
  if (typeof p.lat !== "number" || !Number.isFinite(p.lat) || p.lat < -90 || p.lat > 90) {
    return "invalid_lat";
  }
  if (typeof p.lng !== "number" || !Number.isFinite(p.lng) || p.lng < -180 || p.lng > 180) {
    return "invalid_lng";
  }
  if (typeof p.h3_cell !== "string") return "invalid_h3_cell";
  if (p.name != null && (typeof p.name !== "string" || p.name.length > 100)) return "invalid_name";
  if (
    p.colony_count != null &&
    (!Number.isInteger(p.colony_count) || p.colony_count < 0 || p.colony_count > 10000)
  ) {
    return "invalid_colony_count";
  }
  if (p.id != null && typeof p.id !== "string") return "invalid_id";
  if (p.management != null && !MANAGEMENT.includes(p.management)) return "invalid_management";
  if (p.show_sparse != null && typeof p.show_sparse !== "boolean") return "invalid_show_sparse";
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "not_authenticated" }, 401);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: "not_authenticated" }, 401);
  const userId = userData.user.id;

  let payload: Partial<Payload>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const invalid = validate(payload);
  if (invalid) return json({ error: invalid }, 400);

  const expectedCell = latLngToCell(payload.lat!, payload.lng!, H3_RESOLUTION);
  if (expectedCell !== payload.h3_cell) {
    return json({ error: "h3_cell_mismatch" }, 400);
  }

  // Country decides which thresholds apply. Derived server-side from bundled polygons;
  // positions are never sent to an external geocoder.
  const country = countryFor(payload.lat!, payload.lng!);
  if (!country) return json({ error: "outside_supported_countries" }, 400);

  const row = {
    name: payload.name ?? null,
    lat: payload.lat!,
    lng: payload.lng!,
    h3_cell: expectedCell,
    country,
    colony_count: payload.colony_count ?? null,
    // Kept as it is when an update does not send it; new apiaries default to 'treated'.
    ...(payload.management ? { management: payload.management } : {}),
    // Kept as it is when not sent; off by default.
    ...(typeof payload.show_sparse === "boolean" ? { show_sparse: payload.show_sparse } : {}),
  };

  if (payload.id) {
    const { data, error } = await admin
      .from("apiaries")
      .update(row)
      .eq("id", payload.id)
      .eq("owner_id", userId)
      .select("id, name, lat, lng, h3_cell, country, colony_count, management, show_sparse, show_sparse_consented_at, created_at")
      .maybeSingle();
    if (error) return json({ error: "update_failed" }, 500);
    if (!data) return json({ error: "not_found" }, 404);
    return json(data);
  }

  const { data, error } = await admin
    .from("apiaries")
    .insert({ ...row, owner_id: userId })
    .select("id, name, lat, lng, h3_cell, country, colony_count, management, show_sparse, show_sparse_consented_at, created_at")
    .single();
  if (error) return json({ error: "insert_failed" }, 500);
  return json(data, 201);
});
