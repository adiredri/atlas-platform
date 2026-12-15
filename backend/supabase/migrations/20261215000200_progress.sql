-- Data Atlas backend, migration 2: progress event log and derived state.
--
-- progress_events is the append-only "Bronze" log written by the client. Everything else in this file is "Silver/Gold":
-- tables maintained by the trigger private.apply_progress_event(), never written directly by clients.

create table public.progress_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_event_id uuid not null default gen_random_uuid(),
  kind text not null check (kind in ('lesson_completed', 'quiz_answer', 'hint_opened', 'problem_attempt', 'srs_review', 'minutes')),
  ref_id text check (ref_id is null or ref_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 2000),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint progress_events_ref_required check (kind = 'minutes' or ref_id is not null),
  constraint progress_events_idempotency unique (user_id, client_event_id)
);
create index progress_events_user_time_idx on public.progress_events (user_id, occurred_at desc);

-- Derived tables ---------------------------------------------------------------------------------

create table public.progress_summary (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  lessons_completed integer not null default 0,
  problems_solved integer not null default 0,
  minutes_total integer not null default 0,
  points_total integer not null default 0,
  streak_current integer not null default 0,   -- as of last_active_date; treat as 0 when last_active_date < today - 1 (user's timezone)
  streak_best integer not null default 0,
  last_active_date date,
  updated_at timestamptz not null default now()
);

create table public.weekly_stats (
  user_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,                    -- Monday of the week in the user's timezone
  minutes integer not null default 0,
  lessons integer not null default 0,
  problems integer not null default 0,
  points integer not null default 0,
  primary key (user_id, week_start)
);

create table public.lesson_state (
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id text not null,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  first_completed_at timestamptz,
  last_completed_at timestamptz,
  times_completed integer not null default 0,
  quiz_correct integer not null default 0,
  quiz_total integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table public.attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  problem_id text not null,
  attempts_count integer not null default 0,
  hints_opened integer not null default 0,
  passed boolean not null default false,
  first_passed_at timestamptz,
  best_ms integer,
  total_ms bigint not null default 0,
  difficulty text check (difficulty in ('easy', 'medium', 'hard')),
  lang text check (lang in ('sql', 'python')),
  last_attempt_at timestamptz,
  primary key (user_id, problem_id)
);

create table public.srs_cards (
  user_id uuid not null references public.profiles (id) on delete cascade,
  card_id text not null,
  box smallint not null default 1 check (box between 1 and 5),
  due_at timestamptz not null default now(),
  reviews integer not null default 0,
  lapses integer not null default 0,
  last_reviewed_at timestamptz,
  primary key (user_id, card_id)
);
create index srs_cards_due_idx on public.srs_cards (user_id, due_at);

create table public.skill_mastery (
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill text not null,
  xp integer not null default 0,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  level smallint generated always as (
    case when xp >= 100 then 4 when xp >= 50 then 3 when xp >= 20 then 2 when xp >= 5 then 1 else 0 end
  ) stored,
  updated_at timestamptz not null default now(),
  primary key (user_id, skill)
);

create table public.weak_spots (
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill text not null,
  term text not null default '',
  score integer not null default 0,
  wrong_count integer not null default 0,
  hint_count integer not null default 0,
  lapse_count integer not null default 0,
  correct_days integer not null default 0,     -- consecutive correct answers on different days; the spot closes at 3
  last_correct_day date,
  status text not null default 'open' check (status in ('open', 'closed')),
  last_event_at timestamptz not null default now(),
  closed_at timestamptz,
  primary key (user_id, skill, term)
);
create index weak_spots_open_idx on public.weak_spots (user_id, score desc) where status = 'open';

create table public.activity_feed (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('lesson_completed', 'module_completed', 'problem_solved', 'streak_milestone')),
  ref_id text,
  meta jsonb not null default '{}'::jsonb check (octet_length(meta::text) <= 500),
  created_at timestamptz not null default now()
);
create index activity_feed_user_idx on public.activity_feed (user_id, created_at desc);

-- Helpers ----------------------------------------------------------------------------------------

