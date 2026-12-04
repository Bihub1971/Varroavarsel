// Weekly Brevo keepalive: a read-only API call keeps the API key in use (Brevo deactivates keys that
// have not been used for 90 days). Pure helpers so they can be tested; used by brevo-keepalive.

export type CheckResult = { ok: boolean; status: number | null; detail: string };

type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/** GET /account: read-only, no side effects. Never puts the key into the result. */
export async function checkBrevo(fetchFn: FetchFn, apiBase: string, apiKey: string): Promise<CheckResult> {
  if (!apiKey) return { ok: false, status: null, detail: "BREVO_API_KEY is not set" };
  try {
    const res = await fetchFn(`${apiBase.replace(/\/$/, "")}/account`, {
      method: "GET",
      headers: { "api-key": apiKey, Accept: "application/json" },
    });
    if (res.ok) return { ok: true, status: res.status, detail: "ok" };
    // Brevo error bodies look like {"code":"unauthorized","message":"Key not found"}; keep only code/message.
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      const parts = [body?.code, body?.message].filter((x) => typeof x === "string").map((x: string) => x.slice(0, 200));
      if (parts.length) detail += `: ${parts.join(" - ")}`;
    } catch {
      // not JSON
    }
    return { ok: false, status: res.status, detail };
  } catch (err) {
    return { ok: false, status: null, detail: `network error: ${(err as Error).message}`.slice(0, 300) };
  }
}

/** Alert e-mail to the data controller (Norwegian). Contains no personal data. */
export function keepaliveAlert(result: CheckResult, checkedAt: Date) {
  const when = checkedAt.toLocaleString("nb-NO", { timeZone: "Europe/Oslo", dateStyle: "long", timeStyle: "short" });
  const keyProblem = result.status === 401 || result.status === 403 || result.detail.includes("not set");
  const subject = keyProblem
    ? "Varroavarsel: Brevo-API-nøkkelen må fornyes"
    : "Varroavarsel: Brevo-sjekken feilet";
  const text = [
    `Den ukentlige sjekken av Brevo-API-nøkkelen feilet ${when}.`,
    "",
    `Svar fra Brevo: ${result.detail}`,
    "",
    keyProblem
      ? "Nøkkelen ser ut til å være ugyldig eller deaktivert. Lag en ny API-nøkkel i Brevo (SMTP & API → API Keys) " +
        "og sett den som Supabase-hemmelighet: supabase secrets set BREVO_API_KEY=… --yes"
      : "Det kan være en midlertidig feil hos Brevo. Sjekken kjøres igjen neste uke; feiler den igjen, sjekk " +
        "nøkkelen i Brevo.",
    "",
    "Så lenge nøkkelen ikke virker, sendes ingen e-postpåminnelser til birøkterne.",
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
