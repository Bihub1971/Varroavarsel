-- The development clock (private.dev_clock) must never work in production.
--
-- It is only honoured, and can only be written, when the database-wide setting
-- varroavarsel.dev_clock_allowed = on exists in pg_db_role_setting. Only a superuser can create it
-- (supabase_admin; Supabase blocks it for the postgres role), which is only possible on the local
-- stack. The setting is read from the catalog, so a session-level SET does not count.
-- scripts/seed-local-demo.mjs sets it locally; tests/production checks the cloud project.

create or replace function private.dev_clock_allowed()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from pg_catalog.pg_db_role_setting s
    join pg_catalog.pg_database d on d.oid = s.setdatabase
    where d.datname = pg_catalog.current_database()
      and s.setrole = 0
      and 'varroavarsel.dev_clock_allowed=on' = any (s.setconfig)
  );
$$;

revoke execute on function private.dev_clock_allowed() from public, anon, authenticated;

create or replace function private.dev_clock_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not private.dev_clock_allowed() then
    raise exception 'private.dev_clock is only available on a local development database'
      using errcode = 'P0001', hint = 'dev_clock_disabled';
  end if;
  return new;
end;
$$;

revoke execute on function private.dev_clock_guard() from public, anon, authenticated;

create trigger dev_clock_guard
  before insert or update on private.dev_clock
  for each row execute function private.dev_clock_guard();

create or replace function private.today()
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  override text;
  fixed date;
begin
  -- Tests (direct postgres sessions only) may override per transaction.
  if session_user = 'postgres' then
    override := nullif(current_setting('varroavarsel.today', true), '');
    if override is not null then
      return override::date;
    end if;
  end if;
  -- Demo clock: local development databases only.
  if private.dev_clock_allowed() then
    select c.today into fixed from private.dev_clock c;
  end if;
  return coalesce(fixed, (now() at time zone 'Europe/Oslo')::date);
end;
$$;

revoke execute on function private.today() from public, anon, authenticated;
