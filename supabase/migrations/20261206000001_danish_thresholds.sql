-- Danish thresholds, thresholds limited to ISO weeks, and "no moderate band" when both limits are equal.
--
-- Source for Denmark: Danmarks Biavlerforening, «Varroa – den bæredygtige strategi», 2026, p. 15–16
-- (varroa.dk/varroa-viden/vejledninger/moniteringsmetoder/).
--
-- Natural drop (mites/day), only in ISO weeks 24-26 ("around week 25"):
--   low below 2, moderate 2 up to and including 8, high above 8.
--   The source says «under 2» and «3–8»; values from 2 up to 3 are not covered there and count as moderate.
--   Week 26 can reach into July (e.g. 1-4 July 2027), so there is a row for June and one for July, both
--   limited to weeks 24-26. Other weeks: no Danish threshold, no colour.
-- Percentage methods (alcohol wash, sugar roll; CO2 in the next migration): «Skadetærskel ved biprøver:
--   3 mider pr. 100 bier = 3 %». Below 3 % low, 3 % or more high; Denmark has no moderate band for these.
--   Months: May-October, as the Norwegian percentage limits; Varroavarsel's choice until varroa.dk confirms
--   them (decided 2026-12-06; comment updated after this migration was applied, no SQL change).
-- The old Kirchhain table (grams of bees, July-September) is marked historical by varroa.dk and is not used.
-- Danish loss limits: not set; Danish cells are not shown on the loss map until they are (comes later).
--
-- Norwegian thresholds are unchanged (no Norwegian row has equal limits or ISO weeks).

alter table public.thresholds
  add column week_from int,
  add column week_to int,
  add constraint thresholds_weeks_check check (
    (week_from is null) = (week_to is null)
    and (week_from is null or (week_from between 1 and 53 and week_to between week_from and 53))
  );

comment on column public.thresholds.week_from is
  'Optional: the threshold applies only to counts in ISO weeks week_from..week_to of the month. Null = whole month.';

-- Equal limits: no moderate band. Below the limit low, the limit or more high.
-- (Unequal limits as before: below green low, above red high, otherwise moderate.)
create or replace function private.severity(value numeric, green_below numeric, red_above numeric)
returns int
language sql
immutable
set search_path = ''
as $$
  select case
    when value < green_below then 1
    when value > red_above or green_below = red_above then 3
    else 2
  end
$$;

-- The threshold that applies to a count: country, method, month and (if the row has one) ISO week.
create or replace function private.threshold_for(country text, method text, day date)
returns setof public.thresholds
language sql
stable
set search_path = ''
as $$
  select t.* from public.thresholds t
  where t.country = threshold_for.country
    and t.method = threshold_for.method
    and t.month = extract(month from threshold_for.day)::int
    and (t.week_from is null or extract(week from threshold_for.day)::int between t.week_from and t.week_to);
$$;

revoke execute on function private.threshold_for(text, text, date) from public, anon, authenticated;

-- The value compared with the limits. The raw value is always stored unchanged; CO2 counts are adjusted in
-- the next migration.
create or replace function private.colour_value(method text, value numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select value;
$$;

revoke execute on function private.colour_value(text, numeric) from public, anon, authenticated;

insert into public.thresholds (country, method, month, green_below, red_above, week_from, week_to) values
  ('DK', 'natural_drop', 6, 2, 8, 24, 26),
  ('DK', 'natural_drop', 7, 2, 8, 24, 26);

insert into public.thresholds (country, method, month, green_below, red_above)
select 'DK', meth, m, 3, 3
from unnest(array['alcohol_wash', 'sugar_roll']) meth, generate_series(5, 10) m;

-- ---------------------------------------------------------------------------------------------------------
-- Users of the thresholds: now through private.threshold_for (weeks) and private.colour_value.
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
    -- Counts in the window that have a threshold in the apiary's country for their date (method, month and,
    -- if the threshold has one, ISO week). treatment_drop never has thresholds, so it is never in the light.
    -- The value is the one compared with the limits (private.colour_value).
    select a.id as apiary_id, a.h3_cell as c6, a.country, a.owner_id, a.show_sparse,
           m.method, private.colour_value(m.method, m.value) as value, m.counted_on
    from public.mite_counts m
    join public.apiaries a on a.id = m.apiary_id
    cross join params p
    where m.counted_on > as_of - p.wd
      and m.counted_on <= as_of
      and exists (select 1 from private.threshold_for(a.country, m.method, m.counted_on))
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
    -- Median compared with the country's thresholds for the date of the latest count.
    select pm.cell,
           private.severity(pm.median::numeric, t.green_below, t.red_above) as severity
    from per_method pm
    cross join lateral private.threshold_for(pm.country, pm.method, pm.last_on) t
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
  -- The green limit for the date of the latest count (in Denmark only in weeks 24-26).
  cross join lateral private.threshold_for(a.country, 'natural_drop', l.counted_on) th
  where f.first_rank = 1
    and f.n >= 2
    and l.counted_on > as_of - least(greatest(coalesce(window_days, 28), 7), 90)
    and l.value >= 2 * f.value
    and l.value > th.green_below;
$$;

create or replace function private.management_counts(season_year int, as_of date)
returns table (country text, month date, method text, treated_median numeric, treatment_free_median numeric)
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
           a.owner_id, private.colour_value(c.method, c.value) as value
    from months mo
    join public.mite_counts c
      on c.counted_on >= mo.first_day and c.counted_on < (mo.first_day + interval '1 month')::date
    join public.apiaries a on a.id = c.apiary_id
    where exists (select 1 from private.threshold_for(a.country, c.method, c.counted_on))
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
