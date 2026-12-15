-- Data Atlas backend, migration 5 (WS-Q): display preferences and the gaps notebook ("מחברת חסרים").
--
--   user_preferences  one private row per user: theme and accessibility settings, synced between devices.
--                     (Kept out of `profiles`/`profile_details` on purpose: those are readable by other members.)
--   gap_notes         what a learner found missing (a term, a topic, an unclear explanation, an idea, a bug).
--                     Owner-only. The admin reads items that were sent; the admin changes status only through the
--                     `gap-admin` Edge Function (svc_gap_* functions below).

-- ---------------------------------------------------------------------------------------------
-- user_preferences
-- ---------------------------------------------------------------------------------------------
create table public.user_preferences (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb
    check (jsonb_typeof(preferences) = 'object' and octet_length(preferences::text) <= 2000),
  updated_at timestamptz not null default now()
);
create trigger user_preferences_updated_at before update on public.user_preferences
  for each row execute function private.set_updated_at();

alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from anon, authenticated;
create policy user_preferences_own on public.user_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.user_preferences to authenticated;
grant insert (preferences) on public.user_preferences to authenticated;
grant update (preferences) on public.user_preferences to authenticated;

-- ---------------------------------------------------------------------------------------------
-- notifications: two new kinds for gap decisions
-- ---------------------------------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted', 'challenge', 'challenge_result', 'reply', 'kudos', 'goal', 'gap_added', 'gap_update'));

-- ---------------------------------------------------------------------------------------------
-- gap_notes
-- ---------------------------------------------------------------------------------------------
create table public.gap_notes (
  -- the client picks the id, so an offline queue can retry an insert without creating a duplicate
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('term', 'topic', 'unclear', 'idea', 'bug')),
  text text not null check (char_length(btrim(text)) between 1 and 1000 and text !~ '[\x01-\x08\x0b\x0c\x0e-\x1f]'),
  page_ref text check (page_ref is null or (char_length(page_ref) <= 300 and page_ref ~ '^/')),
  quote text check (quote is null or char_length(quote) <= 300),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status text not null default 'draft' check (status in ('draft', 'sent', 'in_progress', 'added', 'rejected')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 500),
  resolved_ref text check (resolved_ref is null or char_length(resolved_ref) <= 200),
  -- admin grouping: duplicates point at the item that represents them
  dup_of uuid references public.gap_notes (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);
create index gap_notes_user_idx on public.gap_notes (user_id, created_at desc);
create index gap_notes_inbox_idx on public.gap_notes (status, sent_at desc) where status <> 'draft';
create index gap_notes_dup_idx on public.gap_notes (dup_of) where dup_of is not null;

-- Limits and state rules that RLS cannot express: 30 new notes an hour, 500 per person, and users move a note only
-- from draft to sent. Everything after `sent` belongs to the admin.
create or replace function private.gap_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.gap_notes g where g.user_id = new.user_id and g.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'gap_rate_limited' using errcode = 'P0001';
  end if;
  if (select count(*) from public.gap_notes g where g.user_id = new.user_id) >= 500 then
    raise exception 'gap_too_many' using errcode = 'P0001';
  end if;
  if new.status = 'sent' then new.sent_at := now(); else new.sent_at := null; end if;
  new.admin_note := null;
  new.resolved_ref := null;
  new.dup_of := null;
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;
create trigger gap_notes_before_insert before insert on public.gap_notes
  for each row execute function private.gap_before_insert();

create or replace function private.gap_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'sent' and old.status = 'draft' then new.sent_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;
create trigger gap_notes_before_update before update on public.gap_notes
  for each row execute function private.gap_before_update();

alter table public.gap_notes enable row level security;
revoke all on public.gap_notes from anon, authenticated;

create policy gap_notes_select on public.gap_notes for select to authenticated
  using (user_id = (select auth.uid()) or (private.is_admin() and status <> 'draft'));
create policy gap_notes_insert on public.gap_notes for insert to authenticated
  with check (user_id = (select auth.uid()) and status in ('draft', 'sent'));
-- a user edits or sends only a draft; once sent, a note is the admin's to handle
create policy gap_notes_update on public.gap_notes for update to authenticated
  using (user_id = (select auth.uid()) and status = 'draft')
  with check (user_id = (select auth.uid()) and status in ('draft', 'sent'));
