import { describe, expect, it } from "vitest";
import { checkBrevo, keepaliveAlert, testAlert } from "./brevoKeepalive.ts";

const respond = (status: number, body?: unknown) => async (url: string, init: RequestInit) => {
  calls.push({ url, init });
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
};
let calls: { url: string; init: RequestInit }[] = [];

describe("checkBrevo", () => {
  it("does a read-only GET /account with the key", async () => {
    calls = [];
    const r = await checkBrevo(respond(200, { email: "x" }), "https://api.brevo.com/v3/", "k-123");
    expect(r).toEqual({ ok: true, status: 200, detail: "ok" });
    expect(calls[0].url).toBe("https://api.brevo.com/v3/account");
    expect(calls[0].init.method).toBe("GET");
    expect((calls[0].init.headers as Record<string, string>)["api-key"]).toBe("k-123");
  });

  it("reports an invalid key with Brevo's code and message, never the key", async () => {
    const r = await checkBrevo(respond(401, { code: "unauthorized", message: "Key not found" }), "https://b", "secret-key");
    expect(r).toEqual({ ok: false, status: 401, detail: "HTTP 401: unauthorized - Key not found" });
    expect(JSON.stringify(r)).not.toContain("secret-key");
  });

  it("reports a missing key and network errors", async () => {
    expect((await checkBrevo(respond(200), "https://b", "")).detail).toBe("BREVO_API_KEY is not set");
    const r = await checkBrevo(async () => { throw new Error("dns"); }, "https://b", "k");
    expect(r).toEqual({ ok: false, status: null, detail: "network error: dns" });
  });
});

describe("keepaliveAlert", () => {
  const at = new Date("2027-03-01T07:00:00Z");
  it("says the key must be renewed on 401", () => {
    const a = keepaliveAlert({ ok: false, status: 401, detail: "HTTP 401: unauthorized - Key not found" }, at);
    expect(a.subject).toBe("Varroavarsel: Brevo-API-nøkkelen må fornyes");
    expect(a.text).toContain("1. mars 2027");
    expect(a.text).toContain("supabase secrets set BREVO_API_KEY");
  });
  it("calls other failures possibly temporary", () => {
    const a = keepaliveAlert({ ok: false, status: 503, detail: "HTTP 503" }, at);
    expect(a.subject).toBe("Varroavarsel: Brevo-sjekken feilet");
    expect(a.text).toContain("midlertidig");
  });
});

describe("testAlert", () => {
  it("is clearly marked as a test and reports the current API result", () => {
    const a = testAlert({ ok: true, status: 200, detail: "ok" }, new Date("2026-12-05T08:00:00Z"));
    expect(a.subject).toMatch(/^\[TEST\] /);
    expect(a.text).toMatch(/^DETTE ER EN TEST\./);
    expect(a.text).toContain("Resultat av API-sjekken nå: OK");
  });
});
