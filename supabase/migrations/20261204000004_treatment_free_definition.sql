-- Definition of treatment-free: no treatment with organic acids, thymol or other varroa agents in the last
-- 12 months, whatever the treatment was meant for. Biotechnical measures (brood break, drone brood removal)
-- are not treatments. An apiary marked treatment-free that has such a treatment within the 12 months before
-- a count (or before the end of a loss period) counts as treated in the national statistics for that period.

create or replace function private.treated_within_year(apiary uuid, on_date date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.treatments t
    where t.apiary_id = apiary
      and t.method not in ('brood_break', 'drone_brood_removal')
      and t.started_on <= on_date
      and coalesce(t.ended_on, t.started_on) > (on_date - interval '12 months')::date
  );
$$;

revoke execute on function private.treated_within_year(uuid, date) from public, anon, authenticated;

-- Management that applies on a date: 'treatment_free' only when marked so and not treated in the 12 months before.
create or replace function private.effective_management(apiary uuid, marked public.apiary_management, on_date date)
returns public.apiary_management
language sql
stable
set search_path = ''
as $$
  select case
    when marked = 'treatment_free' and not private.treated_within_year(apiary, on_date) then 'treatment_free'
    else 'treated'
  end::public.apiary_management;
$$;

revoke execute on function private.effective_management(uuid, public.apiary_management, date) from public, anon, authenticated;

create or replace function private.management_counts(season_year int, as_of date)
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
    select a.country, mo.first_day as month, c.method,
           private.effective_management(a.id, a.management, c.counted_on) as management,
           a.owner_id, c.value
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

create or replace function private.management_losses(season text, period text, as_of date)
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
  with reports as (
    -- Management at the end of the reporting period (treatments in the 12 months before it count).
    select a.country, private.effective_management(a.id, a.management, w.closes) as management, a.owner_id,
           l.colonies_start, l.lost_dead_or_empty + l.lost_queen_problems + l.lost_natural_disaster as lost
    from public.colony_losses l
    join public.apiaries a on a.id = l.apiary_id
    where l.season = management_losses.season and l.period = management_losses.period
  ),
  groups as (
    select r.country, r.management,
           count(distinct r.owner_id) as n,
           100.0 * sum(r.lost) / nullif(sum(r.colonies_start), 0) as pct
    from reports r
    group by r.country, r.management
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
