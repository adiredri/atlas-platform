-- Data Atlas backend, migration 1: accounts, friendships, notifications, server-only tables.
--
-- Conventions for every migration in this folder (see backend/README.md):
--   * deny by default: RLS on every public table, no privileges for `anon`, explicit grants for `authenticated`
--   * helper functions live in schema `private` (not exposed through the API)
--   * functions callable only by Edge Functions are `svc_*` in `public`, executable by `service_role` only

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- Deny by default for everything created later by the migration role.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- NOTE: functions are executable by PUBLIC unless revoked: every new function must `revoke all ... from public, anon`
-- and grant execute explicitly (a pgTAP test enforces this).

create or replace function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Normalises ids coming from clients (skills, terms, content ids). Returns null when the value is unusable.
create or replace function private.clean_id(p text) returns text
language sql immutable set search_path = '' as $$
  select case when p ~ '^[a-z0-9][a-z0-9_.:-]{0,47}$' then p else null end
$$;

create or replace function private.privacy_rank(p text) returns int
language sql immutable set search_path = '' as $$
  select case p when 'all' then 2 when 'summary' then 1 else 0 end
$$;

-- ---------------------------------------------------------------------------------------------
-- profiles: public fields only (visible to every signed-in member, needed for friend search)
-- ---------------------------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  display_name text not null,
  avatar text not null default 'a01',
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$'),
  constraint profiles_display_name_len check (char_length(btrim(display_name)) between 1 and 40),
  constraint profiles_avatar_format check (avatar ~ '^[a-z0-9_./:-]{1,120}$')
);
create unique index profiles_username_key on public.profiles (username);
create index profiles_username_prefix_idx on public.profiles (username text_pattern_ops);

-- ---------------------------------------------------------------------------------------------
-- profile_details: personal area; visible to friends according to `privacy`
-- ---------------------------------------------------------------------------------------------
create table public.profile_details (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  bio text not null default '' check (char_length(bio) <= 280),
  role_current text check (role_current is null or role_current ~ '^[a-z0-9_-]{1,40}$'),
  role_target text check (role_target is null or role_target ~ '^[a-z0-9_-]{1,40}$'),
  weekly_goal_minutes integer not null default 180 check (weekly_goal_minutes between 0 and 10080),
  weekly_goal_lessons integer not null default 3 check (weekly_goal_lessons between 0 and 100),
  privacy text not null default 'summary' check (privacy in ('all', 'summary', 'none')),
  study_day smallint check (study_day between 0 and 6),
  study_time time,
  timezone text not null default 'Asia/Jerusalem' check (timezone ~ '^[A-Za-z0-9_+/-]{1,64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.validate_timezone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = new.timezone) then
    raise exception 'invalid_timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end $$;
create trigger profile_details_timezone before insert or update of timezone on public.profile_details
  for each row execute function private.validate_timezone();
create trigger profile_details_updated_at before update on public.profile_details
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- admins: a single administrator for now (Adir); managed only by Edge Functions / migrations
-- ---------------------------------------------------------------------------------------------
create table public.admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- friendships
-- ---------------------------------------------------------------------------------------------
create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint friendships_not_self check (requester <> addressee)
);
create unique index friendships_pair_key on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index friendships_requester_idx on public.friendships (requester);
create index friendships_addressee_idx on public.friendships (addressee);

create or replace function private.is_friend(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
  )
$$;

-- True when the signed-in user is `owner`, or an accepted friend of `owner` whose privacy level is at least `min_rank`
-- (0 = none, 1 = summary, 2 = all).
create or replace function private.can_view(owner uuid, min_rank integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select owner = (select auth.uid())
    or (
      private.is_friend(owner, (select auth.uid()))
      and exists (
        select 1 from public.profile_details d
        where d.user_id = owner and private.privacy_rank(d.privacy) >= min_rank
      )
    )
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()))
$$;