create or replace function private.weak_bump(p_user uuid, p_skill text, p_term text, p_kind text, p_weight integer, p_at timestamptz)
returns void language sql security definer set search_path = '' as $$
  insert into public.weak_spots as w (user_id, skill, term, score, wrong_count, hint_count, lapse_count, last_event_at)
  values (p_user, p_skill, coalesce(p_term, ''), p_weight,
    case when p_kind = 'wrong' then 1 else 0 end, case when p_kind = 'hint' then 1 else 0 end,
    case when p_kind = 'lapse' then 1 else 0 end, p_at)
  on conflict (user_id, skill, term) do update set
    score = w.score + p_weight,
    wrong_count = w.wrong_count + case when p_kind = 'wrong' then 1 else 0 end,
    hint_count = w.hint_count + case when p_kind = 'hint' then 1 else 0 end,
    lapse_count = w.lapse_count + case when p_kind = 'lapse' then 1 else 0 end,
    -- a wrong answer, hint or lapse reopens a closed spot and breaks the correct-days chain
    correct_days = 0, status = 'open', closed_at = null,
    last_event_at = greatest(w.last_event_at, p_at)
$$;

create or replace function private.weak_note_correct(p_user uuid, p_skill text, p_term text, p_day date)
returns void language sql security definer set search_path = '' as $$
  update public.weak_spots w set
    correct_days = w.correct_days + 1,
    last_correct_day = p_day,
    status = case when w.correct_days + 1 >= 3 then 'closed' else 'open' end,
    closed_at = case when w.correct_days + 1 >= 3 then now() else null end
  where w.user_id = p_user and w.skill = p_skill and w.term = coalesce(p_term, '') and w.status = 'open'
    and (w.last_correct_day is null or w.last_correct_day < p_day)
$$;

create or replace function private.skill_xp(p_user uuid, p_skill text, p_xp integer, p_correct boolean, p_wrong boolean)
returns void language sql security definer set search_path = '' as $$
  insert into public.skill_mastery as s (user_id, skill, xp, correct_count, wrong_count)
  values (p_user, p_skill, p_xp, case when p_correct then 1 else 0 end, case when p_wrong then 1 else 0 end)
  on conflict (user_id, skill) do update set
    xp = s.xp + p_xp,
    correct_count = s.correct_count + case when p_correct then 1 else 0 end,
    wrong_count = s.wrong_count + case when p_wrong then 1 else 0 end,
    updated_at = now()
$$;

-- Clamp client clocks: no events from the future, none older than 90 days.
create or replace function private.progress_event_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.occurred_at := least(greatest(coalesce(new.occurred_at, now()), now() - interval '90 days'), now() + interval '5 minutes');
  new.created_at := now();
  return new;
end $$;
create trigger progress_events_before_insert before insert on public.progress_events
  for each row execute function private.progress_event_before_insert();

create or replace function private.progress_events_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'progress_events is append-only' using errcode = 'P0001';
end $$;
create trigger progress_events_no_update before update on public.progress_events
  for each row execute function private.progress_events_immutable();

-- The derivation engine ---------------------------------------------------------------------------
-- Points: lesson 10 (first completion), problem 5/10/20 (first pass by difficulty), correct on-time SRS review 2.
-- Skill XP: correct quiz +1, passed problem +2, correct SRS +1, skill listed in a completed lesson +3.
-- Leitner intervals by box: 1, 2, 4, 8, 16 days.
create or replace function private.apply_progress_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb := new.payload;
  v_tz text;
  v_day date;
  v_week date;
  v_skill text := private.clean_id(p ->> 'skill');
  v_term text := private.clean_id(p ->> 'term');
  v_correct boolean := coalesce(p ->> 'correct' = 'true', false);
  v_points integer := 0;
  v_minutes integer := 0;
  v_lessons integer := 0;
  v_problems integer := 0;
  v_first boolean;
  v_item text;
  v_last date;
  v_streak integer;
  v_new_streak integer;
  v_difficulty text;
  v_lang text;
  v_passed boolean;
  v_ms integer;
  v_was_passed boolean;
  v_box integer;
  v_due timestamptz;
  v_exists boolean;
