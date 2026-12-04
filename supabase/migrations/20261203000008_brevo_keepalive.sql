-- Weekly Brevo keepalive (Edge Function brevo-keepalive). Brevo deactivates API keys that have not been
-- used for 90 days; reminders are only sent in the season, so a read-only call every week keeps the key
-- active all year. Results are stored in service_checks; failures also e-mail the data controller.

create table public.service_checks (
  id bigint generated always as identity primary key,
  check_name text not null,
  ok boolean not null,
  http_status int,
  detail text,                 -- never contains keys
  alert text check (alert in ('not_needed', 'sent', 'failed')),
  checked_at timestamptz not null default now()
);

create index service_checks_name_time_idx on public.service_checks (check_name, checked_at desc);

alter table public.service_checks enable row level security;
revoke all on public.service_checks from anon, authenticated;

-- Calls brevo-keepalive next to send-reminders (same Vault URL prefix and shared secret).
-- Run by hand with true to also send a clearly marked test e-mail through the SMTP alert channel.
create or replace function private.run_brevo_keepalive(send_test_email boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  secret text;
begin
  select regexp_replace(decrypted_secret, '/send-reminders$', '/brevo-keepalive') into fn_url
  from vault.decrypted_secrets where name = 'reminders_function_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'reminders_cron_secret';
  if fn_url is null or secret is null or fn_url !~ '/brevo-keepalive$' then
    raise notice 'brevo-keepalive: Vault secrets missing, nothing done';
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := jsonb_build_object('test', coalesce(send_test_email, false)),
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function private.run_brevo_keepalive(boolean) from public, anon, authenticated;

-- Mondays 07:00 UTC.
select cron.schedule('brevo-keepalive', '0 7 * * 1', 'select private.run_brevo_keepalive()');
