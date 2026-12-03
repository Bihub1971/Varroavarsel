-- Phase 2C: October thresholds and the reinvasion flag.
--
-- Reinvasion for one apiary: after ended_on of its latest ended treatment there are at least two
-- natural_drop counts, and the latest is at least twice the first and above the green threshold
-- (country/month of the latest count). The latest count must be inside the status window.
-- A cell is flagged when flagged apiaries belong to at least 2 different beekeepers.

-- ---------------------------------------------------------------------------
-- October: natural_drop thresholds equal to August–September (preliminary)
-- ---------------------------------------------------------------------------
insert into public.thresholds (country, method, month, green_below, red_above)
values ('NO', 'natural_drop', 10, 1, 2)
on conflict (country, method, month) do nothing;

-- ---------------------------------------------------------------------------
-- Development clock
-- ---------------------------------------------------------------------------
-- Lets a local demo database pretend it is another date (e.g. September). Empty in production.
-- Lives in the private schema: not exposed through the API, no grants to anon/authenticated.
create table private.dev_clock (
  singleton boolean primary key default true check (singleton),
  today date not null
);
revoke all on private.dev_clock from public, anon, authenticated;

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
  select c.today into fixed from private.dev_clock c;
  return coalesce(fixed, (now() at time zone 'Europe/Oslo')::date);
end;
$$;

revoke execute on function private.today() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Reinvasion per apiary
-- ---------------------------------------------------------------------------
create or replace function private.apiary_reinvasion(window_days int, as_of date)
returns table (apiary_id uuid)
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
  drops as (
    select m.apiary_id, m.counted_on, m.value,
           row_number() over (partition by m.apiary_id order by m.counted_on, m.created_at) as first_rank,
           row_number() over (partition by m.apiary_id order by m.counted_on desc, m.created_at desc) as last_rank,
           count(*) over (partition by m.apiary_id) as n
    from public.mite_counts m
    join last_treatment lt on lt.apiary_id = m.apiary_id
    where m.method = 'natural_drop'
      and m.counted_on > lt.ended_on
      and m.counted_on <= as_of
  )
  select f.apiary_id
  from drops f
  join drops l on l.apiary_id = f.apiary_id and l.last_rank = 1
  join public.apiaries a on a.id = f.apiary_id
  join public.thresholds th
    on th.country = a.country
   and th.method = 'natural_drop'
   and th.month = extract(month from l.counted_on)::int
  where f.first_rank = 1
    and f.n >= 2
    and l.counted_on > as_of - least(greatest(coalesce(window_days, 28), 7), 90)
    and l.value >= 2 * f.value
    and l.value > th.green_below;
$$;

revoke execute on function private.apiary_reinvasion(int, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Traffic light with reinvasion flag
-- ---------------------------------------------------------------------------
create or replace function private.cell_status(window_days int, as_of date)
returns table (
  h3_cell text,
  status text,
  reporters text,          -- '3+', '5+' or '10+', never an exact number
  reinvasion_flag boolean, -- flagged apiaries from >= 2 different beekeepers
  updated_at date
)
language plpgsql
stable
set search_path = ''
-- Plan with the actual parameter values: a generic plan is orders of magnitude slower here.
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
begin
  return query
  with params as (
    select least(greatest(coalesce(window_days, 28), 7), 90) as wd
  ),
  -- CTEs are materialized: with stale statistics the planner otherwise re-runs the
  -- aggregates once per cell (seen: 47 s for 500 cells instead of ~10 ms).
  eligible as materialized (
    -- Counts in the window, for methods/months that have thresholds in the apiary's country.
    -- treatment_drop is never part of the traffic light.
    select a.h3_cell, a.country, a.owner_id, m.method, m.value, m.counted_on
    from public.mite_counts m
    join public.apiaries a on a.id = m.apiary_id
    cross join params p
    where m.counted_on > as_of - p.wd
      and m.counted_on <= as_of
      and m.method in ('natural_drop', 'alcohol_wash', 'sugar_roll')
      and exists (
        select 1 from public.thresholds t
        where t.country = a.country
          and t.method = m.method
          and t.month = extract(month from m.counted_on)::int
      )
  ),
  cells as materialized (
    -- MIN_REPORTERS counts distinct users in the cell, regardless of country.
    select e.h3_cell, count(distinct e.owner_id) as n, max(e.counted_on) as last_count
    from eligible e
    group by e.h3_cell
    having count(distinct e.owner_id) >= private.min_reporters()
  ),
  per_method as materialized (
    -- Median per cell, country and method. Computed once for all cells.
    select e.h3_cell, e.country, e.method,
           percentile_cont(0.5) within group (order by e.value) as median,
           max(e.counted_on) as last_on
    from eligible e
    group by e.h3_cell, e.country, e.method
  ),
  classified as materialized (
    -- Median compared with the country's thresholds for the month of the latest count.
    select pm.h3_cell,
           private.severity(pm.median::numeric, t.green_below, t.red_above) as severity
    from per_method pm
    join public.thresholds t
      on t.country = pm.country
     and t.method = pm.method
     and t.month = extract(month from pm.last_on)::int
  ),
  reinvasion as materialized (
    select a.h3_cell
    from private.apiary_reinvasion(window_days, as_of) r
    join public.apiaries a on a.id = r.apiary_id
    group by a.h3_cell
    having count(distinct a.owner_id) >= 2
  )
  select c.h3_cell,
         -- Worst status across methods (and countries).
         case max(cl.severity) when 1 then 'green' when 2 then 'orange' else 'red' end,
         case when c.n >= 10 then '10+' when c.n >= 5 then '5+' else '3+' end,
         exists (select 1 from reinvasion r where r.h3_cell = c.h3_cell),
         c.last_count
  from cells c
  join classified cl on cl.h3_cell = c.h3_cell
  group by c.h3_cell, c.n, c.last_count;
end;
$$;

revoke execute on function private.cell_status(int, date) from public, anon, authenticated;

-- Today in Norwegian time (was current_date, i.e. UTC).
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
  select * from private.cell_status(window_days, private.today());
$$;

revoke execute on function private.current_cell_status(int) from public, anon, authenticated;
grant execute on function private.current_cell_status(int) to anon, authenticated;