-- ---------------------------------------------------------------------------------------------
-- notifications (created only by triggers / security definer functions)
-- ---------------------------------------------------------------------------------------------
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('friend_request', 'friend_accepted', 'challenge', 'challenge_result', 'reply', 'kudos', 'goal')),
  actor_id uuid references public.profiles (id) on delete set null,
  ref jsonb not null default '{}'::jsonb check (octet_length(ref::text) <= 1000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_actor_idx on public.notifications (actor_id);

create or replace function private.notify(p_user uuid, p_kind text, p_actor uuid, p_ref jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, actor_id, ref)
  select p_user, p_kind, p_actor, coalesce(p_ref, '{}'::jsonb) where p_user is distinct from p_actor
$$;

create or replace function private.friendship_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.friendships f where f.requester = new.requester and f.status = 'pending') >= 25 then
    raise exception 'too_many_pending_requests' using errcode = 'P0001';
  end if;
  new.status := 'pending';
  return new;
end $$;
create trigger friendships_before_insert before insert on public.friendships
  for each row execute function private.friendship_before_insert();

create or replace function private.friendship_after_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify(new.addressee, 'friend_request', new.requester, jsonb_build_object('friendship_id', new.id));
  elsif new.status = 'accepted' and old.status = 'pending' then
    perform private.notify(new.requester, 'friend_accepted', new.addressee, jsonb_build_object('friendship_id', new.id));
  end if;
  return new;
end $$;
create trigger friendships_after_change after insert or update of status on public.friendships
  for each row execute function private.friendship_after_change();

create or replace function private.friendship_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'accepted' and old.status = 'pending' then
    new.responded_at := now();
  end if;
  return new;
end $$;
create trigger friendships_before_update before update on public.friendships
  for each row execute function private.friendship_before_update();

-- ---------------------------------------------------------------------------------------------
-- Server-only tables (schema private: never exposed through the API)
-- ---------------------------------------------------------------------------------------------
create table private.invite_codes (
  code text primary key check (code ~ '^[A-Z0-9-]{8,32}$'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  max_uses integer not null default 1 check (max_uses between 1 and 100),
  uses integer not null default 0 check (uses >= 0),
  grants_admin boolean not null default false,
  reserved_username text check (reserved_username is null or reserved_username ~ '^[a-z0-9_]{3,20}$'),
  note text check (note is null or char_length(note) <= 120)
);
create table private.invite_redemptions (
  code text not null references private.invite_codes (code) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  used_at timestamptz not null default now(),
  primary key (code, user_id)
);
create index invite_redemptions_user_idx on private.invite_redemptions (user_id);
-- The email used to sign in with GoTrue is a random synthetic alias, never derived from the username.
-- That keeps the lockout in the login function meaningful: nobody can guess the alias to bypass it.
create table private.auth_aliases (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique
);
create table private.recovery_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);
create table private.rate_limits (
  bucket text primary key,
  hits integer not null default 0,
  window_start timestamptz not null default now(),
  locked_until timestamptz
);
revoke all on all tables in schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- New auth users: the only way in is the signup Edge Function (it passes a one-time ticket in user_metadata)
-- ---------------------------------------------------------------------------------------------
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_username text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  v_display text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
begin
  if coalesce(new.raw_app_meta_data ->> 'atlas_signup', '') <> 'ok' then
    raise exception 'signup_disabled' using errcode = 'P0001';
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, left(coalesce(nullif(v_display, ''), v_username), 40));
  insert into public.profile_details (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profile_details enable row level security;
alter table public.admins enable row level security;
alter table public.friendships enable row level security;
alter table public.notifications enable row level security;

revoke all on public.profiles, public.profile_details, public.admins, public.friendships, public.notifications from anon, authenticated;

create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select on public.profiles to authenticated;
grant update (display_name, avatar) on public.profiles to authenticated;

create policy profile_details_select on public.profile_details for select to authenticated
  using (user_id = (select auth.uid()) or private.can_view(user_id, 1));
create policy profile_details_update_own on public.profile_details for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.profile_details to authenticated;
grant update (bio, role_current, role_target, weekly_goal_minutes, weekly_goal_lessons, privacy, study_day, study_time, timezone)
  on public.profile_details to authenticated;

create policy admins_select_own on public.admins for select to authenticated using (user_id = (select auth.uid()));
grant select on public.admins to authenticated;

create policy friendships_select on public.friendships for select to authenticated
  using (requester = (select auth.uid()) or addressee = (select auth.uid()));
create policy friendships_insert on public.friendships for insert to authenticated
  with check (requester = (select auth.uid()) and status = 'pending');
create policy friendships_accept on public.friendships for update to authenticated
  using (addressee = (select auth.uid()) and status = 'pending')
  with check (addressee = (select auth.uid()) and status = 'accepted');
create policy friendships_delete on public.friendships for delete to authenticated
  using (requester = (select auth.uid()) or addressee = (select auth.uid()));
grant select, delete on public.friendships to authenticated;
grant insert (addressee) on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;

create policy notifications_select_own on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete_own on public.notifications for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Helper functions used by policies must be executable by signed-in users.
revoke all on function private.set_updated_at(), private.clean_id(text), private.privacy_rank(text),
  private.validate_timezone(), private.is_friend(uuid, uuid), private.can_view(uuid, integer), private.is_admin(),
  private.notify(uuid, text, uuid, jsonb), private.friendship_before_insert(), private.friendship_after_change(),
  private.friendship_before_update(), private.handle_new_user() from public, anon;
grant execute on function private.clean_id(text), private.privacy_rank(text), private.is_friend(uuid, uuid),
  private.can_view(uuid, integer), private.is_admin() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- svc_* functions: the only door Edge Functions use to reach the private tables
-- ---------------------------------------------------------------------------------------------
create or replace function public.svc_rate_peek(p_bucket text) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select greatest(ceil(extract(epoch from (r.locked_until - now())))::integer, 0)
    from private.rate_limits r where r.bucket = p_bucket and r.locked_until > now()
  ), 0)
