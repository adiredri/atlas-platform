-- pgTAP tests for the Data Atlas backend: RLS, privileges, privacy tiers, the progress engine and the signup guard.
-- Run locally or in CI with `supabase test db` (all inside one rolled-back transaction).
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- helpers (live only inside this transaction) ----------------------------------------------------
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

-- signup tickets (what svc_issue_signup_ticket hands the signup function) ------------------------------
insert into private.signup_tickets (token, username) values ('tk-alice', 'alice'), ('tk-bob', 'bob'), ('tk-carol', 'carol'), ('tk-dave', 'dave');

-- fixtures: alice(a1) bob(b2) carol(c3) dave(d4) --------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data) values
  ('a1111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'alice@t.invalid', null, '{"username":"alice","display_name":"Alice","atlas_ticket":"tk-alice"}'),
  ('b2222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bob@t.invalid', null, '{"username":"bob","display_name":"Bob","atlas_ticket":"tk-bob"}'),
  ('c3333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'carol@t.invalid', null, '{"username":"carol","display_name":"Carol","atlas_ticket":"tk-carol"}'),
  ('d4444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dave@t.invalid', null, '{"username":"dave","display_name":"Dave","atlas_ticket":"tk-dave"}');

-- alice and bob are friends, carol has only a pending request from alice, dave is a stranger
insert into public.friendships (requester, addressee) values
  ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222'),
  ('a1111111-1111-1111-1111-111111111111', 'c3333333-3333-3333-3333-333333333333');
update public.friendships set status = 'accepted' where addressee = 'b2222222-2222-2222-2222-222222222222';

-- structure ------------------------------------------------------------------------------------------
select is((select count(*) from pg_tables t where t.schemaname = 'public' and not t.rowsecurity), 0::bigint, 'RLS is enabled on every public table');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname <> 'ping' and has_function_privilege('anon', p.oid, 'execute')),
          0::bigint, 'anon can execute no public function except ping');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'svc\_%' and has_function_privilege('authenticated', p.oid, 'execute')),
          0::bigint, 'svc_* functions are not executable by signed-in users');
select is((select count(*) from information_schema.role_table_grants g where g.table_schema = 'public' and g.grantee = 'anon'),
          0::bigint, 'anon holds no table privileges');
select throws_ok($$insert into auth.users (id, instance_id, aud, role, email) values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x@t.invalid')$$,
  'P0001', 'signup_disabled', 'auth users can only be created by the signup function (public GoTrue signup is blocked)');
select throws_ok($$insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'y@t.invalid', '{"username":"mallory","atlas_ticket":"tk-alice"}')$$,
  'P0001', 'signup_disabled', 'a ticket is one-time and bound to its username');
select is((select count(*) from private.signup_tickets), 0::bigint, 'tickets are consumed by the insert');
select is((select count(*) from public.profiles), 4::bigint, 'handle_new_user created a profile per user');
select is((select count(*) from public.profile_details), 4::bigint, 'handle_new_user created profile_details per user');

-- anonymous --------------------------------------------------------------------------------------------
select tests.anon();
select throws_ok('select * from public.profiles', '42501', null, 'anon cannot read profiles');
select throws_ok('select * from public.progress_events', '42501', null, 'anon cannot read progress events');
select is(public.ping(), 'ok', 'anon can call ping (keepalive)');
select tests.logout();

