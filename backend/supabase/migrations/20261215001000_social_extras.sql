-- Data Atlas backend, migration 7 (WS-N, social layer): a server clock for races, locked results, the weekly challenge.
--
--   1. Challenge entries: `started_at` (race "ready" time) and `finished_at` are set by the server and cannot be rewritten, and a
--      finished entry is final. Both players of a race read the same timestamps, so a race has one shared start without trusting
--      a phone clock. Entries a player wrote while joining stay as they are.
--   2. public.server_now(): lets a client measure the offset between its clock and the server's (for the race countdown).
--   3. public.ensure_weekly_challenge(problem): the first member to open the weekly challenge page of a week creates it, and every
--      member after that gets the same row. There is no admin and no admin screen: the problem is picked by the client from the
--      group's most common weak spot (see site/src/features/social/lib/weekly.ts).

create or replace function private.entry_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'finished' then
    raise exception 'entry_finished' using errcode = 'P0001';
  end if;
  -- "ready" is set once, with the server's clock
  if old.started_at is not null then
    new.started_at := old.started_at;
  elsif new.started_at is not null then
    new.started_at := clock_timestamp();
  end if;
  if new.status = 'finished' then
    new.finished_at := clock_timestamp();
  else
    new.finished_at := old.finished_at;
  end if;
  return new;
end $$;

create or replace function public.server_now() returns timestamptz
language sql stable set search_path = '' as $$ select clock_timestamp() $$;

-- The Israeli week starts on Sunday; `week_start` of a weekly challenge is that Sunday.
create or replace function private.current_week_start() returns date
language sql stable set search_path = '' as $$
  select (d - extract(dow from d)::int)
  from (select (now() at time zone 'Asia/Jerusalem')::date as d) x
$$;

create or replace function public.ensure_weekly_challenge(p_problem text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_week date := private.current_week_start();
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select c.id into v_id from public.challenges c where c.kind = 'weekly' and c.week_start = v_week;
  if v_id is not null then return v_id; end if;
  if p_problem is null or p_problem !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$' then
    raise exception 'invalid_problem' using errcode = '22023';
  end if;
  insert into public.challenges (kind, problem_id, created_by, title, week_start)
  values ('weekly', p_problem, v_uid, 'אתגר השבוע', v_week)
  on conflict (week_start) where kind = 'weekly' do nothing;
  select c.id into v_id from public.challenges c where c.kind = 'weekly' and c.week_start = v_week;
  return v_id;
end $$;

revoke all on function private.entry_before_update(), private.current_week_start() from public, anon;
revoke all on function public.server_now(), public.ensure_weekly_challenge(text) from public, anon;
grant execute on function public.server_now(), public.ensure_weekly_challenge(text) to authenticated;
