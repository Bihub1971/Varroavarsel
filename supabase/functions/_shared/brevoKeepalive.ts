// Weekly Brevo keepalive: a read-only API call keeps the API key in use (Brevo deactivates keys that
// have not been used for 90 days). Pure helpers so they can be tested; used by brevo-keepalive.

export type CheckResult = { ok: boolean; status: number | null; detail: string; code?: string };

type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/**
 * The keepalive call: lists at most one transactional e-mail template. Read-only (sends nothing) and
 * inside the key's only permission, «Transactional email».
 */
export const KEEPALIVE_PATH = "/smtp/templates?limit=1";

/** Calls KEEPALIVE_PATH with the key. Never puts the key into the result. */
export async function checkBrevo(fetchFn: FetchFn, apiBase: string, apiKey: string): Promise<CheckResult> {
  if (!apiKey) return { ok: false, status: null, detail: "BREVO_API_KEY is not set" };
  try {
    const res = await fetchFn(`${apiBase.replace(/\/$/, "")}${KEEPALIVE_PATH}`, {
      method: "GET",
      headers: { "api-key": apiKey, Accept: "application/json" },
    });
    if (res.ok) return { ok: true, status: res.status, detail: "ok" };
    // Brevo error bodies look like {"code":"unauthorized","message":"Key not found"}; keep only code/message.
    let detail = `HTTP ${res.status}`;
    let code: string | undefined;
    try {
      const body = await res.json();
      if (typeof body?.code === "string") code = body.code.slice(0, 100);
      const parts = [body?.code, body?.message].filter((x) => typeof x === "string").map((x: string) => x.slice(0, 200));
      if (parts.length) detail += `: ${parts.join(" - ")}`;
    } catch {
      // not JSON
    }
    return { ok: false, status: res.status, detail, ...(code ? { code } : {}) };
  } catch (err) {
    return { ok: false, status: null, detail: `network error: ${(err as Error).message}`.slice(0, 300) };
  }
}

export type FailureKind = "invalid_key" | "missing_permission" | "other";

/** 401 (or no key) = invalid/expired key; 403 permission_denied = key works but lacks access; else other. */
export function failureKind(result: CheckResult): FailureKind {
  if (result.status === 401 || result.detail === "BREVO_API_KEY is not set") return "invalid_key";
  if (result.status === 403 && result.code === "permission_denied") return "missing_permission";
  return "other";
}

/** Alert e-mail to the data controller (Norwegian). Contains no personal data. */
export function keepaliveAlert(result: CheckResult, checkedAt: Date) {
  const when = checkedAt.toLocaleString("nb-NO", { timeZone: "Europe/Oslo", dateStyle: "long", timeStyle: "short" });
  const kind = failureKind(result);
  const subject = {
    invalid_key: "Varroavarsel: Brevo-API-nøkkelen må fornyes",
    missing_permission: "Varroavarsel: Brevo-API-nøkkelen mangler tilgang",
    other: "Varroavarsel: Brevo-sjekken feilet",
  }[kind];
  const advice = {
    invalid_key: [
      "Nøkkelen er ugyldig eller utløpt og må fornyes. Lag en ny API-nøkkel i Brevo (SMTP & API → API Keys) med",
      "tilgangen «Transactional email», og sett den som Supabase-hemmelighet: supabase secrets set BREVO_API_KEY=… --yes",
      "",
      "Så lenge nøkkelen ikke virker, sendes ingen e-postpåminnelser til birøkterne.",
    ],
    missing_permission: [
      `Nøkkelen virker, men mangler tilgang til dette kallet (GET /v3${KEEPALIVE_PATH}) – sjekk tilgangene.`,
      "Nøkkelen skal ha «Transactional email» i Brevo (SMTP & API → API Keys). Uten et vellykket kall er det ikke",
      "sikkert at nøkkelen regnes som i bruk, og den kan bli deaktivert etter 90 dager.",
    ],
    other: [
      "Mulig midlertidig feil hos Brevo eller i nettverket. Sjekken kjøres igjen neste uke; feiler den igjen,",
      "sjekk nøkkelen i Brevo.",
    ],
  }[kind];
  const text = [
    `Den ukentlige sjekken av Brevo-API-nøkkelen feilet ${when}.`,
    "",
    `Svar fra Brevo: ${result.detail}`,
    "",
    ...advice,
    "",
    "Resultatene ligger i tabellen public.service_checks i Supabase.",
  ].join("\n");
  return { subject, text };
}

/** Clearly marked test of the alert channel (manual run only). */
export function testAlert(result: CheckResult, checkedAt: Date) {
  const when = checkedAt.toLocaleString("nb-NO", { timeZone: "Europe/Oslo", dateStyle: "long", timeStyle: "short" });
  return {
    subject: "[TEST] Varroavarsel: test av varsel-e-post (ingen feil)",
    text: [
      "DETTE ER EN TEST. Du trenger ikke gjøre noe.",
      "",
      `Den ble sendt ${when} ved en manuell kjøring av brevo-keepalive, for å kontrollere at varsler`,
      "kommer fram via Brevo SMTP selv om API-nøkkelen skulle slutte å virke.",
      "",
      `Resultat av API-sjekken nå: ${result.ok ? "OK" : `FEIL (${result.detail})`}`,
      "",
      "Ekte varsler har emnet «Varroavarsel: Brevo-API-nøkkelen må fornyes» eller «Varroavarsel: Brevo-sjekken feilet».",
    ].join("\n"),
  };
}