begin
  select d.timezone into v_tz from public.profile_details d where d.user_id = new.user_id;
  v_tz := coalesce(v_tz, 'UTC');
  v_day := (new.occurred_at at time zone v_tz)::date;
  v_week := date_trunc('week', v_day)::date;

  if new.kind = 'lesson_completed' then
    insert into public.lesson_state as l (user_id, lesson_id, status, first_completed_at, last_completed_at, times_completed)
    values (new.user_id, new.ref_id, 'completed', new.occurred_at, new.occurred_at, 1)
    on conflict (user_id, lesson_id) do update set
      status = 'completed',
      first_completed_at = coalesce(l.first_completed_at, excluded.first_completed_at),
      last_completed_at = greatest(l.last_completed_at, excluded.last_completed_at),
      times_completed = l.times_completed + 1,
      updated_at = now()
    returning (l.times_completed = 1) into v_first;
    -- an in_progress row created by quiz answers has times_completed = 0, so "= 1" also marks its first completion
    if v_first then
      v_points := 10;
      v_lessons := 1;
      insert into public.activity_feed (user_id, kind, ref_id, meta, created_at)
      values (new.user_id, 'lesson_completed', new.ref_id, jsonb_build_object('module', left(p ->> 'module', 40)), new.occurred_at);
      if p ->> 'module_done' = 'true' and p ->> 'module' is not null then
        insert into public.activity_feed (user_id, kind, ref_id, meta, created_at)
        values (new.user_id, 'module_completed', left(p ->> 'module', 40), '{}'::jsonb, new.occurred_at);
      end if;
      if jsonb_typeof(p -> 'skills') = 'array' then
        for v_item in select private.clean_id(x) from jsonb_array_elements_text(p -> 'skills') x limit 10 loop
          if v_item is not null then
            perform private.skill_xp(new.user_id, v_item, 3, false, false);
          end if;
        end loop;
      end if;
      if jsonb_typeof(p -> 'cards') = 'array' then
        for v_item in select left(x, 96) from jsonb_array_elements_text(p -> 'cards') x limit 20 loop
          if v_item ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$' then
            insert into public.srs_cards (user_id, card_id, due_at) values (new.user_id, v_item, new.occurred_at + interval '1 day')
            on conflict do nothing;
          end if;
        end loop;
      end if;
    end if;

  elsif new.kind = 'quiz_answer' then
    if private.clean_id(p ->> 'lesson') is not null then
      insert into public.lesson_state as l (user_id, lesson_id, quiz_correct, quiz_total)
      values (new.user_id, p ->> 'lesson', case when v_correct then 1 else 0 end, 1)
      on conflict (user_id, lesson_id) do update set
        quiz_correct = l.quiz_correct + case when v_correct then 1 else 0 end,
        quiz_total = l.quiz_total + 1, updated_at = now();
    end if;
    if v_skill is not null then
      perform private.skill_xp(new.user_id, v_skill, case when v_correct then 1 else 0 end, v_correct, not v_correct);
      if v_correct then
        perform private.weak_note_correct(new.user_id, v_skill, v_term, v_day);
      else
        perform private.weak_bump(new.user_id, v_skill, v_term, 'wrong', 2, new.occurred_at);
      end if;
    end if;

  elsif new.kind = 'hint_opened' then
    if p ->> 'context' = 'problem' then
      insert into public.attempts as a (user_id, problem_id, hints_opened) values (new.user_id, new.ref_id, 1)
      on conflict (user_id, problem_id) do update set hints_opened = a.hints_opened + 1;
    end if;
    if v_skill is not null then
      perform private.weak_bump(new.user_id, v_skill, v_term, 'hint', 1, new.occurred_at);
    end if;

  elsif new.kind = 'problem_attempt' then
    v_passed := coalesce(p ->> 'passed' = 'true', false);
    v_difficulty := case when p ->> 'difficulty' in ('easy', 'medium', 'hard') then p ->> 'difficulty' end;
    v_lang := case when p ->> 'lang' in ('sql', 'python') then p ->> 'lang' end;
    v_ms := case when p ->> 'ms' ~ '^[0-9]{1,9}$' then (p ->> 'ms')::integer end;
    select a.passed into v_was_passed from public.attempts a where a.user_id = new.user_id and a.problem_id = new.ref_id;
    insert into public.attempts as a (user_id, problem_id, attempts_count, passed, first_passed_at, best_ms, total_ms, difficulty, lang, last_attempt_at)
    values (new.user_id, new.ref_id, 1, v_passed, case when v_passed then new.occurred_at end,
      case when v_passed then v_ms end, coalesce(v_ms, 0), v_difficulty, v_lang, new.occurred_at)
    on conflict (user_id, problem_id) do update set
      attempts_count = a.attempts_count + 1,
      passed = a.passed or v_passed,
      first_passed_at = coalesce(a.first_passed_at, case when v_passed then new.occurred_at end),
      best_ms = case when v_passed and v_ms is not null then least(coalesce(a.best_ms, v_ms), v_ms) else a.best_ms end,
      total_ms = a.total_ms + coalesce(v_ms, 0),
      difficulty = coalesce(a.difficulty, v_difficulty),
      lang = coalesce(a.lang, v_lang),
      last_attempt_at = greatest(a.last_attempt_at, new.occurred_at);
    if v_passed and not coalesce(v_was_passed, false) then
      v_problems := 1;
      v_points := case v_difficulty when 'hard' then 20 when 'medium' then 10 else 5 end;
      insert into public.activity_feed (user_id, kind, ref_id, meta, created_at)
      values (new.user_id, 'problem_solved', new.ref_id,
        jsonb_build_object('difficulty', coalesce(v_difficulty, 'easy'), 'lang', v_lang), new.occurred_at);
    end if;
    if v_skill is not null then
      if v_passed then
        perform private.skill_xp(new.user_id, v_skill, 2, true, false);
        perform private.weak_note_correct(new.user_id, v_skill, v_term, v_day);
      else
        perform private.skill_xp(new.user_id, v_skill, 0, false, true);
        perform private.weak_bump(new.user_id, v_skill, v_term, 'wrong', 1, new.occurred_at);
      end if;
    end if;

  elsif new.kind = 'srs_review' then
    select c.box, c.due_at, true into v_box, v_due, v_exists from public.srs_cards c
    where c.user_id = new.user_id and c.card_id = new.ref_id;
    v_exists := coalesce(v_exists, false);
    v_box := case when v_correct then least(coalesce(v_box, 1) + case when v_exists then 1 else 0 end, 5) else 1 end;
    insert into public.srs_cards as c (user_id, card_id, box, due_at, reviews, lapses, last_reviewed_at)
    values (new.user_id, new.ref_id, v_box,
      new.occurred_at + make_interval(days => (array[1, 2, 4, 8, 16])[v_box]), 1, case when v_correct then 0 else 1 end, new.occurred_at)
    on conflict (user_id, card_id) do update set
      box = v_box,
      due_at = new.occurred_at + make_interval(days => (array[1, 2, 4, 8, 16])[v_box]),
      reviews = c.reviews + 1,
      lapses = c.lapses + case when v_correct then 0 else 1 end,
      last_reviewed_at = new.occurred_at;
    if v_correct and v_exists and v_due <= new.occurred_at then
      v_points := 2;
    end if;
    if v_skill is not null then
      if v_correct then
        perform private.skill_xp(new.user_id, v_skill, 1, true, false);
        perform private.weak_note_correct(new.user_id, v_skill, v_term, v_day);
      else
        perform private.skill_xp(new.user_id, v_skill, 0, false, true);
        perform private.weak_bump(new.user_id, v_skill, v_term, 'lapse', 2, new.occurred_at);
      end if;
    end if;

  elsif new.kind = 'minutes' then
    v_minutes := case when p ->> 'minutes' ~ '^[0-9]{1,3}$' then least((p ->> 'minutes')::integer, 240) else 0 end;
  end if;

  -- summary and streak
  insert into public.progress_summary (user_id) values (new.user_id) on conflict do nothing;
  select s.last_active_date, s.streak_current into v_last, v_streak from public.progress_summary s where s.user_id = new.user_id for update;
  if v_last is null or v_day > v_last then
    v_new_streak := case when v_last = v_day - 1 then v_streak + 1 else 1 end;
    update public.progress_summary set last_active_date = v_day, streak_current = v_new_streak,
      streak_best = greatest(streak_best, v_new_streak) where user_id = new.user_id;
    if v_new_streak in (7, 14, 30, 60, 100, 365) then
      insert into public.activity_feed (user_id, kind, ref_id, meta, created_at)
      values (new.user_id, 'streak_milestone', null, jsonb_build_object('days', v_new_streak), new.occurred_at);
    end if;
  end if;
  update public.progress_summary set
    lessons_completed = lessons_completed + v_lessons,
    problems_solved = problems_solved + v_problems,
    minutes_total = minutes_total + v_minutes,
    points_total = points_total + v_points,
    updated_at = now()
  where user_id = new.user_id;

  insert into public.weekly_stats as w (user_id, week_start, minutes, lessons, problems, points)
  values (new.user_id, v_week, v_minutes, v_lessons, v_problems, v_points)
  on conflict (user_id, week_start) do update set
    minutes = w.minutes + v_minutes, lessons = w.lessons + v_lessons,
    problems = w.problems + v_problems, points = w.points + v_points;

  return new;
