-- Varroavarsel: initial schema, Row Level Security and public aggregate.
--
-- Privacy rules (see CLAUDE.md):
--  * Exact position (lat/lng) lives only in apiaries and is readable only by its owner.
--  * Public data is exposed ONLY through security definer functions that return
--    cell id + aggregates, and never for cells with fewer than MIN_REPORTERS (3) users.

-- ---------------------------------------------------------------------------
-- Private helper schema (not exposed through the Data API)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- MIN_REPORTERS: minimum number of distinct users before a cell is published.
create or replace function private.min_reporters()
returns int
language sql
immutable
set search_path = ''
as $$ select 3 $$;

-- Traffic light severity: 1 = green, 2 = orange, 3 = red.
-- green if value < green_below, red if value > red_above, otherwise orange.
create or replace function private.severity(value numeric, green_below numeric, red_above numeric)
returns int
language sql
immutable
set search_path = ''
as $$
  select case
    when value < green_below then 1
    when value > red_above then 3
    else 2
  end
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.apiaries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text check (char_length(name) <= 100),          -- visible to owner only
  lat double precision not null check (lat between -90 and 90),   -- owner only
  lng double precision not null check (lng between -180 and 180), -- owner only
  h3_cell text not null,                                -- H3 resolution 6, validated by Edge Function save-apiary
  colony_count int check (colony_count >= 0 and colony_count <= 10000),
  created_at timestamptz default now()
);

create table public.treatments (
  id uuid primary key default gen_random_uuid(),
  apiary_id uuid not null references public.apiaries(id) on delete cascade,
  method text not null check (method in ('formic','oxalic_drip','oxalic_sublimation','thymol','lactic','brood_break','drone_brood_removal','other')),
  started_on date not null,
  ended_on date,
  check (ended_on is null or ended_on >= started_on)
);

create table public.mite_counts (
  id uuid primary key default gen_random_uuid(),
  apiary_id uuid not null references public.apiaries(id) on delete cascade,
  counted_on date not null,
  method text not null check (method in ('natural_drop','alcohol_wash','sugar_roll','treatment_drop')),
  -- natural_drop: mites/day; alcohol_wash/sugar_roll: % infestation; treatment_drop: total count
  value numeric not null check (value >= 0),
  colonies_counted int default 1 check (colonies_counted >= 1),
  colony_collapsed_or_robbed boolean default false,
  note text check (char_length(note) <= 1000),
  created_at timestamptz default now(),
  check (method not in ('alcohol_wash','sugar_roll') or value <= 100)
);

-- Autumn and winter losses. Definitions follow COLOSS.
create table public.colony_losses (
  id uuid primary key default gen_random_uuid(),
  apiary_id uuid not null references public.apiaries(id) on delete cascade,
  season text not null check (season ~ '^\d{4}/\d{4}$'),
  period text not null check (period in ('autumn','winter')),
  colonies_start int not null check (colonies_start >= 0),
  colonies_wintered_as_nucs int default 0 check (colonies_wintered_as_nucs >= 0),
  lost_dead_or_empty int not null default 0 check (lost_dead_or_empty >= 0),
  lost_queen_problems int not null default 0 check (lost_queen_problems >= 0),
  lost_natural_disaster int not null default 0 check (lost_natural_disaster >= 0),
  merged int not null default 0 check (merged >= 0),          -- NOT counted as loss
  suspected_causes text[] default '{}',
  signs text[] default '{}',
  note text check (char_length(note) <= 1000),
  reported_at timestamptz default now(),
  unique (apiary_id, season, period)
);

-- Traffic light thresholds per month and method.
-- status: green if median < green_below, red if median > red_above, otherwise orange.
create table public.thresholds (
  method text not null check (method in ('natural_drop','alcohol_wash','sugar_roll')),
  month int not null check (month between 1 and 12),
  green_below numeric not null,
  red_above numeric not null,
  primary key (method, month),
  check (red_above >= green_below)
);

-- Consent to the privacy policy, stored with timestamp.
create table public.consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  policy_version text not null,
  consented_at timestamptz not null default now(),
  primary key (user_id, policy_version)
);

-- Preliminary thresholds (CLAUDE.md).
insert into public.thresholds (method, month, green_below, red_above)
select 'natural_drop', m, 2, 5 from generate_series(6, 7) m
union all
select 'natural_drop', m, 1, 2 from generate_series(8, 9) m
union all
select meth, m, 1, 3
from unnest(array['alcohol_wash','sugar_roll']) meth, generate_series(5, 10) m;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.apiaries      enable row level security;
alter table public.treatments    enable row level security;
alter table public.mite_counts   enable row level security;
alter table public.colony_losses enable row level security;
alter table public.thresholds    enable row level security;
alter table public.consents      enable row level security;

-- Anonymous users get no table access at all.
revoke all on public.apiaries, public.treatments, public.mite_counts,
              public.colony_losses, public.consents from anon;

-- thresholds: read-only through the API.
revoke insert, update, delete, truncate on public.thresholds from anon, authenticated;

