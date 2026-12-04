-- Feedback from signed-in users (form on Min side).
--
-- Users can only insert their own feedback; nobody can read it through the API (no select grant, no select
-- policy), only service_role (Edge Function notify-feedback, which e-mails it to the contact address).
-- At most 5 per user in any 24 hours (trigger, hint 'feedback_rate_limit'). Deleted with the account.

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text check (category in ('suggestion', 'bug', 'privacy', 'other')),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  created_at timestamptz not null default now(),
  notified_at timestamptz            -- set by notify-feedback when the e-mail was accepted
);

create index on public.feedback (user_id, created_at);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant insert (user_id, category, message) on public.feedback to authenticated;

create policy feedback_insert on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Rate limit: 5 per user in the last 24 hours. Security definer so it can count rows the user cannot read;
-- the advisory lock serialises concurrent inserts of the same user.
create or replace function private.feedback_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || new.user_id::text, 0));
  if (select count(*) from public.feedback f
      where f.user_id = new.user_id and f.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'too much feedback in the last 24 hours'
      using errcode = 'check_violation', hint = 'feedback_rate_limit';
  end if;
  new.created_at := now();   -- never chosen by the client
  new.notified_at := null;
  return new;
end;
$$;

revoke execute on function private.feedback_rate_limit() from public, anon, authenticated;

create trigger feedback_rate_limit
  before insert on public.feedback
  for each row execute function private.feedback_rate_limit();