end $$;
create trigger progress_events_apply after insert on public.progress_events
  for each row execute function private.apply_progress_event();

create or replace function private.safe_timestamptz(p text) returns timestamptz
language plpgsql immutable set search_path = '' as $$
begin
  return p::timestamptz;
exception when others then
  return null;
end $$;

-- Batch ingest for the offline queue: one bad event never blocks the others.
-- Returns {"inserted": n, "duplicates": n, "rejected": [client_event_id, ...]}.
create or replace function public.record_events(p_events jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  e jsonb;
  v_ins integer := 0;
  v_dup integer := 0;
  v_rejected jsonb := '[]'::jsonb;
  v_id uuid;
  v_rows integer;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) > 200 then
    raise exception 'invalid_batch' using errcode = '22023';
  end if;
  for e in
    select x from jsonb_array_elements(p_events) x
    order by private.safe_timestamptz(x ->> 'occurred_at') nulls last
  loop
    begin
      v_id := (e ->> 'client_event_id')::uuid;
      -- user_id is not in the column list on purpose: clients may not set it, the column default is auth.uid()
      insert into public.progress_events (client_event_id, kind, ref_id, payload, occurred_at)
      values (v_id, e ->> 'kind', e ->> 'ref_id', coalesce(e -> 'payload', '{}'::jsonb),
        coalesce(private.safe_timestamptz(e ->> 'occurred_at'), now()))
      on conflict (user_id, client_event_id) do nothing;
      get diagnostics v_rows = row_count;
      if v_rows = 1 then v_ins := v_ins + 1; else v_dup := v_dup + 1; end if;
    exception when others then
      v_rejected := v_rejected || to_jsonb(coalesce(e ->> 'client_event_id', 'unknown'));
    end;
  end loop;
  return jsonb_build_object('inserted', v_ins, 'duplicates', v_dup, 'rejected', v_rejected);
