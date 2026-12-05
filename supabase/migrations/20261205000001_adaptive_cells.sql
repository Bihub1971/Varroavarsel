-- Adaptive cell sizes and voluntary visibility in sparse areas.
--
-- Rule (CLAUDE.md, privacy rule 3): a cell is shown only if at least 3 distinct reporters have counts in it.
-- Where a resolution 6 cell (~6 km) has fewer, its counts are pooled in the parent cell at resolution 5
-- (~16 km), and what is still left over in the parent at resolution 4 (~45 km). Every count is used in at most
-- one shown cell (the smallest that meets the rule), so a large cell never contains counts from a smaller cell
-- that is also shown, and nothing can be derived by subtracting one from the other.
--
-- Exception, mite pressure only (now and timeline, never the loss map): a pooled cell at resolution 4 with
-- fewer than 3 reporters is shown if EVERY apiary with counts in it has opted in (apiaries.show_sparse).
-- Consent never applies at resolution 5 or 6. Off by default, can be withdrawn at any time, and the database
-- records when it was given.
--
-- Supabase Postgres has no H3 extension, so the parent of a cell is computed from the index bits:
-- resolution in bits 52-55, one 3-bit digit per resolution below that, unused digits are 7.

create or replace function private.h3_parent(cell text, res int)
returns text
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  idx bigint;
  cur int;
begin
  if cell !~ '^[0-9a-f]{15,16}$' or res < 0 or res > 15 then
    return null;
  end if;
  idx := ('x' || lpad(cell, 16, '0'))::bit(64)::bigint;
  cur := ((idx >> 52) & 15)::int;
  if res > cur then
    return null;
  end if;
  idx := (idx & ~(15::bigint << 52)) | (res::bigint << 52);   -- new resolution
  idx := idx | ((1::bigint << (3 * (15 - res))) - 1);         -- digits below it: 7
  return to_hex(idx);
end;
$$;

