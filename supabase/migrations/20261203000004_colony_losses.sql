-- Phase 2A: autumn and winter colony losses (COLOSS definitions).
--
-- colony_losses (table + RLS) exists since the first migration. This adds validation, the
-- reporting windows, loss thresholds per country and the public loss map aggregate.
--
-- Season '2026/2027':
--   autumn: reporting 2026-10-01..2026-12-31, published from 2027-01-01
--   winter: reporting 2027-03-01..2027-05-31, published from 2027-06-01

-- ---------------------------------------------------------------------------
-- "Today" in Norwegian time. Tests (direct postgres connections only) may override it with
-- the setting varroavarsel.today; API requests run as the authenticator role and cannot.
-- ---------------------------------------------------------------------------
create or replace function private.today()
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  override text;
begin
  if session_user = 'postgres' then
    override := nullif(current_setting('varroavarsel.today', true), '');
    if override is not null then
      return override::date;
    end if;
  end if;
  return (now() at time zone 'Europe/Oslo')::date;
end;
$$;

revoke execute on function private.today() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Reporting window and publication date per season/period
-- ---------------------------------------------------------------------------
create or replace function private.loss_window(season text, period text)
returns table (opens date, closes date, published date)
language sql
immutable
set search_path = ''
as $$
  select
    case period when 'autumn' then make_date(y, 10, 1) else make_date(y + 1, 3, 1) end,
    case period when 'autumn' then make_date(y, 12, 31) else make_date(y + 1, 5, 31) end,
    case period when 'autumn' then make_date(y + 1, 1, 1) else make_date(y + 1, 6, 1) end
  from (select split_part(season, '/', 1)::int as y) s
  where season ~ '^\d{4}/\d{4}$' and period in ('autumn', 'winter');
$$;