end $$;

-- RLS ----------------------------------------------------------------------------------------------
alter table public.progress_events enable row level security;
alter table public.progress_summary enable row level security;
alter table public.weekly_stats enable row level security;
alter table public.lesson_state enable row level security;
alter table public.attempts enable row level security;
alter table public.srs_cards enable row level security;
alter table public.skill_mastery enable row level security;
alter table public.weak_spots enable row level security;
alter table public.activity_feed enable row level security;

revoke all on public.progress_events, public.progress_summary, public.weekly_stats, public.lesson_state, public.attempts,
  public.srs_cards, public.skill_mastery, public.weak_spots, public.activity_feed from anon, authenticated;

-- Raw events and spaced-repetition cards are private to the owner.
create policy progress_events_select_own on public.progress_events for select to authenticated using (user_id = (select auth.uid()));
create policy progress_events_insert_own on public.progress_events for insert to authenticated with check (user_id = (select auth.uid()));
grant select on public.progress_events to authenticated;
grant insert (client_event_id, kind, ref_id, payload, occurred_at) on public.progress_events to authenticated;

create policy srs_cards_select_own on public.srs_cards for select to authenticated using (user_id = (select auth.uid()));
grant select on public.srs_cards to authenticated;

-- Summary tier (friends with privacy 'summary' or 'all'): totals, weekly pace, skill levels, milestone feed.
create policy progress_summary_select on public.progress_summary for select to authenticated using (private.can_view(user_id, 1));
create policy weekly_stats_select on public.weekly_stats for select to authenticated using (private.can_view(user_id, 1));
create policy skill_mastery_select on public.skill_mastery for select to authenticated using (private.can_view(user_id, 1));
create policy activity_feed_select on public.activity_feed for select to authenticated using (private.can_view(user_id, 1));
-- Detail tier (friends with privacy 'all'): per-lesson and per-problem state, weak spots.
create policy lesson_state_select on public.lesson_state for select to authenticated using (private.can_view(user_id, 2));
create policy attempts_select on public.attempts for select to authenticated using (private.can_view(user_id, 2));
create policy weak_spots_select on public.weak_spots for select to authenticated using (private.can_view(user_id, 2));
grant select on public.progress_summary, public.weekly_stats, public.skill_mastery, public.activity_feed,
  public.lesson_state, public.attempts, public.weak_spots to authenticated;

revoke all on function private.weak_bump(uuid, text, text, text, integer, timestamptz), private.weak_note_correct(uuid, text, text, date),
  private.skill_xp(uuid, text, integer, boolean, boolean), private.progress_event_before_insert(),
  private.progress_events_immutable(), private.apply_progress_event(), private.safe_timestamptz(text) from public, anon;
grant execute on function private.safe_timestamptz(text) to authenticated;
revoke all on function public.record_events(jsonb) from public, anon;
grant execute on function public.record_events(jsonb) to authenticated;
