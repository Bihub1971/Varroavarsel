-- Phase 2D: e-mail reminders to count mites after a treatment.
--
-- Opt-in per user (consent time stored). Schedule per apiary: 3 weeks after the latest ended
-- treatment, then every 3 weeks up to and including 31 October of that year. A reminder is skipped
-- when the apiary already has a count from 3 days before the due date onwards, or while another
-- treatment is ongoing on the due date. A daily pg_cron job
-- calls Edge Function send-reminders, which sends through the Brevo HTTP API. The function URL and
-- the shared cron secret are read from Vault (set per environment, never in the repository).

-- ---------------------------------------------------------------------------
-- Settings and consent
-- ---------------------------------------------------------------------------
create table public.reminder_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  consented_at timestamptz,             -- last time the user switched reminders on
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  updated_at timestamptz not null default now()
);

alter table public.reminder_settings enable row level security;
revoke all on public.reminder_settings from anon, authenticated;
grant select on public.reminder_settings to authenticated;
grant insert (user_id, enabled), update (enabled) on public.reminder_settings to authenticated;

create policy reminder_settings_select on public.reminder_settings for select to authenticated
  using (user_id = (select auth.uid()));
create policy reminder_settings_insert on public.reminder_settings for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy reminder_settings_update on public.reminder_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Consent time is set by the database, not by the client.
create or replace function private.reminder_settings_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.enabled and (tg_op = 'INSERT' or not old.enabled) then
    new.consented_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.reminder_settings_touch() from public, anon, authenticated;

create trigger reminder_settings_touch
  before insert or update on public.reminder_settings
  for each row execute function private.reminder_settings_touch();

-- ---------------------------------------------------------------------------
-- Sent reminders (service role only)
-- ---------------------------------------------------------------------------
create table public.reminder_log (
  apiary_id uuid not null references public.apiaries(id) on delete cascade,
  due_on date not null,
  sent_at timestamptz not null default now(),
  primary key (apiary_id, due_on)
);

alter table public.reminder_log enable row level security;
revoke all on public.reminder_log from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Due reminders
-- ---------------------------------------------------------------------------
-- Due dates in the last 7 days (catch-up if a daily run was missed) that have not been sent.
create or replace function private.due_reminders(as_of date)
returns table (
  user_id uuid,
  unsubscribe_token uuid,
  apiary_id uuid,
  apiary_name text,
  treatment_ended date,
  due_on date
)
language sql
stable
set search_path = ''
as $$
  with last_treatment as (
    select t.apiary_id, max(t.ended_on) as ended_on
    from public.treatments t
    where t.ended_on is not null and t.ended_on <= as_of
    group by t.apiary_id
  ),
  due as (
    select lt.apiary_id, lt.ended_on, lt.ended_on + 21 * k as due_on
    from last_treatment lt
    cross join generate_series(1, 20) k
    where lt.ended_on + 21 * k between as_of - 6 and as_of
      and lt.ended_on + 21 * k <= make_date(extract(year from lt.ended_on)::int, 10, 31)
  )
  select s.user_id, s.unsubscribe_token, a.id, a.name, d.ended_on, d.due_on
  from due d
  join public.apiaries a on a.id = d.apiary_id
  join public.reminder_settings s on s.user_id = a.owner_id and s.enabled
  where not exists (
      select 1 from public.reminder_log l where l.apiary_id = d.apiary_id and l.due_on = d.due_on
    )
    and not exists (
      select 1 from public.treatments t
      where t.apiary_id = d.apiary_id
        and t.started_on <= d.due_on
        and (t.ended_on is null or t.ended_on >= d.due_on)
    )
    and not exists (
      select 1 from public.mite_counts m
      where m.apiary_id = d.apiary_id
        and m.method in ('natural_drop', 'alcohol_wash', 'sugar_roll')
        and m.counted_on between d.due_on - 3 and as_of
    );
$$;

revoke execute on function private.due_reminders(date) from public, anon, authenticated;

-- private.today() reads the (guarded) development clock. As security definer it works for every
-- caller (here: service_role) without granting access to the clock table or its guard.
alter function private.today() security definer;

-- For Edge Function send-reminders (service role only; always today).
grant usage on schema private to service_role;
grant execute on function private.due_reminders(date) to service_role;
grant execute on function private.today() to service_role;

create or replace function public.due_reminders()
returns table (
  user_id uuid,
  unsubscribe_token uuid,
  apiary_id uuid,
  apiary_name text,
  treatment_ended date,
  due_on date
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.due_reminders(private.today());
$$;

revoke execute on function public.due_reminders() from public, anon, authenticated;
grant execute on function public.due_reminders() to service_role;

-- ---------------------------------------------------------------------------
-- Unsubscribe with the token from the e-mail (no login needed)
-- ---------------------------------------------------------------------------
create or replace function private.unsubscribe_reminders(token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reminder_settings set enabled = false where unsubscribe_token = token;
  return found;
end;
$$;

revoke execute on function private.unsubscribe_reminders(uuid) from public, anon, authenticated;
grant execute on function private.unsubscribe_reminders(uuid) to anon, authenticated;

create or replace function public.unsubscribe_reminders(token uuid)
returns boolean
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.unsubscribe_reminders(token);
$$;

revoke execute on function public.unsubscribe_reminders(uuid) from public, anon, authenticated;
grant execute on function public.unsubscribe_reminders(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Daily job (06:00 UTC). Needs two Vault secrets per environment:
--   reminders_function_url  e.g. https://<ref>.supabase.co/functions/v1/send-reminders
--   reminders_cron_secret   same value as the Edge Function secret REMINDERS_CRON_SECRET
-- Without them the job does nothing.
-- ---------------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function private.run_send_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  secret text;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'reminders_function_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'reminders_cron_secret';
  if fn_url is null or secret is null then
    raise notice 'send-reminders: Vault secrets missing, nothing done';
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function private.run_send_reminders() from public, anon, authenticated;

select cron.schedule('send-reminders', '0 6 * * *', 'select private.run_send_reminders()');