-- stranger (dave) ------------------------------------------------------------------------------------
select tests.login('d4444444-4444-4444-4444-444444444444');
select is((select count(*) from public.profiles), 4::bigint, 'a member can search public profiles');
select is((select count(*) from public.profile_details), 1::bigint, 'a stranger sees only their own profile details');
select is((select count(*) from public.profile_details where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'a stranger cannot read alice''s details');
select throws_ok($$update public.profiles set username = 'hacked' where id = 'd4444444-4444-4444-4444-444444444444'$$, '42501', null, 'username cannot be changed by the client');
select throws_ok($$insert into public.admins (user_id) values ('d4444444-4444-4444-4444-444444444444')$$, '42501', null, 'a user cannot make themselves admin');
select throws_ok($$select public.svc_rate_peek('x')$$, '42501', null, 'svc functions are denied to signed-in users');
select throws_ok($$select * from private.invite_codes$$, '42501', null, 'private tables are unreachable');
select is((select count(*) from public.profiles where id = 'a1111111-1111-1111-1111-111111111111' and display_name = 'Alice'), 1::bigint, 'public fields (display name) are visible');
select tests.logout();

-- progress events: write, derive, isolate --------------------------------------------------------------
select tests.login('a1111111-1111-1111-1111-111111111111');
select is((public.record_events('[
  {"client_event_id":"aaaaaaaa-0000-0000-0000-000000000001","kind":"lesson_completed","ref_id":"m05-l3","payload":{"module":"m05","skills":["sql"],"cards":["c1"]}},
  {"client_event_id":"aaaaaaaa-0000-0000-0000-000000000002","kind":"problem_attempt","ref_id":"sql-042","payload":{"passed":true,"ms":4000,"difficulty":"hard","lang":"sql","skill":"sql"}},
  {"client_event_id":"aaaaaaaa-0000-0000-0000-000000000003","kind":"minutes","payload":{"minutes":30}},
  {"client_event_id":"aaaaaaaa-0000-0000-0000-000000000004","kind":"nonsense","ref_id":"x"}
]'::jsonb) ->> 'inserted')::int, 3, 'record_events inserts the valid events');
select is((public.record_events('[{"client_event_id":"aaaaaaaa-0000-0000-0000-000000000003","kind":"minutes","payload":{"minutes":30}}]'::jsonb) ->> 'duplicates')::int,
  1, 'replaying an event is idempotent');
select is((select points_total from public.progress_summary), 30, 'points: lesson 10 + hard problem 20');
select is((select minutes_total from public.progress_summary), 30, 'minutes counted once despite the replay');
select is((select lessons_completed + problems_solved from public.progress_summary), 2, 'lesson and problem counted');
select is((select xp from public.skill_mastery where skill = 'sql'), 5, 'skill xp: lesson skill 3 + passed problem 2');
select is((select count(*) from public.srs_cards), 1::bigint, 'lesson completion enrolled its SRS card');
select throws_ok($$update public.progress_events set kind = 'minutes'$$, '42501', null, 'progress_events cannot be updated by clients');
select throws_ok($$delete from public.progress_events$$, '42501', null, 'progress_events cannot be deleted by clients');
select throws_ok($$insert into public.progress_events (user_id, kind, ref_id) values ('b2222222-2222-2222-2222-222222222222', 'lesson_completed', 'x')$$, '42501', null, 'a client cannot set user_id on events');
select throws_ok($$insert into public.progress_summary (user_id) values ('a1111111-1111-1111-1111-111111111111')$$, '42501', null, 'derived tables are not writable by clients');
select tests.logout();

-- weak spot lifecycle (as postgres through the trigger: three correct answers on different days close it) ----
insert into public.progress_events (user_id, kind, ref_id, payload, occurred_at) values
  ('a1111111-1111-1111-1111-111111111111', 'quiz_answer', 'q1', '{"correct":false,"skill":"sql","term":"null"}', now() - interval '5 days'),
  ('a1111111-1111-1111-1111-111111111111', 'quiz_answer', 'q2', '{"correct":true,"skill":"sql","term":"null"}', now() - interval '4 days'),
  ('a1111111-1111-1111-1111-111111111111', 'quiz_answer', 'q3', '{"correct":true,"skill":"sql","term":"null"}', now() - interval '4 days' + interval '1 minute'),
  ('a1111111-1111-1111-1111-111111111111', 'quiz_answer', 'q4', '{"correct":true,"skill":"sql","term":"null"}', now() - interval '3 days');
select is((select status from public.weak_spots where skill = 'sql' and term = 'null'), 'open', 'two correct days: weak spot still open (same-day answers count once)');
insert into public.progress_events (user_id, kind, ref_id, payload, occurred_at) values
  ('a1111111-1111-1111-1111-111111111111', 'quiz_answer', 'q5', '{"correct":true,"skill":"sql","term":"null"}', now() - interval '2 days');
select is((select status from public.weak_spots where skill = 'sql' and term = 'null'), 'closed', 'three correct answers on different days close the weak spot');
insert into public.progress_events (user_id, kind, ref_id, payload, occurred_at) values
  ('a1111111-1111-1111-1111-111111111111', 'quiz_answer', 'q6', '{"correct":false,"skill":"sql","term":"null"}', now() - interval '1 days');
select is((select status from public.weak_spots where skill = 'sql' and term = 'null'), 'open', 'a new mistake reopens a closed weak spot');
select is((select correct_days from public.weak_spots where skill = 'sql' and term = 'null'), 0, 'and resets the correct-days chain');

-- events are private: bob (a friend with privacy ''all'') still cannot read raw events or SRS cards ---------
update public.profile_details set privacy = 'all' where user_id = 'a1111111-1111-1111-1111-111111111111';
select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.progress_events where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'friends never read raw events');
select is((select count(*) from public.srs_cards where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'friends never read SRS cards');
select is((select count(*) from public.profile_details where user_id = 'a1111111-1111-1111-1111-111111111111'), 1::bigint, 'friend reads details at privacy all');
select is((select count(*) from public.attempts where user_id = 'a1111111-1111-1111-1111-111111111111'), 1::bigint, 'friend reads attempts at privacy all');
select is((select count(*) from public.weak_spots where user_id = 'a1111111-1111-1111-1111-111111111111'), 1::bigint, 'friend reads weak spots at privacy all');
select is((select count(*) from public.notes where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'friends never read notes');
select tests.logout();

-- privacy tiers ---------------------------------------------------------------------------------------
update public.profile_details set privacy = 'summary' where user_id = 'a1111111-1111-1111-1111-111111111111';
select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.progress_summary where user_id = 'a1111111-1111-1111-1111-111111111111'), 1::bigint, 'summary tier: totals visible');
select cmp_ok((select count(*) from public.skill_mastery where user_id = 'a1111111-1111-1111-1111-111111111111'), '>', 0::bigint, 'summary tier: skill levels visible');
select cmp_ok((select count(*) from public.activity_feed where user_id = 'a1111111-1111-1111-1111-111111111111'), '>', 0::bigint, 'summary tier: milestone feed visible');
select is((select count(*) from public.attempts where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'summary tier: per-problem attempts hidden');
select is((select count(*) from public.weak_spots where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'summary tier: weak spots hidden');
select tests.logout();
update public.profile_details set privacy = 'none' where user_id = 'a1111111-1111-1111-1111-111111111111';
select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.progress_summary where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'privacy none: friend sees no progress');
select is((select count(*) from public.profile_details where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'privacy none: friend sees no private profile fields');
select is((select count(*) from public.profiles where id = 'a1111111-1111-1111-1111-111111111111'), 1::bigint, 'privacy none: public fields stay visible');
select tests.logout();
update public.profile_details set privacy = 'all' where user_id = 'a1111111-1111-1111-1111-111111111111';

-- a pending request grants nothing; strangers see nothing ---------------------------------------------
select tests.login('c3333333-3333-3333-3333-333333333333');
select is((select count(*) from public.progress_summary where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'pending friendship: no progress access');
select is((select count(*) from public.profile_details where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'pending friendship: no private profile fields');
select is((select count(*) from public.notifications), 1::bigint, 'carol got the friend-request notification');
select lives_ok($$update public.friendships set status = 'accepted' where addressee = 'c3333333-3333-3333-3333-333333333333'$$, 'the addressee can accept');
select tests.logout();
select tests.login('d4444444-4444-4444-4444-444444444444');
select is((select count(*) from public.progress_summary where user_id = 'a1111111-1111-1111-1111-111111111111'), 0::bigint, 'stranger: no progress access');
select is((select count(*) from public.notifications), 0::bigint, 'stranger reads no notifications');
select is((select count(*) from public.friendships), 0::bigint, 'stranger sees no friendships');
select tests.logout();

-- the requester cannot accept their own request -----------------------------------------------------
insert into public.friendships (requester, addressee) values ('d4444444-4444-4444-4444-444444444444', 'a1111111-1111-1111-1111-111111111111');
select tests.login('d4444444-4444-4444-4444-444444444444');
update public.friendships set status = 'accepted' where requester = 'd4444444-4444-4444-4444-444444444444';
select tests.logout();
select is((select status from public.friendships where requester = 'd4444444-4444-4444-4444-444444444444'), 'pending', 'a requester cannot accept their own request');

-- discussion and chat ----------------------------------------------------------------------------------
select tests.login('a1111111-1111-1111-1111-111111111111');
select lives_ok($$insert into public.threads (kind, ref_kind, ref_id) values ('content', 'lesson', 'm05-l3')$$, 'a member opens a lesson thread');
select lives_ok($$insert into public.messages (thread_id, body) select id, 'hello friends' from public.threads where ref_id = 'm05-l3'$$, 'alice posts under the lesson');
select throws_ok($$insert into public.messages (thread_id, body, sender_id) select id, 'spoof', 'b2222222-2222-2222-2222-222222222222' from public.threads where ref_id = 'm05-l3'$$, '42501', null, 'cannot spoof the sender');
select throws_ok($$insert into public.messages (thread_id, body) select id, '   ' from public.threads where ref_id = 'm05-l3'$$, '23514', null, 'empty messages are rejected');
select throws_ok($$insert into public.messages (thread_id, body) select id, repeat('x', 2001) from public.threads where ref_id = 'm05-l3'$$, '23514', null, 'messages over 2000 characters are rejected');
select tests.logout();
select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.messages), 1::bigint, 'a friend reads the lesson discussion');
select lives_ok($$insert into public.messages (thread_id, parent_id, body) select thread_id, id, 'reply from bob' from public.messages limit 1$$, 'bob replies');
select tests.logout();
select tests.login('a1111111-1111-1111-1111-111111111111');
select is((select count(*) from public.notifications where kind = 'reply'), 1::bigint, 'alice is notified of the reply');
select tests.logout();
select tests.login('d4444444-4444-4444-4444-444444444444');
select is((select count(*) from public.messages), 0::bigint, 'a non-friend reads no discussion messages');
select throws_ok($$select public.open_direct_thread('a1111111-1111-1111-1111-111111111111')$$, '42501', 'not_friends', 'cannot open a chat with a non-friend');
select tests.logout();

select tests.login('a1111111-1111-1111-1111-111111111111');
select lives_ok($$select public.open_direct_thread('b2222222-2222-2222-2222-222222222222')$$, 'alice opens a chat with bob');
select lives_ok($$insert into public.messages (thread_id, body) select id, 'private hello' from public.threads where kind = 'direct'$$, 'alice writes in the chat');
select is((select public.open_direct_thread('b2222222-2222-2222-2222-222222222222')), (select id from public.threads where kind = 'direct'), 'the direct thread is reused');
select tests.logout();
create temp table ctx as select id as direct_id from public.threads where kind = 'direct';
grant select on ctx to public;
select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.messages m join public.threads t on t.id = m.thread_id where t.kind = 'direct'), 1::bigint, 'bob reads the chat');
select tests.logout();
select tests.login('c3333333-3333-3333-3333-333333333333');
select is((select count(*) from public.messages m join public.threads t on t.id = m.thread_id where t.kind = 'direct'), 0::bigint, 'a non-member (even a friend of alice) cannot read the chat');
select is((select count(*) from public.threads where kind = 'direct'), 0::bigint, 'nor see the thread');
select throws_ok($$insert into public.messages (thread_id, body) values ((select direct_id from ctx), 'intruder')$$, '42501', null, 'a non-member cannot post into the chat');
select tests.logout();

-- challenges: solutions open only when both finished ----------------------------------------------------
select tests.login('a1111111-1111-1111-1111-111111111111');
select lives_ok($$select public.create_challenge('b2222222-2222-2222-2222-222222222222', 'sql-042')$$, 'alice challenges bob');
select throws_ok($$select public.create_challenge('d4444444-4444-4444-4444-444444444444', 'sql-042')$$, '42501', 'not_friends', 'cannot challenge a non-friend');
select lives_ok($$insert into public.challenge_solutions (challenge_id, code, lang) select id, 'select 1', 'sql' from public.challenges$$, 'alice submits a solution');
select lives_ok($$update public.challenge_entries set status = 'finished', passed = true, solve_ms = 1000 where user_id = 'a1111111-1111-1111-1111-111111111111'$$, 'alice finishes');
select tests.logout();
select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.notifications where kind = 'challenge'), 1::bigint, 'bob was notified of the challenge');
select is((select count(*) from public.challenge_solutions), 0::bigint, 'bob cannot read alice''s solution before finishing');
select lives_ok($$update public.challenge_entries set status = 'finished', passed = true, solve_ms = 2000 where user_id = 'b2222222-2222-2222-2222-222222222222'$$, 'bob finishes');
select is((select count(*) from public.challenge_solutions), 1::bigint, 'after both finished, bob reads alice''s solution');
select lives_ok($$update public.challenge_entries set solve_ms = 1 where user_id = 'a1111111-1111-1111-1111-111111111111'$$, 'bob tries to rewrite alice''s entry (affects no rows)');
select tests.logout();
select is((select solve_ms from public.challenge_entries where user_id = 'a1111111-1111-1111-1111-111111111111'), 1000, 'alice''s entry is untouched');
select tests.login('d4444444-4444-4444-4444-444444444444');
select is((select count(*) from public.challenges), 0::bigint, 'a stranger sees no challenges');
select is((select count(*) from public.challenge_entries), 0::bigint, 'a stranger sees no challenge entries');
select tests.logout();
select is((select status from public.challenges limit 1), 'finished', 'the challenge closes once both finished');

