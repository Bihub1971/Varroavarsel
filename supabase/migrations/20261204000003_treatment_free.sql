-- Treatment-free beekeeping.
--
-- 1. apiaries.management: 'treated' (default) or 'treatment_free'. Visible to the owner only (RLS as
--    before). It is never part of any per-cell public result: treatment-free apiaries count in the
--    traffic light exactly like the others (they are affected by and cause reinvasion), and nothing
--    on the map reveals how an apiary is managed.
-- 2. Reminders: no "count after treatment" reminders for treatment-free apiaries. Instead an optional
--    monthly reminder (reminder_settings.monthly_counts) on the 1st of May-October, skipped when the
--    apiary has been counted in the 14 days before.
-- 3. National statistics by management (public_management_counts / public_management_losses): only
--    per country, and only when at least 10 distinct treatment-free AND 10 distinct treated
--    beekeepers have reported (both groups, so one cannot be derived from a total). No counts of
--    reporters are returned.
-- Research export (phase 3, not built): rows with management carry the county instead of the cell,
-- and the county only when it has at least 3 treatment-free beekeepers; otherwise national level only.

-- ---------------------------------------------------------------------------
-- 1. Management
-- ---------------------------------------------------------------------------
create type public.apiary_management as enum ('treated', 'treatment_free');

alter table public.apiaries
  add column management public.apiary_management not null default 'treated';

-- Insert and update go through Edge Function save-apiary (service role, scoped to the owner).
-- Clients may also change the management of their own apiaries directly (RLS: owner only).
grant update (name, colony_count, management) on public.apiaries to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Reminders
-- ---------------------------------------------------------------------------
alter table public.reminder_settings
  add column monthly_counts boolean not null default false;

grant insert (user_id, enabled, monthly_counts), update (enabled, monthly_counts)
  on public.reminder_settings to authenticated;

drop function public.due_reminders();
drop function private.due_reminders(date);

