-- Data Atlas backend, migration 3: kudos, challenges, discussion + chat, bookmarks, notes, shared goals.
-- Everything social is friends-only and enforced by RLS (see backend/SCHEMA.md for the visibility matrix).

-- Kudos ------------------------------------------------------------------------------------------
create table public.kudos (
  id bigint generated always as identity primary key,
  feed_id bigint not null references public.activity_feed (id) on delete cascade,
  from_user uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint kudos_not_self check (from_user <> to_user),
  constraint kudos_once unique (feed_id, from_user)
);
create index kudos_to_user_idx on public.kudos (to_user, created_at desc);
create index kudos_from_user_idx on public.kudos (from_user);

create or replace function private.kudos_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(new.to_user, 'kudos', new.from_user, jsonb_build_object('feed_id', new.feed_id));
  return new;
end $$;
create trigger kudos_after_insert after insert on public.kudos for each row execute function private.kudos_after_insert();

-- Challenges -------------------------------------------------------------------------------------
create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('send', 'race', 'weekly')),
  problem_id text not null check (problem_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
  created_by uuid references public.profiles (id) on delete set null,
  title text check (title is null or char_length(title) <= 80),
  status text not null default 'open' check (status in ('open', 'finished', 'cancelled')),
  week_start date,
  time_limit_s integer check (time_limit_s is null or time_limit_s between 30 and 7200),
  started_at timestamptz,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint challenges_weekly_has_week check ((kind = 'weekly') = (week_start is not null))
);
create unique index challenges_weekly_key on public.challenges (week_start) where kind = 'weekly';
create index challenges_created_by_idx on public.challenges (created_by);

create table public.challenge_entries (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'accepted', 'declined', 'finished')),
  attempts integer not null default 0 check (attempts between 0 and 10000),
  passed boolean not null default false,
  solve_ms integer check (solve_ms is null or solve_ms >= 0),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index challenge_entries_user_idx on public.challenge_entries (user_id);

