# Data Atlas schema: the contract for every workstream

All tables are in `public`, RLS is on everywhere, `anon` has no access. A signed-in client uses the typed Supabase client in
`site/src/platform/`. "Friend" means an accepted row in `friendships`. Privacy tiers come from `profile_details.privacy`:
`none` < `summary` < `all`.

## Who sees what

| Data | Owner | Friend, privacy `summary` | Friend, privacy `all` | Stranger / pending |
|---|---|---|---|---|
| `profiles` (username, display_name, avatar) | yes | yes | yes | yes (any signed-in member, for search) |
| `profile_details` (bio, roles, goals, privacy, study time, timezone) | yes | yes | yes | no |
| `progress_summary`, `weekly_stats`, `skill_mastery`, `activity_feed` | yes | yes | yes | no |
| `lesson_state`, `attempts`, `weak_spots` | yes | no | yes | no |
| `progress_events`, `srs_cards`, `notes`, `bookmarks`, `resume_state` | yes | no | no | no |
| `friendships`, `notifications`, `kudos` (sent or received) | own rows | | | no |
| `user_preferences`, `gap_notes` | yes | no | no | no (admin reads sent `gap_notes`) |
| Lesson/problem discussion `messages` | author | yes (friends of the author) | yes | no |
| Direct `messages` | members only | | | no |
| `challenges`, `challenge_entries` | participants | participants only; weekly challenges: all members, entries by tier | | no |
| `challenge_solutions` | author; the other participant once **both** finished | | | no |

Friends with privacy `none` see only the public `profiles` fields. Admin-only data (`admins`, invite codes, recovery hashes, rate
limits) is not readable by clients at all; use the Edge Functions.

## Tables
**Accounts:** `profiles(id, username, display_name, avatar)`, `profile_details(user_id, bio, role_current, role_target,
weekly_goal_minutes, weekly_goal_lessons, privacy, study_day, study_time, timezone)`, `admins`. Clients may update `display_name`,
`avatar` and the detail columns; never `username`. Avatars are preset ids `a01`..`a24` for now.

**Friends:** `friendships(requester, addressee, status pending|accepted)`. Insert `{addressee}` to request. The addressee updates
`status` to `accepted`. Either side deletes to cancel or unfriend. At most 25 pending outgoing requests.

**Progress (written only through events):** `progress_events` is append-only. Use `rpc('record_events', {p_events: [...]})`
(max 200 per call): it ignores replays (same `client_event_id`) and returns `{inserted, duplicates, rejected}` where `rejected` lists
the `client_event_id`s that were invalid, so an offline queue can drop poison events and keep going.

Event contract (`kind`, `ref_id`, `payload`; `occurred_at` optional, clamped to the last 90 days and at most 5 minutes ahead):

| kind | ref_id | payload |
|---|---|---|
| `lesson_completed` | lesson id | `module?`, `module_done?: bool`, `skills?: string[≤10]`, `cards?: string[≤20]` (card ids to enrol in spaced repetition) |
| `quiz_answer` | question id | `lesson?`, `correct: bool`, `skill?`, `term?` |
| `hint_opened` | problem or question id | `context?: 'problem'`, `skill?`, `term?` |
| `problem_attempt` | problem id | `passed: bool`, `ms?: int`, `difficulty?: easy\|medium\|hard`, `lang?: sql\|python`, `skill?`, `term?` |
| `srs_review` | card id | `correct: bool`, `skill?`, `term?` |
| `minutes` | none | `minutes: 1..240` |

`skill` and `term` are lowercase slugs (`^[a-z0-9][a-z0-9_.:-]{0,47}$`); anything else is ignored. Ids match `^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$`.