-- Due dates in the last 7 days (catch-up if a daily run was missed) that have not been sent.
create function private.due_reminders(as_of date)
returns table (
  user_id uuid,
  unsubscribe_token uuid,
  apiary_id uuid,
  apiary_name text,
  kind text,               -- 'after_treatment' or 'monthly'
  treatment_ended date,    -- null for 'monthly'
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
  after_treatment as (
    select lt.apiary_id, 'after_treatment'::text as kind, lt.ended_on, lt.ended_on + 21 * k as due_on, 3 as quiet_days
    from last_treatment lt
    join public.apiaries a on a.id = lt.apiary_id and a.management = 'treated'
    cross join generate_series(1, 20) k
    where lt.ended_on + 21 * k between as_of - 6 and as_of
      and lt.ended_on + 21 * k <= make_date(extract(year from lt.ended_on)::int, 10, 31)
  ),
  monthly as (
    select a.id as apiary_id, 'monthly'::text as kind, null::date as ended_on, d.due_on, 14 as quiet_days
    from public.apiaries a
    join public.reminder_settings s on s.user_id = a.owner_id and s.enabled and s.monthly_counts
    cross join lateral (
      select make_date(y, m, 1) as due_on
      from (values (extract(year from as_of)::int)) yy(y)
      cross join generate_series(5, 10) m
    ) d
    where a.management = 'treatment_free'
      and d.due_on between as_of - 6 and as_of
  ),
  due as (
    select * from after_treatment
    union all
    select * from monthly
  )
  select s.user_id, s.unsubscribe_token, a.id, a.name, d.kind, d.ended_on, d.due_on
  from due d
  join public.apiaries a on a.id = d.apiary_id
  join public.reminder_settings s on s.user_id = a.owner_id and s.enabled
  where not exists (
      select 1 from public.reminder_log l where l.apiary_id = d.apiary_id and l.due_on = d.due_on
    )
    and (d.kind = 'monthly' or not exists (
      select 1 from public.treatments t
      where t.apiary_id = d.apiary_id
        and t.started_on <= d.due_on
        and (t.ended_on is null or t.ended_on >= d.due_on)
    ))
    and not exists (
      select 1 from public.mite_counts m
      where m.apiary_id = d.apiary_id
        and m.method in ('natural_drop', 'alcohol_wash', 'sugar_roll')
        and m.counted_on between d.due_on - d.quiet_days and as_of
    );
$$;

revoke execute on function private.due_reminders(date) from public, anon, authenticated;
grant execute on function private.due_reminders(date) to service_role;

create function public.due_reminders()
returns table (
  user_id uuid,
  unsubscribe_token uuid,
  apiary_id uuid,
  apiary_name text,
  kind text,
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
-- 3. National statistics by management
-- ---------------------------------------------------------------------------
create function private.min_management_reporters()
returns int
language sql
immutable
set search_path = ''
as $$ select 10 $$;

revoke execute on function private.min_management_reporters() from public, anon, authenticated;

-- Median per country, completed month and method for treated and treatment-free apiaries. Same counts
-- as the traffic light (methods/months with thresholds in the apiary's country; no treatment_drop).
-- A row only when both groups have at least min_management_reporters() distinct users.
create function private.management_counts(season_year int, as_of date)
returns table (
  country text,
  month date,
  method text,
  treated_median numeric,
  treatment_free_median numeric
)
language sql
stable
set search_path = ''
as $$
  with months as (
    select make_date(season_year, m, 1) as first_day
    from generate_series(1, 12) m
    where season_year between 2026 and extract(year from as_of)::int
      and (make_date(season_year, m, 1) + interval '1 month')::date <= as_of
  ),
  counts as (
    select a.country, mo.first_day as month, c.method, a.management, a.owner_id, c.value
    from months mo
    join public.mite_counts c
      on c.counted_on >= mo.first_day and c.counted_on < (mo.first_day + interval '1 month')::date
    join public.apiaries a on a.id = c.apiary_id
    join public.thresholds th
      on th.country = a.country and th.method = c.method
     and th.month = extract(month from mo.first_day)::int
  ),
  groups as (
    select c.country, c.month, c.method, c.management,
           count(distinct c.owner_id) as n,
           percentile_cont(0.5) within group (order by c.value) as median
    from counts c
    group by c.country, c.month, c.method, c.management
  )
  select t.country, t.month, t.method, round(t.median::numeric, 1), round(f.median::numeric, 1)
  from groups t
  join groups f on f.country = t.country and f.month = t.month and f.method = t.method
  where t.management = 'treated' and f.management = 'treatment_free'
    and t.n >= private.min_management_reporters()
    and f.n >= private.min_management_reporters()
  order by t.country, t.month, t.method;
$$;

revoke execute on function private.management_counts(int, date) from public, anon, authenticated;

-- Loss in per cent per country for treated and treatment-free apiaries, once the reporting period is
-- published, and only when both groups have at least min_management_reporters() distinct users.
create function private.management_losses(season text, period text, as_of date)
returns table (
  country text,
  treated_loss_pct numeric,
  treatment_free_loss_pct numeric
)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  w record;
begin
  select * into w from private.loss_window(management_losses.season, management_losses.period);
  if w.published is null or as_of < w.published then
    return;
  end if;

  return query
  with groups as (
    select a.country, a.management,
           count(distinct a.owner_id) as n,
           100.0 * sum(l.lost_dead_or_empty + l.lost_queen_problems + l.lost_natural_disaster)
             / nullif(sum(l.colonies_start), 0) as pct
    from public.colony_losses l
    join public.apiaries a on a.id = l.apiary_id
    where l.season = management_losses.season and l.period = management_losses.period
    group by a.country, a.management
  )
  select t.country, round(t.pct, 1), round(f.pct, 1)
  from groups t
  join groups f on f.country = t.country
  where t.management = 'treated' and f.management = 'treatment_free'
    and t.n >= private.min_management_reporters()
    and f.n >= private.min_management_reporters()
    and t.pct is not null and f.pct is not null
  order by t.country;
end;
$$;

revoke execute on function private.management_losses(text, text, date) from public, anon, authenticated;

-- Always relative to today (Norwegian date): callers cannot pick the reference date.
create function private.current_management_counts(season_year int)
returns table (country text, month date, method text, treated_median numeric, treatment_free_median numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.management_counts(season_year, private.today());
$$;

create function private.current_management_losses(season text, period text)
returns table (country text, treated_loss_pct numeric, treatment_free_loss_pct numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.management_losses(season, period, private.today());
$$;

revoke execute on function private.current_management_counts(int) from public, anon, authenticated;
revoke execute on function private.current_management_losses(text, text) from public, anon, authenticated;
grant execute on function private.current_management_counts(int) to anon, authenticated;
grant execute on function private.current_management_losses(text, text) to anon, authenticated;

create function public.public_management_counts(season_year int)
returns table (country text, month date, method text, treated_median numeric, treatment_free_median numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.current_management_counts(season_year);
$$;

create function public.public_management_losses(season text, period text)
returns table (country text, treated_loss_pct numeric, treatment_free_loss_pct numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.current_management_losses(season, period);
$$;

revoke execute on function public.public_management_counts(int) from public, anon, authenticated;
revoke execute on function public.public_management_losses(text, text) from public, anon, authenticated;
grant execute on function public.public_management_counts(int) to anon, authenticated;
grant execute on function public.public_management_losses(text, text) to anon, authenticated;