create policy gap_notes_delete on public.gap_notes for delete to authenticated
  using (user_id = (select auth.uid()) and status in ('draft', 'rejected'));
grant select, delete on public.gap_notes to authenticated;
grant insert (id, kind, text, page_ref, quote, priority, status) on public.gap_notes to authenticated;
grant update (kind, text, page_ref, quote, priority, status) on public.gap_notes to authenticated;

-- ---------------------------------------------------------------------------------------------
-- svc_gap_*: the only door the gap-admin Edge Function uses (service_role only)
-- ---------------------------------------------------------------------------------------------
create or replace function public.svc_gap_list(p_status text default null) returns table (
  id uuid, user_id uuid, username text, display_name text, kind text, text text, page_ref text, quote text, priority text,
  status text, admin_note text, resolved_ref text, dup_of uuid, created_at timestamptz, sent_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select g.id, g.user_id, p.username, p.display_name, g.kind, g.text, g.page_ref, g.quote, g.priority,
         g.status, g.admin_note, g.resolved_ref, g.dup_of, g.created_at, g.sent_at
  from public.gap_notes g join public.profiles p on p.id = g.user_id
  where g.status <> 'draft' and (p_status is null or g.status = p_status)
  order by g.sent_at desc nulls last, g.created_at desc
  limit 500
$$;

-- Sets the status of a note and of the duplicates grouped under it. Returns the number of notes changed.
-- Owners hear about decisions: `added` (with a link to what was created) and `rejected` (with the reason).
create or replace function public.svc_gap_set_status(p_id uuid, p_status text, p_note text, p_ref text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  n integer := 0;
begin
  if p_status not in ('sent', 'in_progress', 'added', 'rejected') then
    raise exception 'invalid_status' using errcode = 'P0001';
  end if;
  for r in
    update public.gap_notes g set
      status = p_status,
      admin_note = nullif(left(btrim(coalesce(p_note, '')), 500), ''),
      resolved_ref = case when p_ref ~ '^/[A-Za-z0-9/_.#:-]{0,198}$' then p_ref else null end
    where g.status <> 'draft' and (g.id = p_id or g.dup_of = p_id)
    returning g.id, g.user_id, g.status, g.resolved_ref, g.admin_note, g.text
  loop
    n := n + 1;
    if p_status in ('added', 'rejected') then
      perform private.notify(r.user_id, case p_status when 'added' then 'gap_added' else 'gap_update' end, null,
        jsonb_build_object('note_id', r.id, 'status', r.status, 'resolved_ref', r.resolved_ref, 'text', left(r.text, 120)));
    end if;
  end loop;
  return n;
end $$;

-- Groups duplicates under one representative (which must not itself be a duplicate).
create or replace function public.svc_gap_merge(p_ids uuid[], p_target uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if cardinality(p_ids) > 50 then raise exception 'too_many' using errcode = 'P0001'; end if;
  if exists (select 1 from public.gap_notes g where g.id = p_target and (g.dup_of is not null or g.status = 'draft')) then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;
  update public.gap_notes g set dup_of = p_target
   where g.id = any (p_ids) and g.id <> p_target and g.status <> 'draft';
  get diagnostics n = row_count;
  -- anything that was grouped under a note that just became a duplicate follows it
  update public.gap_notes g set dup_of = p_target where g.dup_of = any (p_ids) and g.id <> p_target;
  return n;
end $$;

create or replace function public.svc_gap_unmerge(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.gap_notes g set dup_of = null where g.id = any (p_ids);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function private.gap_before_insert(), private.gap_before_update() from public, anon, authenticated;
revoke all on function public.svc_gap_list(text), public.svc_gap_set_status(uuid, text, text, text),
  public.svc_gap_merge(uuid[], uuid), public.svc_gap_unmerge(uuid[]) from public, anon, authenticated;
grant execute on function public.svc_gap_list(text), public.svc_gap_set_status(uuid, text, text, text),
  public.svc_gap_merge(uuid[], uuid), public.svc_gap_unmerge(uuid[]) to service_role;

alter publication supabase_realtime add table public.gap_notes;
