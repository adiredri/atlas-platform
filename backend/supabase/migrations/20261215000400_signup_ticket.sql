-- GoTrue applies app_metadata with a separate UPDATE after inserting the user, so the insert trigger can never see
-- an app_metadata flag. The signup guard therefore uses a one-time ticket that only the signup Edge Function can mint
-- (svc_issue_signup_ticket, service_role only) and passes in user_metadata, which GoTrue does write with the INSERT.
create table private.signup_tickets (
  token text primary key,
  username text not null,
  expires_at timestamptz not null default now() + interval '2 minutes'
);

create or replace function public.svc_issue_signup_ticket(p_username text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from private.signup_tickets where expires_at < now();
  insert into private.signup_tickets (token, username) values (v_token, lower(btrim(p_username)));
  return v_token;
end $$;
revoke all on function public.svc_issue_signup_ticket(text) from public, anon, authenticated;
grant execute on function public.svc_issue_signup_ticket(text) to service_role;

-- A ticket is bound to one username, expires after two minutes and is consumed by the insert.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_username text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  v_display text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  v_ticket text := coalesce(new.raw_user_meta_data ->> 'atlas_ticket', '');
  v_ok integer;
begin
  delete from private.signup_tickets t
   where t.token = v_ticket and t.username = v_username and t.expires_at > now()
  returning 1 into v_ok;
  if v_ok is null then
    raise exception 'signup_disabled' using errcode = 'P0001';
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, left(coalesce(nullif(v_display, ''), v_username), 40));
  insert into public.profile_details (user_id) values (new.id);
  return new;
end $$;
