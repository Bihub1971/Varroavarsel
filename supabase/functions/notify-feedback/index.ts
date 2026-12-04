// notify-feedback: e-mails a signed-in user's new feedback to the contact address.
//
// Called by the site right after the user has inserted feedback (RLS: own rows only). The function
// authenticates the caller, reads only that user's feedback that has not been e-mailed yet (service role,
// the table is not readable through the API), sends one e-mail per item and marks it as sent. A caller can
// therefore never send anything but their own feedback, and the database limits it to 5 per 24 hours.
// The user's address is only used as Reply-To, never in the subject.
//
// Transport (Supabase secrets / local .env, never in the repo):
//   BREVO_API_KEY     -> Brevo HTTP API
//   MAILPIT_SEND_URL  -> local Mailpit (development only)
//   neither           -> dry run: nothing is sent or marked
// Also: REMINDERS_SENDER_EMAIL (verified sender). Optional FEEDBACK_EMAIL (default kontakt@varroavarsel.org).

import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { type Feedback, feedbackEmail, type FeedbackEmail } from "../_shared/feedbackEmail.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const DEFAULT_TO = "kontakt@varroavarsel.org";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function sendBrevo(to: string, replyTo: string | undefined, e: FeedbackEmail) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env("BREVO_API_KEY"), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "Varroavarsel", email: env("REMINDERS_SENDER_EMAIL") },
      to: [{ email: to }],
      ...(replyTo ? { replyTo: { email: replyTo } } : {}),
      subject: e.subject,
      textContent: e.text,
      htmlContent: e.html,
      tags: ["feedback"],
    }),
  });
  if (!res.ok) throw new Error(`brevo ${res.status}`);
}

async function sendMailpit(to: string, replyTo: string | undefined, e: FeedbackEmail) {
  const res = await fetch(env("MAILPIT_SEND_URL"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      From: { Email: env("REMINDERS_SENDER_EMAIL") || "varsel@varroavarsel.org", Name: "Varroavarsel" },
      To: [{ Email: to }],
      ...(replyTo ? { ReplyTo: [{ Email: replyTo }] } : {}),
      Subject: e.subject,
      Text: e.text,
      HTML: e.html,
    }),
  });
  if (!res.ok) throw new Error(`mailpit ${res.status}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "not_authenticated" }, 401);

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: "not_authenticated" }, 401);
  const user = userData.user;

  const transport = env("BREVO_API_KEY") ? "brevo" : env("MAILPIT_SEND_URL") ? "mailpit" : "dry-run";
  if (transport === "brevo" && !env("REMINDERS_SENDER_EMAIL")) return json({ error: "sender_missing" }, 500);

  const { data, error } = await admin
    .from("feedback")
    .select("id, category, message, created_at")
    .eq("user_id", user.id)
    .is("notified_at", null)
    .order("created_at")
    .limit(5);
  if (error) return json({ error: "query_failed" }, 500);

  const to = env("FEEDBACK_EMAIL") || DEFAULT_TO;
  let sent = 0;
  let failed = 0;
  for (const f of (data ?? []) as Feedback[]) {
    if (transport === "dry-run") continue;
    try {
      const e = feedbackEmail(f);
      await (transport === "brevo" ? sendBrevo(to, user.email, e) : sendMailpit(to, user.email, e));
      const { error: markError } = await admin.from("feedback").update({ notified_at: new Date().toISOString() }).eq("id", f.id);
      if (markError) throw new Error("mark_failed");
      sent++;
    } catch (err) {
      failed++;
      // No addresses or message text in logs.
      console.error("notify-feedback: failed for one item:", (err as Error).message);
    }
  }
  return json({ transport, pending: data?.length ?? 0, sent, failed });
});
