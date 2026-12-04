-- Development over time: the traffic light per completed calendar month.
--
-- Each month is computed by private.cell_status with the window set to exactly that calendar month
-- (window_days = days in the month, as_of = its last day), so the same rules apply as for the live map:
-- at least MIN_REPORTERS distinct users per cell and month, thresholds per country and month, worst
-- method wins, and the reinvasion flag with the latest count inside the month.
-- Only whole, completed months of one season year can be requested: no free dates.

create or replace function private.cell_status_history(season_year int, as_of date)
returns table (
  month date,              -- first day of the month
  h3_cell text,
  status text,
  reporters text,          -- '3+', '5+' or '10+', never an exact number
  reinvasion_flag boolean,
  updated_at date
)
language sql
stable
set search_path = ''
as $$
  with months as (
    select make_date(season_year, m, 1) as first_day
    from generate_series(1, 12) m
    where season_year between 2026 and extract(year from as_of)::int
      -- completed: the whole month lies before as_of ("today")
      and (make_date(season_year, m, 1) + interval '1 month')::date <= as_of
      -- months without thresholds in any country never show a colour
      and exists (select 1 from public.thresholds t where t.month = m)
  )
  select mo.first_day, s.h3_cell, s.status, s.reporters, s.reinvasion_flag, s.updated_at
  from months mo
  cross join lateral private.cell_status(
    ((mo.first_day + interval '1 month')::date - mo.first_day),   -- days in the month
    ((mo.first_day + interval '1 month')::date - 1)               -- last day of the month
  ) s
  order by mo.first_day, s.h3_cell;
$$;

revoke execute on function private.cell_status_history(int, date) from public, anon, authenticated;

-- Always relative to today (Norwegian date): callers cannot pick the reference date.
create or replace function private.current_cell_status_history(season_year int)
returns table (
  month date,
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
  select * from private.cell_status_history(season_year, private.today());
$$;

revoke execute on function private.current_cell_status_history(int) from public, anon, authenticated;
grant execute on function private.current_cell_status_history(int) to anon, authenticated;

create or replace function public.public_cell_status_history(season_year int)
returns table (
  month date,
  h3_cell text,
  status text,
  reporters text,
  reinvasion_flag boolean,
  updated_at date
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.current_cell_status_history(season_year);
$$;

revoke execute on function public.public_cell_status_history(int) from public, anon, authenticated;
grant execute on function public.public_cell_status_history(int) to anon, authenticated;
