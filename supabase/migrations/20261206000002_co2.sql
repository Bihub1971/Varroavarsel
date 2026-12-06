-- CO2 counts (varroa tester with CO2) as their own method, 'co2', in % infestation like alcohol wash.
--
-- Danmarks Biavlerforening (varroa.dk, the page on the varroa tester) found that CO2 releases only about
-- 45-50 % of the mites, and that the result should at least be doubled. The raw value is always stored
-- unchanged; when a CO2 count is compared with the limits (map, timeline, statistics) it is doubled
-- (private.colour_value). The factor is also in src/lib/methods.ts (CO2_FACTOR); a test checks they agree.
-- CO2 uses the same limits as the other percentage methods in each country (rows copied below).
-- Existing counts are not changed: there was no CO2 method before this migration.

alter table public.mite_counts drop constraint mite_counts_method_check;
alter table public.mite_counts add constraint mite_counts_method_check
  check (method in ('natural_drop', 'alcohol_wash', 'sugar_roll', 'co2', 'treatment_drop'));
alter table public.mite_counts drop constraint mite_counts_check;
alter table public.mite_counts add constraint mite_counts_check
  check (method not in ('alcohol_wash', 'sugar_roll', 'co2') or value <= 100);

alter table public.thresholds drop constraint thresholds_method_check;
alter table public.thresholds add constraint thresholds_method_check
  check (method in ('natural_drop', 'alcohol_wash', 'sugar_roll', 'co2'));

insert into public.thresholds (country, method, month, green_below, red_above, week_from, week_to)
select country, 'co2', month, green_below, red_above, week_from, week_to
from public.thresholds where method = 'alcohol_wash';

create or replace function private.colour_value(method text, value numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when method = 'co2' then value * 2 else value end;
$$;

create or replace function private.due_reminders(as_of date)
 RETURNS TABLE(user_id uuid, unsubscribe_token uuid, apiary_id uuid, apiary_name text, kind text, treatment_ended date, due_on date)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
        and m.method in ('natural_drop', 'alcohol_wash', 'sugar_roll', 'co2')
        and m.counted_on between d.due_on - d.quiet_days and as_of
    );
$function$

;