-- kudos and shared goals ---------------------------------------------------------------------------------
select tests.login('b2222222-2222-2222-2222-222222222222');
select lives_ok($$insert into public.kudos (feed_id, to_user) select id, user_id from public.activity_feed where user_id = 'a1111111-1111-1111-1111-111111111111' limit 1$$, 'a friend gives kudos');
select tests.logout();
select tests.login('d4444444-4444-4444-4444-444444444444');
select throws_ok($$insert into public.kudos (feed_id, to_user) select 1, 'a1111111-1111-1111-1111-111111111111'$$, '42501', null, 'a stranger cannot give kudos');
select throws_ok($$insert into public.shared_goals (partner_id, title) values ('a1111111-1111-1111-1111-111111111111', 'x')$$, '42501', null, 'a goal needs an accepted friend');
select tests.logout();
select tests.login('a1111111-1111-1111-1111-111111111111');
select is((select count(*) from public.notifications where kind = 'kudos'), 1::bigint, 'alice was notified of the kudos');
select lives_ok($$insert into public.shared_goals (partner_id, title, target_kind, target_ref) values ('b2222222-2222-2222-2222-222222222222', 'module 6 by Thursday', 'module', 'm06')$$, 'alice proposes a shared goal');
update public.shared_goals set status = 'active';
select is((select status from public.shared_goals), 'pending', 'the creator cannot accept their own goal');
select tests.logout();
select tests.login('b2222222-2222-2222-2222-222222222222');
select lives_ok($$update public.shared_goals set status = 'active'$$, 'the partner accepts');
select tests.logout();
select is((select status from public.shared_goals), 'active', 'goal is active after acceptance');