$$;

-- Counts one hit; the p_max-th hit inside the window locks the bucket for p_lock_s seconds.
-- Returns the seconds left on the lock, or 0 when the bucket is not locked.
create or replace function public.svc_rate_hit(p_bucket text, p_max integer, p_window_s integer, p_lock_s integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r private.rate_limits%rowtype;
begin
  if random() < 0.02 then
    delete from private.rate_limits
    where window_start < now() - interval '2 days' and (locked_until is null or locked_until < now());
  end if;
  insert into private.rate_limits as t (bucket, hits, window_start)
  values (p_bucket, 1, now())
  on conflict (bucket) do update set
    hits = case when t.window_start < now() - make_interval(secs => p_window_s) then 1 else t.hits + 1 end,
    window_start = case when t.window_start < now() - make_interval(secs => p_window_s) then now() else t.window_start end
  returning * into r;
  if r.hits >= p_max then
    update private.rate_limits set locked_until = now() + make_interval(secs => p_lock_s) where bucket = p_bucket;
  end if;
  return public.svc_rate_peek(p_bucket);
end $$;

create or replace function public.svc_rate_clear(p_bucket text) returns void
language sql security definer set search_path = '' as $$
  delete from private.rate_limits where bucket = p_bucket
$$;

-- Atomically takes one use of an invite code. Returns {ok, grants_admin}.
create or replace function public.svc_claim_invite(p_code text, p_username text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean;
begin
  update private.invite_codes c set uses = c.uses + 1
  where c.code = p_code and c.uses < c.max_uses and (c.expires_at is null or c.expires_at > now())
    and (c.reserved_username is null or c.reserved_username = p_username)
  returning c.grants_admin into v_admin;
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'grants_admin', v_admin);
end $$;

create or replace function public.svc_release_invite(p_code text) returns void
language sql security definer set search_path = '' as $$
  update private.invite_codes set uses = greatest(uses - 1, 0) where code = p_code
$$;

-- Stores the secrets of a freshly created user and promotes the admin if the invite said so.
create or replace function public.svc_register_user(p_user uuid, p_alias text, p_hash text, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean;
begin
  insert into private.auth_aliases (user_id, email) values (p_user, p_alias);
  insert into private.recovery_codes (user_id, code_hash) values (p_user, p_hash);
  insert into private.invite_redemptions (code, user_id) values (p_code, p_user);
  select c.grants_admin into v_admin from private.invite_codes c where c.code = p_code;
  if coalesce(v_admin, false) then
    insert into public.admins (user_id) values (p_user) on conflict do nothing;
  end if;
end $$;

create or replace function public.svc_login_alias(p_username text) returns text
language sql stable security definer set search_path = '' as $$
  select a.email from public.profiles p join private.auth_aliases a on a.user_id = p.id where p.username = lower(btrim(p_username))
$$;

create or replace function public.svc_recovery_lookup(p_username text) returns table (user_id uuid, code_hash text)
language sql stable security definer set search_path = '' as $$
  select p.id, r.code_hash from public.profiles p join private.recovery_codes r on r.user_id = p.id where p.username = lower(btrim(p_username))
$$;

create or replace function public.svc_set_recovery(p_user uuid, p_hash text) returns void
language sql security definer set search_path = '' as $$
  insert into private.recovery_codes (user_id, code_hash) values (p_user, p_hash)
  on conflict (user_id) do update set code_hash = excluded.code_hash, created_at = now()
$$;

create or replace function public.svc_is_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = p_user)
$$;

create or replace function public.svc_find_user(p_username text) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.username = lower(btrim(p_username))
$$;

create or replace function public.svc_insert_invite(p_code text, p_by uuid, p_max_uses integer, p_expires_at timestamptz,
  p_note text, p_grants_admin boolean, p_reserved text) returns void
language sql security definer set search_path = '' as $$
  insert into private.invite_codes (code, created_by, max_uses, expires_at, note, grants_admin, reserved_username)
  values (p_code, p_by, p_max_uses, p_expires_at, p_note, p_grants_admin, p_reserved)
$$;

create or replace function public.svc_list_invites() returns table (
  code text, created_at timestamptz, expires_at timestamptz, max_uses integer, uses integer,
  grants_admin boolean, reserved_username text, note text)
language sql stable security definer set search_path = '' as $$
  select c.code, c.created_at, c.expires_at, c.max_uses, c.uses, c.grants_admin, c.reserved_username, c.note
  from private.invite_codes c order by c.created_at desc limit 200
$$;

create or replace function public.svc_revoke_invite(p_code text) returns void
language sql security definer set search_path = '' as $$
  update private.invite_codes set expires_at = now() where code = p_code
$$;

revoke all on function public.svc_rate_peek(text), public.svc_rate_hit(text, integer, integer, integer), public.svc_rate_clear(text),
  public.svc_claim_invite(text, text), public.svc_release_invite(text), public.svc_register_user(uuid, text, text, text),
  public.svc_login_alias(text), public.svc_recovery_lookup(text), public.svc_set_recovery(uuid, text), public.svc_is_admin(uuid),
  public.svc_find_user(text), public.svc_insert_invite(text, uuid, integer, timestamptz, text, boolean, text),
  public.svc_list_invites(), public.svc_revoke_invite(text) from public, anon, authenticated;
grant execute on function public.svc_rate_peek(text), public.svc_rate_hit(text, integer, integer, integer), public.svc_rate_clear(text),
  public.svc_claim_invite(text, text), public.svc_release_invite(text), public.svc_register_user(uuid, text, text, text),
  public.svc_login_alias(text), public.svc_recovery_lookup(text), public.svc_set_recovery(uuid, text), public.svc_is_admin(uuid),
  public.svc_find_user(text), public.svc_insert_invite(text, uuid, integer, timestamptz, text, boolean, text),
  public.svc_list_invites(), public.svc_revoke_invite(text) to service_role;

-- Keepalive: a public no-op that touches the database, so the free project never pauses.
create or replace function public.ping() returns text
language sql stable set search_path = '' as $$ select 'ok'::text $$;
grant execute on function public.ping() to anon, authenticated;