revoke execute on function private.loss_window(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Validation
-- ---------------------------------------------------------------------------
alter table public.colony_losses
  add constraint colony_losses_season_years_check
    check (split_part(season, '/', 2)::int = split_part(season, '/', 1)::int + 1),
  add constraint colony_losses_start_positive_check
    check (colonies_start > 0 and colonies_start <= 10000),
  add constraint colony_losses_counts_check
    check (lost_dead_or_empty + lost_queen_problems + lost_natural_disaster + merged <= colonies_start),
  add constraint colony_losses_nucs_check
    check (colonies_wintered_as_nucs <= colonies_start),
  add constraint colony_losses_causes_check
    check (suspected_causes <@ array['varroa_virus','starvation','nosema','queen','robbing','weather','unknown','other']::text[]),
  add constraint colony_losses_signs_check
    check (signs <@ array['dead_bees_head_in_cells','empty_hive_few_bees','deformed_wings','dysentery','mites_on_bottom','stores_left']::text[]);

-- Reports can only be created or changed while the reporting window is open ("locked after the deadline").
-- Deleting stays possible so users can always remove their own data (and account deletion cascades).
-- Security definer: it runs as the reporting user, who has no EXECUTE on the private helpers.
create or replace function private.colony_losses_window_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
begin
  select * into w from private.loss_window(new.season, new.period);
  if w.opens is null or private.today() not between w.opens and w.closes then
    raise exception 'reporting period closed for % %', new.season, new.period
      using errcode = 'P0001', hint = 'loss_period_closed';
  end if;
  if tg_op = 'UPDATE' and (old.season <> new.season or old.period <> new.period) then
    select * into w from private.loss_window(old.season, old.period);
    if private.today() not between w.opens and w.closes then
      raise exception 'reporting period closed for % %', old.season, old.period
        using errcode = 'P0001', hint = 'loss_period_closed';
    end if;
  end if;
  new.reported_at := now();
  return new;
end;
$$;

revoke execute on function private.colony_losses_window_guard() from public, anon, authenticated;

create trigger colony_losses_window_guard
  before insert or update on public.colony_losses
  for each row execute function private.colony_losses_window_guard();

create index if not exists colony_losses_season_period_idx on public.colony_losses (season, period);

-- ---------------------------------------------------------------------------
-- Loss thresholds per country (preliminary): green < 10 %, red > 20 %, otherwise orange
-- ---------------------------------------------------------------------------
create table public.loss_thresholds (
  country text primary key check (country in ('NO', 'DK')),
  green_below numeric not null,
  red_above numeric not null,
  check (red_above >= green_below)
);

insert into public.loss_thresholds (country, green_below, red_above) values ('NO', 10, 20);

alter table public.loss_thresholds enable row level security;
revoke insert, update, delete, truncate on public.loss_thresholds from anon, authenticated;
create policy loss_thresholds_read on public.loss_thresholds for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- Loss map aggregate
-- ---------------------------------------------------------------------------
-- Per cell: loss % over all reported colonies, reporters as 3+/5+/10+, and the share of reports
-- with suspected varroa/virus (rounded to 10 % so small cells do not reveal exact counts).
-- Cells with fewer than MIN_REPORTERS distinct users are omitted. Nothing is returned before the
-- reporting period has ended (as_of < published).
create or replace function private.cell_losses(season text, period text, as_of date)
returns table (
  h3_cell text,
  status text,
  loss_pct numeric,
  reporters text,
  varroa_share_pct int
)
language plpgsql
stable
set search_path = ''
set plan_cache_mode = force_custom_plan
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
    select a.h3_cell, a.country, a.owner_id, l.colonies_start,
           l.lost_dead_or_empty + l.lost_queen_problems + l.lost_natural_disaster as lost,
           'varroa_virus' = any (l.suspected_causes) as varroa
    from public.colony_losses l
    join public.apiaries a on a.id = l.apiary_id
    where l.season = cell_losses.season and l.period = cell_losses.period
  ),
  cells as materialized (
    select r.h3_cell,
           count(distinct r.owner_id) as n,
           100.0 * sum(r.lost) / nullif(sum(r.colonies_start), 0) as pct,
           100.0 * count(*) filter (where r.varroa) / count(*) as varroa_pct,
           -- thresholds of the country with most reported colonies in the cell
           (array_agg(r.country order by r.colonies_start desc))[1] as country
    from reports r
    group by r.h3_cell
    having count(distinct r.owner_id) >= private.min_reporters()
  )
  select c.h3_cell,
         case private.severity(c.pct, t.green_below, t.red_above)
           when 1 then 'green' when 2 then 'orange' else 'red' end,
         round(c.pct, 1),
         case when c.n >= 10 then '10+' when c.n >= 5 then '5+' else '3+' end,
         (round(c.varroa_pct / 10) * 10)::int
  from cells c
  join public.loss_thresholds t on t.country = c.country;
end;
$$;

revoke execute on function private.cell_losses(text, text, date) from public, anon, authenticated;

-- Today only (callers cannot choose as_of).
create or replace function private.current_cell_losses(season text, period text)
returns table (
  h3_cell text,
  status text,
  loss_pct numeric,
  reporters text,
  varroa_share_pct int
)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.cell_losses(season, period, private.today());
$$;

revoke execute on function private.current_cell_losses(text, text) from public, anon, authenticated;
grant execute on function private.current_cell_losses(text, text) to anon, authenticated;

create or replace function public.public_cell_losses(season text, period text)
returns table (
  h3_cell text,
  status text,             -- green / orange / red
  loss_pct numeric,        -- lost colonies / colonies at start, all reports in the cell
  reporters text,          -- '3+', '5+' or '10+'
  varroa_share_pct int     -- share of reports with suspected varroa/virus, rounded to 10 %
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.current_cell_losses(season, period);
$$;

revoke execute on function public.public_cell_losses(text, text) from public, anon, authenticated;
grant execute on function public.public_cell_losses(text, text) to anon, authenticated;