Derived (read-only for clients):
- `progress_summary`: lessons, problems, minutes, points, `streak_current` (as of `last_active_date`: treat it as 0 when that date is
  before yesterday in the user's timezone) and `streak_best`.
- `weekly_stats`: per week (Monday, user's timezone) minutes, lessons, problems, points.
- `lesson_state`: per lesson status, times completed, quiz correct/total. `attempts`: per problem attempts, hints, passed, best time.
- `srs_cards`: Leitner `box` 1..5, `due_at` (intervals 1, 2, 4, 8, 16 days), reviews, lapses.
- `skill_mastery`: `xp` and `level` 0..4 (thresholds 5, 20, 50, 100 xp). XP: correct quiz +1, passed problem +2, correct SRS +1, skill listed
  in a completed lesson +3.
- `weak_spots`: per (skill, term) a `score` (wrong 2, lapse 2, failed attempt 1, hint 1), counters, `correct_days`, `status open|closed`.
  Three correct answers on different days close a spot; any new mistake reopens it.
- `activity_feed`: milestones (`lesson_completed`, `module_completed`, `problem_solved`, `streak_milestone`).
- Points: lesson 10 (first completion), problem 5/10/20 by difficulty (first pass), on-time correct SRS review 2.
Changing any of these numbers is a migration that replaces `private.apply_progress_event()`; history can be rebuilt by replaying events.

**Social:** `kudos(feed_id, to_user)`, `challenges` + `challenge_entries` + `challenge_solutions`, `threads` + `thread_members` + `messages`,
`bookmarks`, `notes`, `shared_goals`, `notifications` (created by triggers; the client may mark `read_at` or delete).
- `rpc('create_challenge', {p_friend, p_problem, p_kind: 'send'|'race', p_time_limit?, p_title?})` creates the challenge and both entries.
  Entries are updated by their owner (`status`, `attempts`, `passed`, `solve_ms`, `started_at`, `finished_at`). Weekly challenges
  (`kind = 'weekly'`, `week_start`) are created by the first member who opens the page, with `rpc('ensure_weekly_challenge', {p_problem})`
  (no admin; it returns the week's row if it exists, else creates it; the week starts on Sunday, Asia/Jerusalem); members join by
  inserting their own entry with status `accepted`.
- Race clock (migration 7): the server stamps `started_at` ("ready", set once) and `finished_at` with its own clock, and a finished entry
  cannot be changed (error `entry_finished`). Race start = later `started_at` of the two players + 5 s countdown. `rpc('server_now')`
  returns the server time so a client can measure its clock offset.
- Discussion: `insert into threads (kind, ref_kind, ref_id) values ('content', 'lesson'|'problem', <id>)` (ignore the unique conflict), then
  `messages(thread_id, parent_id?, body ≤ 2000, meta ≤ 1000 bytes)`. `meta` carries `{spoiler, quote, card}`; always render as text.
- Chat: `rpc('open_direct_thread', {p_friend})` returns the thread id; messages as above; `thread_members.last_read_at` tracks unread.
- At most 20 messages per minute per user; 500 content threads per user.
- Realtime (`postgres_changes`, filtered by RLS) is enabled for `messages`, `notifications`, `challenge_entries`, `friendships`, `thread_members`.

**Resume ("continue where I left off", WS-K):** `resume_state(user_id, ref_kind lesson|problem, ref_id, state jsonb ≤ 8000 bytes, updated_at)` is
private memory of where the learner stopped and what they answered, so another device restores the same spot. Write only with
`rpc('save_resume', {p_kind, p_ref, p_state})` (insert or replace); read with `select`, newest first by `updated_at`. At most 800 positions per user.

**Display preferences and the gaps notebook (WS-Q):**
- `user_preferences(user_id, preferences jsonb ≤ 2000 bytes, updated_at)`: one private row per user (theme, text size and the other
  accessibility settings). Upsert with `from('user_preferences').upsert({user_id, preferences})`. It is not in `profile_details` on
  purpose: that table is readable by friends.
- `gap_notes(id, user_id, kind term|topic|unclear|idea|bug, text 1..1000, page_ref (a site path), quote ≤ 300, priority, status
  draft|sent|in_progress|added|rejected, admin_note, resolved_ref, dup_of, created_at, sent_at)`. The client chooses `id` (a UUID) so an
  offline queue can retry safely. A user inserts with status `draft` or `sent`, edits and sends only drafts, and deletes only drafts and
  rejected notes. After `sent` the note belongs to the admin: `admin_note`, `resolved_ref` and `dup_of` are written only by the
  `gap-admin` function. Limits: 30 new notes an hour and 500 in total per user (errors `gap_rate_limited`, `gap_too_many`). The admin
  reads every note except drafts. Always render `text`, `quote`, `admin_note` as text.
- Notifications: `gap_added` (the note became a term or lesson; `ref = {note_id, status, resolved_ref, text}`, `resolved_ref` is a site
  path) and `gap_update` (rejected; read `admin_note` on the note).

## Edge Functions (all `POST`, JSON)
| function | body | returns |
|---|---|---|
| `signup` | `{username, password, invite_code, display_name?}` | `{session, recovery_code, user}` |
| `login` | `{username, password}` | `{session}` (use `supabase.auth.setSession`) |
| `recover` | `{username, recovery_code, new_password}` | `{recovery_code}` (new one-time code) |
| `admin-reset` | `{username, new_password?}` + admin bearer token | `{temporary_password}` |
| `gap-admin` | `{action: 'list', status?}`, `{action: 'set_status', id, status: 'sent'\|'in_progress'\|'added'\|'rejected', note?, ref?}`, `{action: 'merge', ids, target}`, `{action: 'unmerge', ids}` + admin bearer token | `{items}` / `{changed}` (a decision applies to the note and the duplicates grouped under it) |
| `admin-invites` | `{action: 'list'}`, `{action: 'create', count?, max_uses?, expires_days?, note?}`, `{action: 'revoke', code}` + admin bearer token | `{invites}` / `{codes}` / `{ok}` |

Errors: `{error: {code, message_he, retry_after?}}` with a stable `code` (`invalid_invite`, `username_taken`, `invalid_credentials`,
`locked`, ...). Usernames are 3 to 20 characters of `a-z 0-9 _`. Passwords are 8 to 72 bytes.
