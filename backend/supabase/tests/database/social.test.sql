-- pgTAP tests for migration 7 (WS-N): server clock for races, final results, the weekly challenge.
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
create function tests.anon() returns void language plpgsql as $$
begin
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
end $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into private.signup_tickets (token, username) values ('tk-alice', 'alice'), ('tk-bob', 'bob'), ('tk-carol', 'carol');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data) values
  ('a1111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'alice@t.invalid', null, '{"username":"alice","display_name":"Alice","atlas_ticket":"tk-alice"}'),
  ('b2222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bob@t.invalid', null, '{"username":"bob","display_name":"Bob","atlas_ticket":"tk-bob"}'),
  ('c3333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'carol@t.invalid', null, '{"username":"carol","display_name":"Carol","atlas_ticket":"tk-carol"}');
-- alice and bob are friends; carol is a stranger to both
insert into public.friendships (requester, addressee) values ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222');
update public.friendships set status = 'accepted';

-- privileges -----------------------------------------------------------------------------------------------
select is(has_function_privilege('anon', 'public.ensure_weekly_challenge(text)', 'execute'), false, 'anon cannot create the weekly challenge');
select is(has_function_privilege('anon', 'public.server_now()', 'execute'), false, 'anon cannot read the server clock function');
select is(has_function_privilege('authenticated', 'public.ensure_weekly_challenge(text)', 'execute'), true, 'a member can call ensure_weekly_challenge');

-- the weekly challenge: one row per week, created by whoever opens it first ------------------------------------
select tests.login('a1111111-1111-1111-1111-111111111111');
select is((select count(*) from public.challenges where kind = 'weekly'), 0::bigint, 'no weekly challenge yet');
select throws_ok($$select public.ensure_weekly_challenge('bad id!')$$, '22023', 'invalid_problem', 'the problem id is validated');
create temp table wk (id uuid);
grant all on wk to authenticated;
insert into wk select public.ensure_weekly_challenge('sql-042');
select is((select count(*) from public.challenges where kind = 'weekly'), 1::bigint, 'the first member creates the weekly challenge');
select is((select week_start from public.challenges where kind = 'weekly'), ((now() at time zone 'Asia/Jerusalem')::date - extract(dow from (now() at time zone 'Asia/Jerusalem')::date)::int), 'it belongs to the current week (Sunday start)');
select is((select extract(dow from week_start)::int from public.challenges where kind = 'weekly'), 0, 'the week starts on Sunday');
select tests.logout();

select tests.login('c3333333-3333-3333-3333-333333333333');
select is(public.ensure_weekly_challenge('py-001'), (select id from wk), 'the next member gets the same challenge, whatever problem they suggest');
select is((select problem_id from public.challenges where kind = 'weekly'), 'sql-042', 'the first problem stays');
select lives_ok($$insert into public.challenge_entries (challenge_id, status) select id, 'accepted' from wk$$, 'a member joins the weekly challenge');
select is((select count(*) from public.challenge_entries), 1::bigint, 'the member sees the weekly entry they created');
select tests.logout();

-- race clock: the server stamps started_at and finished_at, and results are final ------------------------------
select tests.login('a1111111-1111-1111-1111-111111111111');
create temp table ch (id uuid);
grant all on ch to authenticated;
insert into ch select public.create_challenge('b2222222-2222-2222-2222-222222222222', 'sql-007', 'race', 300);
select tests.logout();

select tests.login('b2222222-2222-2222-2222-222222222222');
select lives_ok($$update public.challenge_entries set status = 'accepted', started_at = '2001-01-01T00:00:00Z' where user_id = 'b2222222-2222-2222-2222-222222222222'$$, 'bob accepts and says "ready" with a fake old time');
select ok((select started_at > now() - interval '1 minute' from public.challenge_entries where user_id = 'b2222222-2222-2222-2222-222222222222'), 'the server replaced the fake time with its own clock');
create temp table st (t timestamptz);
grant all on st to authenticated;
insert into st select started_at from public.challenge_entries where user_id = 'b2222222-2222-2222-2222-222222222222';
select lives_ok($$update public.challenge_entries set started_at = now() + interval '1 hour' where user_id = 'b2222222-2222-2222-2222-222222222222'$$, 'bob tries to move his start');
select is((select started_at from public.challenge_entries where user_id = 'b2222222-2222-2222-2222-222222222222'), (select t from st), 'started_at is set once');
select lives_ok($$update public.challenge_entries set status = 'finished', passed = true, solve_ms = 4000, finished_at = '2001-01-01T00:00:00Z' where user_id = 'b2222222-2222-2222-2222-222222222222'$$, 'bob finishes with a fake finish time');
select ok((select finished_at > now() - interval '1 minute' from public.challenge_entries where user_id = 'b2222222-2222-2222-2222-222222222222'), 'finished_at is the server time');
select throws_ok($$update public.challenge_entries set passed = false where user_id = 'b2222222-2222-2222-2222-222222222222'$$, 'P0001', 'entry_finished', 'a finished entry is final');
select ok(public.server_now() > now() - interval '1 minute', 'server_now returns the clock');
select tests.logout();

select * from finish();
rollback;