create table public.challenge_solutions (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  code text not null check (char_length(code) between 1 and 20000),
  lang text check (lang in ('sql', 'python')),
  submitted_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index challenge_solutions_user_idx on public.challenge_solutions (user_id);

create or replace function private.in_challenge(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.challenge_entries e where e.challenge_id = cid and e.user_id = (select auth.uid()))
$$;

create or replace function private.challenge_kind(cid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select c.kind from public.challenges c where c.id = cid
$$;

-- Solutions open side by side only after BOTH the viewer and the author finished.
create or replace function private.can_see_solution(cid uuid, owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.challenge_entries e where e.challenge_id = cid and e.user_id = (select auth.uid()) and e.status = 'finished')
    and exists (select 1 from public.challenge_entries e where e.challenge_id = cid and e.user_id = owner and e.status = 'finished')
    and (private.challenge_kind(cid) <> 'weekly' or private.can_view(owner, 2))
$$;

create or replace function private.entry_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_by uuid;
  v_kind text;
begin
  select c.created_by, c.kind into v_by, v_kind from public.challenges c where c.id = new.challenge_id;
  if new.status = 'invited' and v_kind <> 'weekly' then
    perform private.notify(new.user_id, 'challenge', v_by, jsonb_build_object('challenge_id', new.challenge_id));
  end if;
  return new;
end $$;
create trigger challenge_entries_after_insert after insert on public.challenge_entries
  for each row execute function private.entry_after_insert();

create or replace function private.entry_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'finished' and old.status <> 'finished' then
    new.finished_at := coalesce(new.finished_at, now());
  end if;
  return new;
end $$;
create trigger challenge_entries_before_update before update on public.challenge_entries
  for each row execute function private.entry_before_update();

create or replace function private.entry_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
  r record;
begin
  if new.status = 'finished' and old.status <> 'finished' then
    select c.kind into v_kind from public.challenges c where c.id = new.challenge_id;
    if v_kind <> 'weekly' then
      for r in select e.user_id from public.challenge_entries e where e.challenge_id = new.challenge_id and e.user_id <> new.user_id loop
        perform private.notify(r.user_id, 'challenge_result', new.user_id, jsonb_build_object('challenge_id', new.challenge_id));
      end loop;
      if not exists (select 1 from public.challenge_entries e where e.challenge_id = new.challenge_id and e.status in ('invited', 'accepted')) then
        update public.challenges set status = 'finished', finished_at = now() where id = new.challenge_id and status = 'open';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger challenge_entries_after_update after update of status on public.challenge_entries
  for each row execute function private.entry_after_update();

-- Creates a 1:1 challenge ('send' = each solves alone, 'race' = same problem with a clock) and invites a friend.
create or replace function public.create_challenge(p_friend uuid, p_problem text, p_kind text default 'send',
  p_time_limit integer default null, p_title text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_kind not in ('send', 'race') then raise exception 'invalid_kind' using errcode = '22023'; end if;
  if not private.is_friend(v_uid, p_friend) then raise exception 'not_friends' using errcode = '42501'; end if;
  insert into public.challenges (kind, problem_id, created_by, title, time_limit_s)
  values (p_kind, p_problem, v_uid, p_title, p_time_limit) returning id into v_id;
  insert into public.challenge_entries (challenge_id, user_id, status) values (v_id, v_uid, 'accepted'), (v_id, p_friend, 'invited');
  return v_id;
end $$;

-- Discussion and chat ------------------------------------------------------------------------------
create table public.threads (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('content', 'direct')),
  ref_kind text check (ref_kind in ('lesson', 'problem')),
  ref_id text check (ref_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
  direct_key text,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint threads_shape check (
    (kind = 'content' and ref_kind is not null and ref_id is not null and direct_key is null)
    or (kind = 'direct' and ref_kind is null and ref_id is null and direct_key is not null)
  ),
  constraint threads_content_key unique (ref_kind, ref_id),
  constraint threads_direct_key unique (direct_key)
);
create index threads_created_by_idx on public.threads (created_by);

create table public.thread_members (
  thread_id uuid not null references public.threads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
create index thread_members_user_idx on public.thread_members (user_id);

create table public.messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.threads (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  parent_id bigint references public.messages (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  -- structured extras, all rendered as text by the client: {"spoiler":true,"quote":{...},"card":{"kind":"lesson","id":"m05-l3"}}
  meta jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 1000),
  created_at timestamptz not null default now()
);
create index messages_thread_idx on public.messages (thread_id, created_at);
create index messages_sender_idx on public.messages (sender_id, created_at desc);
create index messages_parent_idx on public.messages (parent_id);

create or replace function private.is_thread_member(tid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.thread_members m where m.thread_id = tid and m.user_id = (select auth.uid()))
$$;

-- Content threads (under a lesson/problem): you see your own messages and your friends' messages.
-- Direct threads: members only.
create or replace function private.can_read_message(tid uuid, sender uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.threads t
    where t.id = tid and (
      (t.kind = 'content' and (sender = (select auth.uid()) or private.is_friend(sender, (select auth.uid()))))
      or (t.kind = 'direct' and private.is_thread_member(tid))
    )
  )
$$;

create or replace function private.can_post(tid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.threads t
    where t.id = tid and (t.kind = 'content' or private.is_thread_member(tid))
  )
$$;

create or replace function private.thread_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'content' and (select count(*) from public.threads t where t.created_by = new.created_by) >= 500 then
    raise exception 'too_many_threads' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger threads_before_insert before insert on public.threads for each row execute function private.thread_before_insert();

create or replace function private.message_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.messages m where m.sender_id = new.sender_id and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if new.parent_id is not null and not exists (select 1 from public.messages p where p.id = new.parent_id and p.thread_id = new.thread_id) then
    raise exception 'invalid_parent' using errcode = '23503';
  end if;
  return new;
end $$;
create trigger messages_before_insert before insert on public.messages for each row execute function private.message_before_insert();

create or replace function private.message_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_parent uuid;
begin
  if new.parent_id is not null then
    select p.sender_id into v_parent from public.messages p where p.id = new.parent_id;
    if v_parent is not null and v_parent <> new.sender_id and private.is_friend(v_parent, new.sender_id) then
      perform private.notify(v_parent, 'reply', new.sender_id, jsonb_build_object('thread_id', new.thread_id, 'message_id', new.id));
    end if;
  end if;
  return new;
end $$;
create trigger messages_after_insert after insert on public.messages for each row execute function private.message_after_insert();

create or replace function public.open_direct_thread(p_friend uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not private.is_friend(v_uid, p_friend) then raise exception 'not_friends' using errcode = '42501'; end if;
  v_key := least(v_uid, p_friend)::text || ':' || greatest(v_uid, p_friend)::text;
  insert into public.threads (kind, direct_key, created_by) values ('direct', v_key, v_uid) on conflict (direct_key) do nothing;
  select t.id into v_id from public.threads t where t.direct_key = v_key;
  insert into public.thread_members (thread_id, user_id) values (v_id, v_uid), (v_id, p_friend) on conflict do nothing;
  return v_id;
end $$;

-- Private study tools ------------------------------------------------------------------------------
create table public.bookmarks (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  ref_kind text not null check (ref_kind in ('lesson', 'problem', 'term', 'paragraph')),
  ref_id text not null check (ref_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
  anchor text check (anchor is null or char_length(anchor) <= 64),
  created_at timestamptz not null default now()
);
create unique index bookmarks_unique_idx on public.bookmarks (user_id, ref_kind, ref_id, coalesce(anchor, ''));

create table public.notes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  ref_kind text not null check (ref_kind in ('lesson', 'problem', 'term', 'paragraph')),
  ref_id text not null check (ref_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
  anchor text check (anchor is null or char_length(anchor) <= 64),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notes_user_ref_idx on public.notes (user_id, ref_kind, ref_id);
create trigger notes_updated_at before update on public.notes for each row execute function private.set_updated_at();

-- Shared goals: "module 6 by Thursday", between two friends -----------------------------------------
create table public.shared_goals (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  partner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  target_kind text not null default 'custom' check (target_kind in ('module', 'lesson', 'problem', 'custom')),
  target_ref text check (target_ref is null or target_ref ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
  due_on date,
  status text not null default 'pending' check (status in ('pending', 'active', 'done')),
  created_at timestamptz not null default now(),
  constraint shared_goals_not_self check (created_by <> partner_id)
);
create index shared_goals_created_by_idx on public.shared_goals (created_by);
create index shared_goals_partner_idx on public.shared_goals (partner_id);

create or replace function private.goal_after_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify(new.partner_id, 'goal', new.created_by, jsonb_build_object('goal_id', new.id));
  elsif new.status = 'active' and old.status = 'pending' then
    perform private.notify(new.created_by, 'goal', new.partner_id, jsonb_build_object('goal_id', new.id));
  end if;
  return new;
end $$;
create trigger shared_goals_after_change after insert or update of status on public.shared_goals
  for each row execute function private.goal_after_change();

-- RLS and grants -----------------------------------------------------------------------------------
alter table public.kudos enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_entries enable row level security;
alter table public.challenge_solutions enable row level security;
alter table public.threads enable row level security;
alter table public.thread_members enable row level security;
alter table public.messages enable row level security;
alter table public.bookmarks enable row level security;
alter table public.notes enable row level security;
alter table public.shared_goals enable row level security;

revoke all on public.kudos, public.challenges, public.challenge_entries, public.challenge_solutions, public.threads,
  public.thread_members, public.messages, public.bookmarks, public.notes, public.shared_goals from anon, authenticated;

create policy kudos_select on public.kudos for select to authenticated
  using (from_user = (select auth.uid()) or to_user = (select auth.uid()));
create policy kudos_insert on public.kudos for insert to authenticated
  with check (
    from_user = (select auth.uid()) and private.can_view(to_user, 1)
    and exists (select 1 from public.activity_feed f where f.id = feed_id and f.user_id = to_user)
  );
create policy kudos_delete on public.kudos for delete to authenticated using (from_user = (select auth.uid()));
grant select, delete on public.kudos to authenticated;
grant insert (feed_id, to_user) on public.kudos to authenticated;

create policy challenges_select on public.challenges for select to authenticated
  using (created_by = (select auth.uid()) or kind = 'weekly' or private.in_challenge(id));
create policy challenges_update_creator on public.challenges for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
grant select on public.challenges to authenticated;
grant update (status, started_at, finished_at) on public.challenges to authenticated;

create policy challenge_entries_select on public.challenge_entries for select to authenticated
  using (
    user_id = (select auth.uid()) or private.in_challenge(challenge_id)
    or (private.challenge_kind(challenge_id) = 'weekly' and private.can_view(user_id, 1))
  );
create policy challenge_entries_join_weekly on public.challenge_entries for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'accepted' and private.challenge_kind(challenge_id) = 'weekly');
create policy challenge_entries_update_own on public.challenge_entries for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.challenge_entries to authenticated;
grant insert (challenge_id, status) on public.challenge_entries to authenticated;
grant update (status, attempts, passed, solve_ms, started_at, finished_at) on public.challenge_entries to authenticated;

create policy challenge_solutions_select on public.challenge_solutions for select to authenticated
  using (user_id = (select auth.uid()) or private.can_see_solution(challenge_id, user_id));
create policy challenge_solutions_insert on public.challenge_solutions for insert to authenticated
  with check (user_id = (select auth.uid()) and private.in_challenge(challenge_id));
grant select on public.challenge_solutions to authenticated;
grant insert (challenge_id, code, lang) on public.challenge_solutions to authenticated;

create policy threads_select on public.threads for select to authenticated
  using (kind = 'content' or private.is_thread_member(id));
create policy threads_insert_content on public.threads for insert to authenticated with check (kind = 'content');
grant select on public.threads to authenticated;
grant insert (kind, ref_kind, ref_id) on public.threads to authenticated;

create policy thread_members_select on public.thread_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_thread_member(thread_id));
create policy thread_members_update_own on public.thread_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.thread_members to authenticated;
grant update (last_read_at) on public.thread_members to authenticated;

create policy messages_select on public.messages for select to authenticated using (private.can_read_message(thread_id, sender_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and private.can_post(thread_id));
create policy messages_delete_own on public.messages for delete to authenticated using (sender_id = (select auth.uid()));
grant select, delete on public.messages to authenticated;
grant insert (thread_id, parent_id, body, meta) on public.messages to authenticated;

create policy bookmarks_own on public.bookmarks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, delete on public.bookmarks to authenticated;
grant insert (ref_kind, ref_id, anchor) on public.bookmarks to authenticated;

create policy notes_own on public.notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, delete on public.notes to authenticated;
grant insert (ref_kind, ref_id, anchor, body) on public.notes to authenticated;
grant update (body) on public.notes to authenticated;

create policy shared_goals_select on public.shared_goals for select to authenticated
  using (created_by = (select auth.uid()) or partner_id = (select auth.uid()));
create policy shared_goals_insert on public.shared_goals for insert to authenticated
  with check (created_by = (select auth.uid()) and status = 'pending' and private.is_friend(created_by, partner_id));
create policy shared_goals_accept on public.shared_goals for update to authenticated
  using (partner_id = (select auth.uid()) and status = 'pending') with check (partner_id = (select auth.uid()) and status = 'active');
create policy shared_goals_progress on public.shared_goals for update to authenticated
  using (status = 'active' and (created_by = (select auth.uid()) or partner_id = (select auth.uid())))
  with check (status in ('active', 'done') and (created_by = (select auth.uid()) or partner_id = (select auth.uid())));
create policy shared_goals_delete on public.shared_goals for delete to authenticated
  using (created_by = (select auth.uid()) or partner_id = (select auth.uid()));
grant select, delete on public.shared_goals to authenticated;
grant insert (partner_id, title, target_kind, target_ref, due_on) on public.shared_goals to authenticated;
grant update (status) on public.shared_goals to authenticated;

revoke all on function private.kudos_after_insert(), private.in_challenge(uuid), private.challenge_kind(uuid),
  private.can_see_solution(uuid, uuid), private.entry_after_insert(), private.entry_before_update(), private.entry_after_update(),
  private.is_thread_member(uuid), private.can_read_message(uuid, uuid), private.can_post(uuid), private.thread_before_insert(),
  private.message_before_insert(), private.message_after_insert(), private.goal_after_change() from public, anon;
grant execute on function private.in_challenge(uuid), private.challenge_kind(uuid), private.can_see_solution(uuid, uuid),
  private.is_thread_member(uuid), private.can_read_message(uuid, uuid), private.can_post(uuid) to authenticated;

revoke all on function public.create_challenge(uuid, text, text, integer, text), public.open_direct_thread(uuid) from public, anon;
grant execute on function public.create_challenge(uuid, text, text, integer, text), public.open_direct_thread(uuid) to authenticated;

-- Realtime (postgres_changes respects RLS) -----------------------------------------------------------
alter publication supabase_realtime add table public.messages, public.notifications, public.challenge_entries,
  public.friendships, public.thread_members;
