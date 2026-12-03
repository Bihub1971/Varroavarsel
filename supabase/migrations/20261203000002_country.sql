-- Prepare for Denmark: country per apiary and per threshold.
--
-- apiaries.country is derived from the position by Edge Function save-apiary (clients have no
-- INSERT/UPDATE grant on it). The traffic light compares each apiary's counts with the thresholds
-- for the country the apiary is in. No Danish thresholds exist yet, so Danish cells get no colour.

-- ---------------------------------------------------------------------------
-- apiaries.country
-- ---------------------------------------------------------------------------
alter table public.apiaries
  add column country text not null default 'NO'
  constraint apiaries_country_check check (country in ('NO', 'DK'));

-- Clients still may only update name and colony_count (column grants from the first migration).
-- Re-state it so a future "grant update" cannot silently include country.
revoke insert, update on public.apiaries from authenticated;
grant update (name, colony_count) on public.apiaries to authenticated;

-- ---------------------------------------------------------------------------
-- thresholds.country
-- ---------------------------------------------------------------------------
alter table public.thresholds
  add column country text not null default 'NO'
  constraint thresholds_country_check check (country in ('NO', 'DK'));

-- Existing rows are the Norwegian thresholds. New rows must name their country explicitly.
alter table public.thresholds alter column country drop default;

alter table public.thresholds drop constraint thresholds_pkey;
alter table public.thresholds add primary key (country, method, month);

-- ---------------------------------------------------------------------------
-- Traffic light: thresholds per country
-- ---------------------------------------------------------------------------
create or replace function private.cell_status(window_days int, as_of date)
returns table (
  h3_cell text,
  status text,
  reporters text,          -- '3+', '5+' or '10+', never an exact number
  reinvasion_flag boolean, -- phase 2; always false for now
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
    -- (A cell can in principle straddle a border; each country's apiaries use their own thresholds.)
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
  )
  select c.h3_cell,
         -- Worst status across methods (and countries).
         case max(cl.severity) when 1 then 'green' when 2 then 'orange' else 'red' end,
         case when c.n >= 10 then '10+' when c.n >= 5 then '5+' else '3+' end,
         false,
         c.last_count
  from cells c
  join classified cl on cl.h3_cell = c.h3_cell
  group by c.h3_cell, c.n, c.last_count;
end;
$$;

revoke execute on function private.cell_status(int, date) from public, anon, authenticated;