-- rate limiting and invites (service functions) -------------------------------------------------------------
select is(public.svc_rate_hit('t:login', 3, 60, 600), 0, 'hit 1 is allowed');
select is(public.svc_rate_hit('t:login', 3, 60, 600), 0, 'hit 2 is allowed');
select cmp_ok(public.svc_rate_hit('t:login', 3, 60, 600), '>', 0, 'hit 3 locks the bucket');
select cmp_ok(public.svc_rate_peek('t:login'), '>', 0, 'peek reports the lock');
select lives_ok($$select public.svc_rate_clear('t:login')$$, 'clear releases it');
select is(public.svc_rate_peek('t:login'), 0, 'bucket is open after clear');
select lives_ok($$select public.svc_insert_invite('TEST-CODE-0001', null, 1, null, 'test', false, null)$$, 'invite created');
select is((public.svc_claim_invite('TEST-CODE-0001', 'erin') ->> 'ok')::boolean, true, 'first claim works');
select is((public.svc_claim_invite('TEST-CODE-0001', 'frank') ->> 'ok')::boolean, false, 'a single-use invite cannot be claimed twice');
select lives_ok($$select public.svc_insert_invite('TEST-ADMN-0001', null, 1, null, 'admin', true, 'adir')$$, 'reserved admin invite created');
select is((public.svc_claim_invite('TEST-ADMN-0001', 'mallory') ->> 'ok')::boolean, false, 'a reserved invite is refused for another username');
select is((public.svc_claim_invite('TEST-ADMN-0001', 'adir') ->> 'grants_admin')::boolean, true, 'the reserved username gets admin');
select lives_ok($$select public.svc_insert_invite('TEST-OLD-00001', null, 1, now() - interval '1 day', 'expired', false, null)$$, 'expired invite created');
select is((public.svc_claim_invite('TEST-OLD-00001', 'gina') ->> 'ok')::boolean, false, 'expired invites are refused');


