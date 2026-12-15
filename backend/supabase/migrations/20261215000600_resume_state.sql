-- Data Atlas backend, migration 5: "continue where I left off" (WS-K).
--
-- One row per lesson or problem the learner opened: how far they got and the answers they gave, so a login on another device
-- restores the exact spot. It is plain per-user memory (no admin data, nothing a friend can read). Progress itself still goes
-- through progress_events; this table only keeps the *position*, which has no place in the event log.

create table public.resume_state (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  ref_kind text not null check (ref_kind in ('lesson', 'problem')),
  ref_id text not null check (ref_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 8000),
  updated_at timestamptz not null default now(),
  primary key (user_id, ref_kind, ref_id)
);
create index resume_state_recent_idx on public.resume_state (user_id, updated_at desc);
create trigger resume_state_updated_at before update on public.resume_state
  for each row execute function private.set_updated_at();

-- A user keeps at most 800 positions (the course has about 250 lessons; the rest is room for problems).
create or replace function private.resume_state_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- BEFORE INSERT also fires for the insert half of an upsert, so a position that already exists never counts against the limit
  if not exists (select 1 from public.resume_state r where r.user_id = new.user_id and r.ref_kind = new.ref_kind and r.ref_id = new.ref_id)
     and (select count(*) from public.resume_state r where r.user_id = new.user_id) >= 800 then
    raise exception 'resume_state_full' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger resume_state_limit before insert on public.resume_state
  for each row execute function private.resume_state_limit();

alter table public.resume_state enable row level security;
revoke all on public.resume_state from anon, authenticated;
create policy resume_state_own on public.resume_state for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, delete on public.resume_state to authenticated;
grant insert (ref_kind, ref_id, state) on public.resume_state to authenticated;
grant update (state) on public.resume_state to authenticated;

-- The one write path: insert or replace the position of one lesson or problem.
create or replace function public.save_resume(p_kind text, p_ref text, p_state jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.resume_state (ref_kind, ref_id, state) values (p_kind, p_ref, coalesce(p_state, '{}'::jsonb))
  on conflict (user_id, ref_kind, ref_id) do update set state = excluded.state
$$;
revoke all on function public.save_resume(text, text, jsonb) from public, anon;
grant execute on function public.save_resume(text, text, jsonb) to authenticated;
revoke all on function private.resume_state_limit() from public, anon;
