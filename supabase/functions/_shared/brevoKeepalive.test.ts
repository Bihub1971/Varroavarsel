import { describe, expect, it } from "vitest";
import { checkBrevo, failureKind, keepaliveAlert, testAlert } from "./brevoKeepalive.ts";

const respond = (status: number, body?: unknown) => async (url: string, init: RequestInit) => {
  calls.push({ url, init });
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
};
let calls: { url: string; init: RequestInit }[] = [];

describe("checkBrevo", () => {
  it("succeeds with a read-only GET of one transactional template, with the key", async () => {
    calls = [];
    const r = await checkBrevo(respond(200, { count: 0, templates: [] }), "https://api.brevo.com/v3/", "k-123");
    expect(r).toEqual({ ok: true, status: 200, detail: "ok" });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.brevo.com/v3/smtp/templates?limit=1");
    expect(calls[0].init.method).toBe("GET");
    expect(calls[0].init.body).toBeUndefined();
    expect((calls[0].init.headers as Record<string, string>)["api-key"]).toBe("k-123");
  });

  it("reports 401 with Brevo's code and message, never the key", async () => {
    const r = await checkBrevo(respond(401, { code: "unauthorized", message: "Key not found" }), "https://b", "secret-key");
    expect(r).toEqual({ ok: false, status: 401, code: "unauthorized", detail: "HTTP 401: unauthorized - Key not found" });
    expect(JSON.stringify(r)).not.toContain("secret-key");
  });

  it("reports 403 permission_denied", async () => {
    const r = await checkBrevo(
      respond(403, { code: "permission_denied", message: 'api key is not authorized for resource "account"' }),
      "https://b",
      "k",
    );
    expect(r).toMatchObject({ ok: false, status: 403, code: "permission_denied" });
  });

  it("reports a missing key and network errors", async () => {
    expect((await checkBrevo(respond(200), "https://b", "")).detail).toBe("BREVO_API_KEY is not set");
    const r = await checkBrevo(async () => { throw new Error("dns"); }, "https://b", "k");
    expect(r).toEqual({ ok: false, status: null, detail: "network error: dns" });
  });
});

describe("failureKind", () => {
  it("classifies 401, 403 permission_denied and the rest", () => {
    expect(failureKind({ ok: false, status: 401, detail: "HTTP 401" })).toBe("invalid_key");
    expect(failureKind({ ok: false, status: null, detail: "BREVO_API_KEY is not set" })).toBe("invalid_key");
    expect(failureKind({ ok: false, status: 403, code: "permission_denied", detail: "HTTP 403" })).toBe("missing_permission");
    expect(failureKind({ ok: false, status: 403, detail: "HTTP 403" })).toBe("other");
    expect(failureKind({ ok: false, status: 503, detail: "HTTP 503" })).toBe("other");
    expect(failureKind({ ok: false, status: null, detail: "network error: dns" })).toBe("other");
  });
});

describe("keepaliveAlert", () => {
  const at = new Date("2027-03-01T07:00:00Z");
  it("401: the key is invalid or expired and must be renewed", () => {
    const a = keepaliveAlert({ ok: false, status: 401, code: "unauthorized", detail: "HTTP 401: unauthorized - Key not found" }, at);
    expect(a.subject).toBe("Varroavarsel: Brevo-API-nøkkelen må fornyes");
    expect(a.text).toContain("ugyldig eller utløpt og må fornyes");
    expect(a.text).toContain("1. mars 2027");
    expect(a.text).toContain("supabase secrets set BREVO_API_KEY");
  });

  it("403 permission_denied: the key works but lacks access, never 'renew'", () => {
    const a = keepaliveAlert(
      { ok: false, status: 403, code: "permission_denied", detail: "HTTP 403: permission_denied - not authorized" },
      at,
    );
    expect(a.subject).toBe("Varroavarsel: Brevo-API-nøkkelen mangler tilgang");
    expect(a.text).toContain("Nøkkelen virker, men mangler tilgang til dette kallet (GET /v3/smtp/templates?limit=1) – sjekk tilgangene.");
    expect(a.subject + a.text).not.toMatch(/fornyes/);
  });

  it("other failures: possibly temporary", () => {
    const a = keepaliveAlert({ ok: false, status: 503, detail: "HTTP 503" }, at);
    expect(a.subject).toBe("Varroavarsel: Brevo-sjekken feilet");
    expect(a.text).toContain("Mulig midlertidig feil");
    expect(a.text).not.toMatch(/fornyes/);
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