-- display preferences: one private row per user ----------------------------------------------------------
select tests.login('a1111111-1111-1111-1111-111111111111');
select lives_ok($$insert into public.user_preferences (preferences) values ('{"theme":"dark","textScale":130}')$$, 'alice saves her preferences');
select lives_ok($$update public.user_preferences set preferences = '{"theme":"light"}'$$, 'alice updates them');
select throws_ok($$insert into public.user_preferences (user_id, preferences) values ('b2222222-2222-2222-2222-222222222222', '{}')$$, '42501', null, 'alice cannot write bob''s preferences');
select throws_ok($$update public.user_preferences set preferences = '[1]'$$, '23514', null, 'preferences must be a JSON object');
select tests.logout();
select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.user_preferences), 0::bigint, 'a friend cannot read alice''s preferences');
select tests.logout();
select tests.anon();
select throws_ok('select * from public.user_preferences', '42501', null, 'anon cannot read preferences');
select tests.logout();

-- gaps notebook ---------------------------------------------------------------------------------------------
insert into public.admins (user_id) values ('c3333333-3333-3333-3333-333333333333');
select tests.login('a1111111-1111-1111-1111-111111111111');
select lives_ok($$insert into public.gap_notes (id, kind, text, page_ref, quote) values ('00000000-0000-4000-8000-000000000001', 'term', 'what is a watermark?', '/lesson/m05-l3#intro', 'watermark')$$, 'alice saves a draft');
select lives_ok($$insert into public.gap_notes (id, kind, text) values ('00000000-0000-4000-8000-000000000002', 'idea', 'a cheat sheet for window functions')$$, 'alice saves a second draft');
select lives_ok($$insert into public.gap_notes (id, kind, text, status) values ('00000000-0000-4000-8000-000000000003', 'unclear', 'the lineage explanation lost me', 'sent')$$, 'alice sends a note directly');
select is((select sent_at is not null from public.gap_notes where id = '00000000-0000-4000-8000-000000000003'), true, 'sending stamps sent_at');
select is((select sent_at is null from public.gap_notes where id = '00000000-0000-4000-8000-000000000001'), true, 'a draft has no sent_at');
select throws_ok($$insert into public.gap_notes (kind, text, status) values ('term', 'x', 'added')$$, '42501', null, 'a user cannot create a note that is already decided');
select throws_ok($$insert into public.gap_notes (kind, text) values ('term', '   ')$$, '23514', null, 'blank text is refused');
select throws_ok($$insert into public.gap_notes (kind, text) values ('term', repeat('x', 1001))$$, '23514', null, 'text over 1000 characters is refused');
select throws_ok($$insert into public.gap_notes (kind, text) values ('term', E'bad\x01byte')$$, '23514', null, 'control characters are refused');
select throws_ok($$insert into public.gap_notes (kind, text) values ('weird', 'x')$$, '23514', null, 'unknown kinds are refused');
select throws_ok($$insert into public.gap_notes (kind, text, page_ref) values ('term', 'x', 'https://evil.example/')$$, '23514', null, 'page_ref must be a site path');
select throws_ok($$insert into public.gap_notes (kind, text, admin_note) values ('bug', 'typo', 'forged')$$, '42501', null, 'a user cannot pre-fill the admin note');
select throws_ok($$insert into public.gap_notes (kind, text, resolved_ref) values ('bug', 'typo', '/term/forged')$$, '42501', null, 'a user cannot pre-fill the resolved link');
select lives_ok($$insert into public.gap_notes (id, kind, text) values ('00000000-0000-4000-8000-000000000004', 'bug', 'typo on the home page')$$, 'alice saves a throwaway draft');
select lives_ok($$update public.gap_notes set text = 'what is a watermark in streaming?' where id = '00000000-0000-4000-8000-000000000001'$$, 'a draft can be edited');
select lives_ok($$update public.gap_notes set status = 'sent' where id = '00000000-0000-4000-8000-000000000001'$$, 'a draft can be sent');
select is((select sent_at is not null from public.gap_notes where id = '00000000-0000-4000-8000-000000000001'), true, 'sent_at is stamped when a draft is sent');
select lives_ok($$update public.gap_notes set text = 'rewritten after sending' where id = '00000000-0000-4000-8000-000000000001'$$, 'editing a sent note affects no rows');
select is((select text from public.gap_notes where id = '00000000-0000-4000-8000-000000000001'), 'what is a watermark in streaming?', 'a sent note cannot be edited by its owner');
select throws_ok($$update public.gap_notes set status = 'added' where id = '00000000-0000-4000-8000-000000000002'$$, '42501', null, 'a user cannot decide their own note');
select throws_ok($$update public.gap_notes set admin_note = 'ok' where id = '00000000-0000-4000-8000-000000000002'$$, '42501', null, 'a user cannot write the admin note');
select lives_ok($$delete from public.gap_notes where id = '00000000-0000-4000-8000-000000000003'$$, 'deleting a sent note affects no rows');
select is((select count(*) from public.gap_notes where id = '00000000-0000-4000-8000-000000000003'), 1::bigint, 'a sent note cannot be deleted by its owner');
select lives_ok($$delete from public.gap_notes where id = '00000000-0000-4000-8000-000000000004'$$, 'a draft can be deleted');
select is((select count(*) from public.gap_notes), 3::bigint, 'alice sees her three remaining notes');
select tests.logout();