-- apiaries: position and h3_cell are written only by Edge Function save-apiary
-- (which validates h3_cell). Clients may only rename / change colony_count.
revoke insert, update on public.apiaries from authenticated;
grant update (name, colony_count) on public.apiaries to authenticated;

create policy apiaries_select on public.apiaries for select to authenticated
  using (owner_id = (select auth.uid()));
create policy apiaries_insert on public.apiaries for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy apiaries_update on public.apiaries for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy apiaries_delete on public.apiaries for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Child tables: access only if the apiary belongs to the signed-in user.
create policy treatments_owner on public.treatments for all to authenticated
  using (exists (select 1 from public.apiaries a
                 where a.id = treatments.apiary_id and a.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.apiaries a
                 where a.id = treatments.apiary_id and a.owner_id = (select auth.uid())));

create policy mite_counts_owner on public.mite_counts for all to authenticated
  using (exists (select 1 from public.apiaries a
                 where a.id = mite_counts.apiary_id and a.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.apiaries a
                 where a.id = mite_counts.apiary_id and a.owner_id = (select auth.uid())));

create policy colony_losses_owner on public.colony_losses for all to authenticated
  using (exists (select 1 from public.apiaries a
                 where a.id = colony_losses.apiary_id and a.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.apiaries a
                 where a.id = colony_losses.apiary_id and a.owner_id = (select auth.uid())));

create policy thresholds_read on public.thresholds for select to anon, authenticated using (true);

create policy consents_select on public.consents for select to authenticated
  using (user_id = (select auth.uid()));
create policy consents_insert on public.consents for insert to authenticated
  with check (user_id = (select auth.uid()));
revoke update, delete, truncate on public.consents from authenticated;

create index on public.apiaries (owner_id);
create index on public.apiaries (h3_cell);
create index on public.mite_counts (apiary_id, counted_on);
create index on public.mite_counts (counted_on);
create index on public.treatments (apiary_id);
create index on public.colony_losses (apiary_id);

-- ---------------------------------------------------------------------------
-- Public aggregate: traffic light per H3 cell
-- ---------------------------------------------------------------------------
-- Returns ONLY cells with at least MIN_REPORTERS distinct users in the window.
-- Cells below the limit are omitted entirely (the map draws them grey), so the
-- map never reveals that someone in a sparse cell participates.
-- window_days is clamped to 7..90 so a narrow window cannot isolate single reports.
-- Calculation, invoker rights, not reachable through the API (private schema).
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
    -- Counts in the window, for methods/months that have thresholds.
    -- treatment_drop is never part of the traffic light.
    select a.h3_cell, a.owner_id, m.method, m.value, m.counted_on
    from public.mite_counts m
    join public.apiaries a on a.id = m.apiary_id
    cross join params p
    where m.counted_on > as_of - p.wd
      and m.counted_on <= as_of
      and m.method in ('natural_drop', 'alcohol_wash', 'sugar_roll')
      and exists (
        select 1 from public.thresholds t
        where t.method = m.method
          and t.month = extract(month from m.counted_on)::int
      )
  ),
  cells as materialized (
    select e.h3_cell, count(distinct e.owner_id) as n, max(e.counted_on) as last_count
    from eligible e
    group by e.h3_cell
    having count(distinct e.owner_id) >= private.min_reporters()
  ),
  per_method as materialized (
    -- Computed once for all cells; only cells in "cells" are returned.
    select e.h3_cell, e.method,
           percentile_cont(0.5) within group (order by e.value) as median,
           max(e.counted_on) as last_on
    from eligible e
    group by e.h3_cell, e.method
  ),
  classified as materialized (
    -- Median compared with the thresholds of the month of the method's latest count.
    select pm.h3_cell,
           private.severity(pm.median::numeric, t.green_below, t.red_above) as severity
    from per_method pm
    join public.thresholds t
      on t.method = pm.method
     and t.month = extract(month from pm.last_on)::int
  )
  select c.h3_cell,
         case max(cl.severity) when 1 then 'green' when 2 then 'orange' else 'red' end,
         case when c.n >= 10 then '10+' when c.n >= 5 then '5+' else '3+' end,
         false,
         c.last_count
  from cells c
  join classified cl on cl.h3_cell = c.h3_cell
  group by c.h3_cell, c.n, c.last_count;
end;
$$;

-- Public entry point. Thin wrapper so the calculation can be tested for any date.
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
security definer
set search_path = ''
as $$
  select * from private.cell_status(window_days, current_date);
$$;

-- ---------------------------------------------------------------------------
-- Delete own account (cascades to apiaries, counts, treatments, losses, consents)
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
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

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.public_cell_status(int) from public, anon, authenticated;
grant execute on function public.public_cell_status(int) to anon, authenticated;

revoke execute on function public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

revoke execute on function private.min_reporters() from public, anon, authenticated;
revoke execute on function private.severity(numeric, numeric, numeric) from public, anon, authenticated;
revoke execute on function private.cell_status(int, date) from public, anon, authenticated;
