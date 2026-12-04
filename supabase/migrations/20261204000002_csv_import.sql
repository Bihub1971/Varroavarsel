-- CSV import of mite counts and treatments (page «Importer tellinger»).
--
-- The browser parses and merges the file; public.import_counts saves the result in one transaction.
-- It is SECURITY INVOKER: it runs as the calling user, so the existing RLS policies decide what may be
-- read and written (counts and treatments only for the user's own apiaries). Rows that already exist
-- (same apiary, date and method / same apiary, treatment and start date) are skipped and reported.

-- Product name of a treatment (e.g. a brand), owner-only like the rest of the table.
alter table public.treatments
  add column product text check (char_length(product) <= 100);

create or replace function public.import_counts(payload jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  c jsonb;
  tr jsonb;
  inserted_counts int := 0;
  inserted_treatments int := 0;
  skipped_counts jsonb := '[]'::jsonb;
  skipped_treatments jsonb := '[]'::jsonb;
  apiary uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;
  if jsonb_typeof(payload->'counts') is distinct from 'array'
     or jsonb_typeof(payload->'treatments') is distinct from 'array' then
    raise exception 'payload must have arrays counts and treatments' using errcode = '22023';
  end if;
  if jsonb_array_length(payload->'counts') + jsonb_array_length(payload->'treatments') > 10000 then
    raise exception 'too many rows' using errcode = '22023';
  end if;

  -- Serialise imports per apiary, so two parallel imports cannot both pass the duplicate check.
  for apiary in
    select distinct (x->>'apiary_id')::uuid
    from jsonb_array_elements(payload->'counts' || payload->'treatments') x
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('import:' || apiary::text));
  end loop;

  for c in select * from jsonb_array_elements(payload->'counts') loop
    if exists (
      select 1 from public.mite_counts m
      where m.apiary_id = (c->>'apiary_id')::uuid
        and m.counted_on = (c->>'counted_on')::date
        and m.method = c->>'method'
    ) then
      skipped_counts := skipped_counts || jsonb_build_array(c - 'value' - 'colonies_counted');
    else
      -- RLS rejects apiaries of other users (the whole import is rolled back).
      insert into public.mite_counts (apiary_id, counted_on, method, value, colonies_counted)
      values ((c->>'apiary_id')::uuid, (c->>'counted_on')::date, c->>'method',
              (c->>'value')::numeric, coalesce((c->>'colonies_counted')::int, 1));
      inserted_counts := inserted_counts + 1;
    end if;
  end loop;

  for tr in select * from jsonb_array_elements(payload->'treatments') loop
    if exists (
      select 1 from public.treatments t
      where t.apiary_id = (tr->>'apiary_id')::uuid
        and t.method = tr->>'method'
        and t.started_on = (tr->>'started_on')::date
    ) then
      skipped_treatments := skipped_treatments || jsonb_build_array(tr - 'product' - 'ended_on');
    else
      insert into public.treatments (apiary_id, method, product, started_on, ended_on)
      values ((tr->>'apiary_id')::uuid, tr->>'method', nullif(tr->>'product', ''),
              (tr->>'started_on')::date, (tr->>'ended_on')::date);
      inserted_treatments := inserted_treatments + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'inserted_counts', inserted_counts,
    'skipped_counts', skipped_counts,
    'inserted_treatments', inserted_treatments,
    'skipped_treatments', skipped_treatments
  );
end;
$$;

revoke execute on function public.import_counts(jsonb) from public, anon, authenticated;
grant execute on function public.import_counts(jsonb) to authenticated;
