// send-reminders: daily job (pg_cron -> private.run_send_reminders -> this function).
//
// Reads due reminders (public.due_reminders, service role only), sends one e-mail per user and
// logs each sent reminder so it is never sent twice.
//
// Transport, chosen by environment (all values are Supabase secrets / local .env, never in the repo):
//   BREVO_API_KEY      -> Brevo HTTP API (Edge Functions cannot use SMTP ports)
//   MAILPIT_SEND_URL   -> local Mailpit (development only)
//   neither            -> dry run: nothing is sent or logged
// Callers must send "Authorization: Bearer <REMINDERS_CRON_SECRET>".

import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { type DueReminder, reminderEmail, type ReminderEmail, reminderLang } from "../_shared/reminderEmail.ts";

type Row = DueReminder & { user_id: string; unsubscribe_token: string };

const env = (k: string) => Deno.env.get(k) ?? "";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sendBrevo(to: string, e: ReminderEmail) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env("BREVO_API_KEY"), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { name: env("REMINDERS_SENDER_NAME") || "Varroavarsel", email: env("REMINDERS_SENDER_EMAIL") },
      to: [{ email: to }],
      subject: e.subject,
      textContent: e.text,
      htmlContent: e.html,
      headers: { "List-Unsubscribe": `<${e.unsubscribeUrl}>` },
      tags: ["reminder"],
    }),
  });
  if (!res.ok) throw new Error(`brevo ${res.status}`);
}

async function sendMailpit(to: string, e: ReminderEmail) {
  const res = await fetch(env("MAILPIT_SEND_URL"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      From: { Email: env("REMINDERS_SENDER_EMAIL") || "varsel@varroavarsel.org", Name: "Varroavarsel" },
      To: [{ Email: to }],
      Subject: e.subject,
      Text: e.text,
      HTML: e.html,
      Headers: { "List-Unsubscribe": `<${e.unsubscribeUrl}>` },
    }),
  });
  if (!res.ok) throw new Error(`mailpit ${res.status}`);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!safeEqual(auth, env("REMINDERS_CRON_SECRET"))) return json({ error: "unauthorized" }, 401);

  const body = await req.json().catch(() => ({}));
  const transport = body?.dryRun
    ? "dry-run"
    : env("BREVO_API_KEY")
      ? "brevo"
      : env("MAILPIT_SEND_URL")
        ? "mailpit"
        : "dry-run";
  if (transport === "brevo" && !env("REMINDERS_SENDER_EMAIL")) return json({ error: "sender_missing" }, 500);

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("due_reminders");
  if (error) return json({ error: "query_failed" }, 500);

  const byUser = new Map<string, Row[]>();
  for (const r of (data ?? []) as Row[]) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);

  const siteUrl = env("SITE_URL") || "https://varroavarsel.org";
  let sent = 0;
  let failed = 0;
  const preview: { subject: string; apiaries: number }[] = [];

  for (const [userId, rows] of byUser) {
    try {
      // The user's language (user_metadata.lang, set by the site) decides the language of the e-mail.
      const { data: u } = await admin.auth.admin.getUserById(userId);
      const e = reminderEmail(siteUrl, rows[0].unsubscribe_token, rows, reminderLang(u?.user?.user_metadata?.lang));
      if (transport === "dry-run") {
        preview.push({ subject: e.subject, apiaries: rows.length });
        continue;
      }
      const to = u?.user?.email;
      if (!to) throw new Error("no_email");
      await (transport === "brevo" ? sendBrevo(to, e) : sendMailpit(to, e));
      const { error: logError } = await admin
        .from("reminder_log")
        .upsert(rows.map((r) => ({ apiary_id: r.apiary_id, due_on: r.due_on })), {
          onConflict: "apiary_id,due_on",
          ignoreDuplicates: true,
        });
      if (logError) throw new Error("log_failed");
      sent++;
    } catch (err) {
      failed++;
      // No addresses or names in logs.
      console.error("send-reminders: failed for one user:", (err as Error).message);
    }
  }

  return json({ transport, users: byUser.size, sent, failed, ...(transport === "dry-run" ? { preview } : {}) });
});