select tests.login('b2222222-2222-2222-2222-222222222222');
select is((select count(*) from public.gap_notes), 0::bigint, 'a friend sees none of alice''s notes');
select tests.logout();
select tests.login('d4444444-4444-4444-4444-444444444444');
select is((select count(*) from public.gap_notes), 0::bigint, 'a stranger sees none of alice''s notes');
select tests.logout();
select tests.login('c3333333-3333-3333-3333-333333333333');
select is((select count(*) from public.gap_notes), 2::bigint, 'the admin sees sent notes only (not the draft)');
select lives_ok($$update public.gap_notes set status = 'added'$$, 'the admin cannot change status through the table');
select is((select count(*) from public.gap_notes where status = 'added'), 0::bigint, 'nothing changed');
select tests.logout();
select tests.anon();
select throws_ok('select * from public.gap_notes', '42501', null, 'anon cannot read gap notes');
select tests.logout();

-- gap-admin service functions
select is((select count(*) from public.svc_gap_list()), 2::bigint, 'svc_gap_list returns the sent notes');
select is((select count(*) from public.svc_gap_list('in_progress')), 0::bigint, 'and can filter by status');
select is(public.svc_gap_merge(array['00000000-0000-4000-8000-000000000003']::uuid[], '00000000-0000-4000-8000-000000000001'), 1, 'a note is grouped under another');
select throws_ok($$select public.svc_gap_merge(array['00000000-0000-4000-8000-000000000001']::uuid[], '00000000-0000-4000-8000-000000000003')$$, 'P0001', 'invalid_target', 'a duplicate cannot be the group target');
select throws_ok($$select public.svc_gap_set_status('00000000-0000-4000-8000-000000000001', 'draft', null, null)$$, 'P0001', 'invalid_status', 'draft is not a status the admin can set');
select is(public.svc_gap_set_status('00000000-0000-4000-8000-000000000001', 'added', 'נוסף למילון', '/term/watermark'), 2, 'deciding the representative decides its duplicates too');
select tests.login('a1111111-1111-1111-1111-111111111111');
select is((select count(*) from public.notifications where kind = 'gap_added'), 2::bigint, 'alice is notified for each added note');
select is((select resolved_ref from public.gap_notes where id = '00000000-0000-4000-8000-000000000003'), '/term/watermark', 'the link to what was created is stored');
select is((select admin_note from public.gap_notes where id = '00000000-0000-4000-8000-000000000001'), 'נוסף למילון', 'alice reads the admin note');
select tests.logout();
select is(public.svc_gap_set_status('00000000-0000-4000-8000-000000000001', 'rejected', 'מחוץ לתחום', 'https://evil.example'), 2, 'a note can be rejected later');
select tests.login('a1111111-1111-1111-1111-111111111111');
select is((select count(*) from public.notifications where kind = 'gap_update'), 2::bigint, 'rejections notify with their own kind');
select is((select resolved_ref from public.gap_notes where id = '00000000-0000-4000-8000-000000000001'), null, 'only site paths are kept as links');
select lives_ok($$delete from public.gap_notes where id = '00000000-0000-4000-8000-000000000001'$$, 'a rejected note can be deleted by its owner');
select is((select count(*) from public.gap_notes where id = '00000000-0000-4000-8000-000000000001'), 0::bigint, 'and it is gone');
select tests.logout();

-- the rate limit: 30 new notes an hour
select tests.login('d4444444-4444-4444-4444-444444444444');
select lives_ok($$insert into public.gap_notes (kind, text) select 'idea', 'n' || g from generate_series(1, 30) g$$, 'thirty notes in an hour are fine');
select throws_ok($$insert into public.gap_notes (kind, text) values ('idea', 'one too many')$$, 'P0001', 'gap_rate_limited', 'the thirty-first is refused');
select tests.logout();

select * from finish();
rollback;
