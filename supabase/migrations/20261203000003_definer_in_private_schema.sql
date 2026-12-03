-- Security Advisor: no SECURITY DEFINER functions in the exposed (public) schema.
--
-- The privileged parts move to the private schema, which is not exposed through the Data API.
-- The public RPC endpoints become thin SECURITY INVOKER wrappers. The rule from CLAUDE.md still
-- holds: private data is only read by security definer functions that return aggregates.

grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Traffic light
-- ---------------------------------------------------------------------------
-- Always for today: callers cannot choose as_of (private.cell_status stays invoker-only and
-- is not granted to anon/authenticated).
create or replace function private.current_cell_status(window_days int)
returns table (
  h3_cell text,
  status text,
  reporters text,
  reinvasion_flag boolean,
  updated_at date
)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.cell_status(window_days, current_date);
$$;

revoke execute on function private.current_cell_status(int) from public, anon, authenticated;
grant execute on function private.current_cell_status(int) to anon, authenticated;

create or replace function public.public_cell_status(window_days int default 28)
returns table (
  h3_cell text,
  status text,
  reporters text,          -- '3+', '5+' or '10+', never an exact number
  reinvasion_flag boolean, -- phase 2; always false for now
  updated_at date
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.current_cell_status(window_days);
$$;

revoke execute on function public.public_cell_status(int) from public, anon, authenticated;
grant execute on function public.public_cell_status(int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Delete own account
-- ---------------------------------------------------------------------------
-- Takes no parameters: it can only ever delete the calling user.
create or replace function private.delete_current_user()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;
  delete from auth.users where id = (select auth.uid());
end;
$$;

revoke execute on function private.delete_current_user() from public, anon, authenticated;
grant execute on function private.delete_current_user() to authenticated;

create or replace function public.delete_my_account()
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.delete_current_user();
$$;

revoke execute on function public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Platform event trigger function (created by Supabase in new projects to auto-enable RLS).
-- It cannot be called as RPC, but the advisor flags its EXECUTE grant. Event triggers do not
-- check EXECUTE when firing, so revoking it is safe. Absent in the local stack, hence the guard.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
