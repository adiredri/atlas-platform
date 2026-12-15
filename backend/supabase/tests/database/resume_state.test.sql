-- pgTAP tests for resume_state ("continue where I left off", migration 5): private per-user memory, one write path, size limits.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.login(p uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
end $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into private.signup_tickets (token, username) values ('tk-alice', 'alice'), ('tk-bob', 'bob');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data) values
  ('a1111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'alice@t.invalid', null, '{"username":"alice","display_name":"Alice","atlas_ticket":"tk-alice"}'),
  ('b2222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bob@t.invalid', null, '{"username":"bob","display_name":"Bob","atlas_ticket":"tk-bob"}');
-- alice and bob are friends: even a friend must not see the position
insert into public.friendships (requester, addressee) values ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222');
update public.friendships set status = 'accepted';

select is((select count(*) from pg_tables t where t.schemaname = 'public' and t.tablename = 'resume_state' and t.rowsecurity), 1::bigint, 'RLS is on for resume_state');
select is((select count(*) from information_schema.role_table_grants g where g.table_name = 'resume_state' and g.grantee = 'anon'), 0::bigint, 'anon has no privileges on resume_state');
select is(has_function_privilege('anon', 'public.save_resume(text, text, jsonb)', 'execute'), false, 'anon cannot call save_resume');

select tests.login('a1111111-1111-1111-1111-111111111111');
select lives_ok($$select public.save_resume('lesson', 'm05-l3', '{"reached": 4}')$$, 'alice saves a lesson position');
select lives_ok($$select public.save_resume('lesson', 'm05-l3', '{"reached": 6, "quiz": {"q1": 2}}')$$, 'saving again replaces it');
select lives_ok($$select public.save_resume('problem', 'sql-001', '{"code": "select 1"}')$$, 'alice saves a problem position');
select is((select count(*) from public.resume_state), 2::bigint, 'one row per lesson or problem');
select is((select (state ->> 'reached')::int from public.resume_state where ref_id = 'm05-l3'), 6, 'the latest state wins');
select throws_ok($$select public.save_resume('exam', 'x1', '{}')$$, '23514', null, 'only lessons and problems are accepted');
select throws_ok($$select public.save_resume('lesson', 'bad id!', '{}')$$, '23514', null, 'ids are validated');
select throws_ok($$select public.save_resume('lesson', 'big', ('{"a":"' || repeat('x', 9000) || '"}')::jsonb)$$, '23514', null, 'state is limited to 8000 bytes');
select throws_ok($$insert into public.resume_state (user_id, ref_kind, ref_id) values ('b2222222-2222-2222-2222-222222222222', 'lesson', 'm01-l1')$$,
  '42501', null, 'a user cannot write a row for someone else');
select tests.logout();

select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.resume_state), 0::bigint, 'a friend cannot read the position');
select lives_ok($$update public.resume_state set state = '{}'$$, 'an update by a stranger runs but matches no row');
select tests.logout();
select is((select (state ->> 'reached')::int from public.resume_state where ref_id = 'm05-l3'), 6, 'the stranger update changed nothing');

-- the per-user cap counts new positions only, so an existing one can always be updated
insert into public.resume_state (user_id, ref_kind, ref_id) select 'a1111111-1111-1111-1111-111111111111', 'lesson', 'fill' || g from generate_series(1, 798) g;
select tests.login('a1111111-1111-1111-1111-111111111111');
select lives_ok($$select public.save_resume('lesson', 'fill5', '{"reached": 1}')$$, 'updating an existing position works at the cap');
select throws_ok($$select public.save_resume('lesson', 'one-too-many', '{}')$$, 'P0001', 'resume_state_full', 'a new position is refused at the cap');
select tests.logout();

select * from finish();
rollback;