revoke execute on function private.h3_parent(text, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Voluntary visibility, per apiary.
-- ---------------------------------------------------------------------------------------------------------
alter table public.apiaries
  add column show_sparse boolean not null default false,
  add column show_sparse_consented_at timestamptz;

grant update (name, colony_count, management, show_sparse) on public.apiaries to authenticated;

-- The time of consent is set by the database, never by the client; withdrawing clears it.
create or replace function private.apiaries_show_sparse_consent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.show_sparse then
    if tg_op = 'INSERT' or not old.show_sparse then
      new.show_sparse_consented_at := now();
    else
      new.show_sparse_consented_at := old.show_sparse_consented_at;
    end if;
  else
    new.show_sparse_consented_at := null;
  end if;
  return new;
end;
$$;

revoke execute on function private.apiaries_show_sparse_consent() from public, anon, authenticated;

create trigger apiaries_show_sparse_consent
  before insert or update of show_sparse, show_sparse_consented_at on public.apiaries
  for each row execute function private.apiaries_show_sparse_consent();

-- ---------------------------------------------------------------------------------------------------------
-- Assignment of reporting apiaries to the cell they are shown in.
--   input: one row per apiary that has data in the period (owner, cell at res 6, consent)
--   output: apiary -> shown cell (res 6, 5 or 4), reporters in that cell, and whether it is shown only by
--           consent. Apiaries without a shown cell are not returned.
-- ---------------------------------------------------------------------------------------------------------
create or replace function private.assign_cells(apiaries jsonb, allow_consent boolean)
returns table (apiary_id uuid, cell text, reporters int, by_consent boolean)
language sql
stable
set search_path = ''
as $$
  with a as materialized (
    select (x ->> 'apiary_id')::uuid as apiary_id,
           (x ->> 'owner_id')::uuid as owner_id,
           x ->> 'h3_cell' as c6,
           private.h3_parent(x ->> 'h3_cell', 5) as c5,
           private.h3_parent(x ->> 'h3_cell', 4) as c4,
           coalesce((x ->> 'show_sparse')::boolean, false) as consent
    from jsonb_array_elements(apiaries) x
  ),
  shown6 as materialized (
    select a.c6 as cell, count(distinct a.owner_id)::int as n
    from a group by a.c6
    having count(distinct a.owner_id) >= private.min_reporters()
  ),
  rest5 as materialized (
    select a.* from a where a.c6 not in (select s.cell from shown6 s)
  ),
  shown5 as materialized (
    select r.c5 as cell, count(distinct r.owner_id)::int as n
    from rest5 r group by r.c5
    having count(distinct r.owner_id) >= private.min_reporters()
  ),
  rest4 as materialized (
    select r.* from rest5 r where r.c5 not in (select s.cell from shown5 s)
  ),
  shown4 as materialized (
    select r.c4 as cell, count(distinct r.owner_id)::int as n,
           count(distinct r.owner_id) < private.min_reporters() as by_consent
    from rest4 r group by r.c4
    having count(distinct r.owner_id) >= private.min_reporters()
        or (allow_consent and bool_and(r.consent))
  )
  select a.apiary_id, s.cell, s.n, false from a join shown6 s on s.cell = a.c6
  union all
  select r.apiary_id, s.cell, s.n, false from rest5 r join shown5 s on s.cell = r.c5
  union all
  select r.apiary_id, s.cell, s.n, s.by_consent from rest4 r join shown4 s on s.cell = r.c4;
$$;

revoke execute on function private.assign_cells(jsonb, boolean) from public, anon, authenticated;

create or replace function private.reporters_label(n int, by_consent boolean)
returns text
language sql
stable
set search_path = ''
as $$
  select case when by_consent and n < private.min_reporters() then 'few'
              when n >= 10 then '10+' when n >= 5 then '5+' else '3+' end;
$$;

revoke execute on function private.reporters_label(int, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Mite pressure (now and, through cell_status_history, the timeline).
-- reporters: '3+', '5+', '10+', or 'few' for a resolution 4 cell shown only because everyone opted in.
-- ---------------------------------------------------------------------------------------------------------
create or replace function private.cell_status(window_days int, as_of date)
returns table (h3_cell text, status text, reporters text, reinvasion_flag boolean, updated_at date)
language plpgsql
stable
set search_path = ''
set plan_cache_mode = 'force_custom_plan'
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
    select a.id as apiary_id, a.h3_cell as c6, a.country, a.owner_id, a.show_sparse,
           m.method, m.value, m.counted_on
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
  assigned as materialized (
    -- MIN_REPORTERS counts distinct users in the shown cell, regardless of country.
    select x.apiary_id, x.cell, x.reporters, x.by_consent
    from private.assign_cells(
      (select coalesce(jsonb_agg(distinct jsonb_build_object(
         'apiary_id', e.apiary_id, 'owner_id', e.owner_id, 'h3_cell', e.c6, 'show_sparse', e.show_sparse)), '[]')
       from eligible e),
      true) x
  ),
  counted as materialized (
    select s.cell, e.country, e.method, e.value, e.counted_on
    from eligible e join assigned s on s.apiary_id = e.apiary_id
  ),
  cells as materialized (
    select distinct s.cell, s.reporters, s.by_consent from assigned s
  ),
  per_method as materialized (
    -- Median per shown cell, country and method.
    select r.cell, r.country, r.method,
           percentile_cont(0.5) within group (order by r.value) as median,
           max(r.counted_on) as last_on
    from counted r
    group by r.cell, r.country, r.method
  ),
  classified as materialized (
    -- Median compared with the country's thresholds for the month of the latest count.
    select pm.cell,
           private.severity(pm.median::numeric, t.green_below, t.red_above) as severity
    from per_method pm
    join public.thresholds t
      on t.country = pm.country
     and t.method = pm.method
     and t.month = extract(month from pm.last_on)::int
  ),
  reinvasion as materialized (
    -- Flagged apiaries of at least 2 different beekeepers among those assigned to the cell.
    select s.cell
    from private.apiary_reinvasion(window_days, as_of) r
    join assigned s on s.apiary_id = r.apiary_id
    join public.apiaries a on a.id = r.apiary_id
    group by s.cell
    having count(distinct a.owner_id) >= 2
  )
  select c.cell,
         -- Worst status across methods (and countries).
         case max(cl.severity) when 1 then 'green' when 2 then 'orange' else 'red' end,
         private.reporters_label(c.reporters, c.by_consent),
         exists (select 1 from reinvasion r where r.cell = c.cell),
         (select max(r.counted_on) from counted r where r.cell = c.cell)
  from cells c
  join classified cl on cl.cell = c.cell
  group by c.cell, c.reporters, c.by_consent;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Loss map: same cell sizes, but always at least 3 reporters (no consent exception).
-- ---------------------------------------------------------------------------------------------------------
create or replace function private.cell_losses(season text, period text, as_of date)
returns table (h3_cell text, status text, loss_pct numeric, reporters text, varroa_share_pct integer)
language plpgsql
stable
set search_path = ''
set plan_cache_mode = 'force_custom_plan'
as $$
#variable_conflict use_column
declare
  w record;
begin
  select * into w from private.loss_window(cell_losses.season, cell_losses.period);
  if w.published is null or as_of < w.published then
    return;
  end if;

  return query
  with reports as materialized (
    select a.id as apiary_id, a.h3_cell as c6, a.country, a.owner_id, l.colonies_start,
           l.lost_dead_or_empty + l.lost_queen_problems + l.lost_natural_disaster as lost,
           'varroa_virus' = any (l.suspected_causes) as varroa
    from public.colony_losses l
    join public.apiaries a on a.id = l.apiary_id
    where l.season = cell_losses.season and l.period = cell_losses.period
  ),
  assigned as materialized (
    select x.apiary_id, x.cell, x.reporters
    from private.assign_cells(
      (select coalesce(jsonb_agg(distinct jsonb_build_object(
         'apiary_id', r.apiary_id, 'owner_id', r.owner_id, 'h3_cell', r.c6)), '[]')
       from reports r),
      false) x
  ),
  cells as materialized (
    select s.cell, s.reporters,
           100.0 * sum(r.lost) / nullif(sum(r.colonies_start), 0) as pct,
           100.0 * count(*) filter (where r.varroa) / count(*) as varroa_pct,
           -- thresholds of the country with most reported colonies in the cell
           (array_agg(r.country order by r.colonies_start desc))[1] as country
    from reports r
    join assigned s on s.apiary_id = r.apiary_id
    group by s.cell, s.reporters
  )
  select c.cell,
         case private.severity(c.pct, t.green_below, t.red_above)
           when 1 then 'green' when 2 then 'orange' else 'red' end,
         round(c.pct, 1),
         private.reporters_label(c.reporters, false),
         (round(c.varroa_pct / 10) * 10)::int
  from cells c
  join public.loss_thresholds t on t.country = c.country;
end;
$$;
