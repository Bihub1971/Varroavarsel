// brevo-keepalive: weekly job (pg_cron -> private.run_brevo_keepalive -> this function).
//
// Makes a read-only call to the Brevo API so the API key stays in use (Brevo deactivates keys that
// have not been used for 90 days). Every result is stored in public.service_checks. On failure it
// logs clearly and e-mails the data controller through Brevo SMTP on port 465 with TLS (SMTP key,
// separate from the API key, so the alert still works when the API key has expired; Edge Functions
// block ports 25 and 587).
//
// Secrets (Supabase secrets / local supabase/functions/.env, never in the repo):
//   REMINDERS_CRON_SECRET   shared secret, same as for send-reminders
//   BREVO_API_KEY           the key being kept alive
//   BREVO_SMTP_LOGIN, BREVO_SMTP_KEY   Brevo SMTP credentials for the alert
//   REMINDERS_SENDER_EMAIL  verified sender
// Optional: ALERT_EMAIL (default: the controller's address), ALERT_SMTP_HOST/PORT (local: Mailpit),
//           BREVO_API_BASE (tests only).

import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkBrevo, failureKind, keepaliveAlert, testAlert } from "../_shared/brevoKeepalive.ts";
import { sendMail } from "../_shared/smtp.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const DEFAULT_ALERT_EMAIL = "marc@eikelyhonning.com"; // operator alerts; the public contact on the About page is separate

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sendAlert(subject: string, text: string) {
  const local = !!env("ALERT_SMTP_HOST"); // Mailpit: plain TCP, no auth
  if (!local && (!env("BREVO_SMTP_LOGIN") || !env("BREVO_SMTP_KEY"))) throw new Error("smtp credentials missing");
  await sendMail(
    {
      host: env("ALERT_SMTP_HOST") || "smtp-relay.brevo.com",
      port: Number(env("ALERT_SMTP_PORT") || 465),
      tls: !local,
      user: local ? undefined : env("BREVO_SMTP_LOGIN"),
      pass: local ? undefined : env("BREVO_SMTP_KEY"),
    },
    {
      from: env("REMINDERS_SENDER_EMAIL") || "noreply@varroavarsel.org",
      fromName: "Varroavarsel",
      to: env("ALERT_EMAIL") || DEFAULT_ALERT_EMAIL,
      subject,
      text,
    },
  );
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!safeEqual(auth, env("REMINDERS_CRON_SECRET"))) return json({ error: "unauthorized" }, 401);

  // {"test": true} (private.run_brevo_keepalive(true), run by hand) also sends a clearly marked test e-mail
  // through the alert channel, so the SMTP path can be checked without breaking the API key.
  const body = await req.json().catch(() => ({}));
  const test = body?.test === true;

  const result = await checkBrevo(fetch, env("BREVO_API_BASE") || "https://api.brevo.com/v3", env("BREVO_API_KEY"));
  let alert: "not_needed" | "sent" | "failed" = "not_needed";
  let testMail: "sent" | "failed" | undefined;
  let testError = "";

  if (test) {
    try {
      const a = testAlert(result, new Date());
      await sendAlert(a.subject, a.text);
      testMail = "sent";
    } catch (err) {
      testMail = "failed";
      testError = (err as Error).message.slice(0, 300);
      console.error(`BREVO KEEPALIVE TEST E-MAIL FAILED: ${testError}`);
    }
  }

  if (!result.ok) {
    const hint = {
      invalid_key: "The Brevo API key is invalid or expired and must be renewed.",
      missing_permission: "The Brevo API key works but lacks access to the keepalive call: check its permissions.",
      other: "Possibly a temporary error.",
    }[failureKind(result)];
    console.error(`BREVO KEEPALIVE FAILED: ${result.detail}. ${hint}`);
    try {
      const a = keepaliveAlert(result, new Date());
      await sendAlert(a.subject, a.text);
      alert = "sent";
    } catch (err) {
      alert = "failed";
      console.error(`BREVO KEEPALIVE ALERT E-MAIL FAILED: ${(err as Error).message}`);
    }
  }

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.from("service_checks").insert({
    check_name: "brevo_api_key",
    ok: result.ok,
    http_status: result.status,
    detail: result.detail,
    alert,
  });
  if (error) console.error(`BREVO KEEPALIVE: could not store the result: ${error.message}`);
  if (testMail) {
    const { error: e2 } = await admin.from("service_checks").insert({
      check_name: "smtp_alert_test",
      ok: testMail === "sent",
      detail: testMail === "sent" ? "test e-mail accepted by the SMTP server" : testError,
      alert: testMail,
    });
    if (e2) console.error(`BREVO KEEPALIVE: could not store the test result: ${e2.message}`);
  }

  return json(
    { ok: result.ok, status: result.status, detail: result.detail, alert, ...(testMail ? { test_mail: testMail } : {}) },
    result.ok ? 200 : 502,
  );
});
