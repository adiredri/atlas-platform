import { supabase } from '@/platform/client';
import type { WeakRow, WeeklyRow } from '@/features/progress/lib/types';
import type { ProgressSummary, Privacy } from '@/platform/types';
import type { WeekRow } from './lib/leaderboard';
import { serverOffset } from './lib/race';
import { parseMeta } from './lib/chat';
import type { ChallengeRow, EntryRow, FeedRow, FriendshipRow, GoalRow, KudosRow, MessageMeta, MessageRow, Person, SolutionRow, ThreadRow } from './types';

/*
  Every call to the backend of the social layer. Row-level security does the real work (backend/SCHEMA.md): a query that
  asks for something the viewer may not see simply returns fewer rows, so these functions never check privacy themselves.
*/

class SocialError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Database errors become a stable code, so the UI can write a Hebrew sentence for the ones people can fix. */
function fail(e: { code?: string; message?: string } | null): never {
  const msg = e?.message ?? 'error';
  const code = /rate_limited/.test(msg) ? 'rate_limited' : /too_many_pending/.test(msg) ? 'too_many_pending' : /not_friends/.test(msg) ? 'not_friends' : /entry_finished/.test(msg) ? 'entry_finished' : e?.code === '23505' ? 'duplicate' : (e?.code ?? 'error');
  throw new SocialError(code, msg);
}
async function ok<T>(p: PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>): Promise<T> {
  const r = await p;
  if (r.error) fail(r.error);
  return r.data as T;
}
export const errorCode = (e: unknown): string => (e instanceof SocialError ? e.code : 'error');

export const ERROR_HE: Record<string, string> = {
  rate_limited: 'שלחת הרבה הודעות בבת אחת. חכו רגע ונסו שוב.',
  too_many_pending: 'יש לך יותר מדי בקשות חברות שממתינות. חכו שיאשרו או בטלו חלק.',
  not_friends: 'אפשר לעשות את זה רק עם חבר שאישר את הבקשה.',
  duplicate: 'זה כבר קיים.',
  entry_finished: 'התוצאה כבר נסגרה.',
};
export const errorText = (e: unknown): string => ERROR_HE[errorCode(e)] ?? 'משהו השתבש. נסו שוב בעוד רגע.';

/* ───────── people and friendships ───────── */

const PERSON = 'id, username, display_name, avatar';

export async function loadPeople(ids: readonly string[]): Promise<Person[]> {
  if (ids.length === 0) return [];
  return ok<Person[]>(supabase.from('profiles').select(PERSON).in('id', [...new Set(ids)]));
}

/** Usernames start with the typed letters. A username is public to every member, by design, so people can find each other. */
export async function searchPeople(prefix: string): Promise<Person[]> {
  return ok<Person[]>(supabase.from('profiles').select(PERSON).ilike('username', `${prefix.replace(/[%_\\]/g, '\\$&')}%`).order('username').limit(8));
}

export const listFriendships = () => ok<FriendshipRow[]>(supabase.from('friendships').select('id, requester, addressee, status, created_at').order('created_at', { ascending: false }));
export const requestFriend = (addressee: string) => ok(supabase.from('friendships').insert({ addressee }).select('id').maybeSingle());
export const acceptFriend = (id: string) => ok(supabase.from('friendships').update({ status: 'accepted' }).eq('id', id).select('id').maybeSingle());
/** Declining, cancelling and unfriending are all a delete of the row. */
export const deleteFriendship = (id: string) => ok(supabase.from('friendships').delete().eq('id', id).select('id'));

/** Who among these people let me see at least their summary, and how much. Friends with privacy "none" return no row. */
export async function loadVisibility(ids: readonly string[]): Promise<Map<string, Privacy>> {
  if (ids.length === 0) return new Map();
  const rows = await ok<Array<{ user_id: string; privacy: Privacy }>>(supabase.from('profile_details').select('user_id, privacy').in('user_id', [...ids]));
  return new Map(rows.map((r) => [r.user_id, r.privacy]));
}

/* ───────── feed and kudos ───────── */

export interface Feed {
  rows: FeedRow[];
  given: Set<number>;
  received: Map<number, number>;
}
export async function loadFeed(ids: readonly string[]): Promise<Feed> {
  if (ids.length === 0) return { rows: [], given: new Set(), received: new Map() };
  const rows = await ok<FeedRow[]>(supabase.from('activity_feed').select('id, user_id, kind, ref_id, meta, created_at').in('user_id', [...ids]).order('created_at', { ascending: false }).limit(40));
  const kudos = rows.length ? await ok<KudosRow[]>(supabase.from('kudos').select('feed_id, from_user, to_user').in('feed_id', rows.map((r) => r.id))) : [];
  const { data } = await supabase.auth.getUser();
  const me = data.user?.id;
  const received = new Map<number, number>();
  for (const k of kudos) received.set(k.feed_id, (received.get(k.feed_id) ?? 0) + 1);
  return { rows, given: new Set(kudos.filter((k) => k.from_user === me).map((k) => k.feed_id)), received };
}
export const giveKudos = (feedId: number, toUser: string) => ok(supabase.from('kudos').insert({ feed_id: feedId, to_user: toUser }).select('feed_id').maybeSingle());
export const takeBackKudos = (feedId: number, me: string) => ok(supabase.from('kudos').delete().eq('feed_id', feedId).eq('from_user', me).select('feed_id'));

/* ───────── weekly board ───────── */

export const loadWeek = (ids: readonly string[], weekStart: string) =>
  ids.length === 0
    ? Promise.resolve<WeekRow[]>([])
    : ok<WeekRow[]>(supabase.from('weekly_stats').select('user_id, minutes, lessons, problems, points').in('user_id', [...ids]).eq('week_start', weekStart));

/* ───────── one person's progress, as far as the viewer may see it ───────── */

export interface PersonData {
  userId: string;
  summary: ProgressSummary | null;
  weekly: WeeklyRow[];
  skills: Array<{ skill: string; xp: number; level: number }>;
  /** lesson ids by state; empty when privacy hides it (the caller knows the tier) */
  states: Array<{ lesson_id: string; status: 'in_progress' | 'completed'; quiz_correct: number; quiz_total: number }>;
  attempts: Array<{ problem_id: string; attempts_count: number; passed: boolean; best_ms: number | null; last_attempt_at: string | null }>;
  weak: WeakRow[];
}

export async function loadPersonData(userId: string): Promise<PersonData> {
  const [summary, weekly, skills, states, attempts, weak] = await Promise.all([
    ok<ProgressSummary | null>(supabase.from('progress_summary').select('*').eq('user_id', userId).maybeSingle()),
    ok<WeeklyRow[]>(supabase.from('weekly_stats').select('week_start, minutes, lessons, problems, points').eq('user_id', userId).order('week_start', { ascending: false }).limit(12)),
    ok<PersonData['skills']>(supabase.from('skill_mastery').select('skill, xp, level').eq('user_id', userId)),
    ok<PersonData['states']>(supabase.from('lesson_state').select('lesson_id, status, quiz_correct, quiz_total').eq('user_id', userId)),
    ok<PersonData['attempts']>(supabase.from('attempts').select('problem_id, attempts_count, passed, best_ms, last_attempt_at').eq('user_id', userId).limit(1000)),
    ok<WeakRow[]>(supabase.from('weak_spots').select('skill, term, score, wrong_count, hint_count, lapse_count, correct_days, status, last_event_at').eq('user_id', userId)),
  ]);
  return { userId, summary, weekly: weekly ?? [], skills: skills ?? [], states: states ?? [], attempts: attempts ?? [], weak: weak ?? [] };
}

export async function loadWeakOf(ids: readonly string[]) {
  if (ids.length === 0) return [];
  return ok<Array<{ user_id: string; skill: string; term: string; status: 'open' | 'closed'; score: number }>>(
    supabase.from('weak_spots').select('user_id, skill, term, status, score').in('user_id', [...ids]).eq('status', 'open'),
  );
}

export async function loadMyDetails(userId: string) {
  return ok<{ weekly_goal_minutes: number; weekly_goal_lessons: number } | null>(supabase.from('profile_details').select('weekly_goal_minutes, weekly_goal_lessons').eq('user_id', userId).maybeSingle());
}

/* ───────── challenges ───────── */

const CH = 'id, kind, problem_id, created_by, title, status, week_start, time_limit_s, created_at, finished_at';
const EN = 'challenge_id, user_id, status, attempts, passed, solve_ms, started_at, finished_at';

export async function loadChallenges(): Promise<{ challenges: ChallengeRow[]; entries: EntryRow[] }> {
  const challenges = await ok<ChallengeRow[]>(supabase.from('challenges').select(CH).order('created_at', { ascending: false }).limit(60));
  const entries = challenges.length ? await ok<EntryRow[]>(supabase.from('challenge_entries').select(EN).in('challenge_id', challenges.map((c) => c.id))) : [];
  return { challenges, entries };
}
export async function loadChallenge(id: string): Promise<{ challenge: ChallengeRow | null; entries: EntryRow[] }> {
  const challenge = await ok<ChallengeRow | null>(supabase.from('challenges').select(CH).eq('id', id).maybeSingle());
  if (!challenge) return { challenge: null, entries: [] };
  return { challenge, entries: await ok<EntryRow[]>(supabase.from('challenge_entries').select(EN).eq('challenge_id', id)) };
}
export async function createChallenge(friend: string, problem: string, kind: 'send' | 'race', timeLimitS?: number, title?: string): Promise<string> {
  const r = await supabase.rpc('create_challenge', { p_friend: friend, p_problem: problem, p_kind: kind, p_time_limit: timeLimitS ?? null, p_title: title ?? null });
  if (r.error) fail(r.error);
  return r.data as string;
}
export const answerChallenge = (id: string, me: string, accept: boolean) =>
  ok(supabase.from('challenge_entries').update({ status: accept ? 'accepted' : 'declined' }).eq('challenge_id', id).eq('user_id', me).select('challenge_id'));
/** "Ready" for a race; the server stamps its own time on `started_at` whatever is sent here. */
export const markReady = (id: string, me: string) => ok(supabase.from('challenge_entries').update({ started_at: new Date().toISOString() }).eq('challenge_id', id).eq('user_id', me).select('challenge_id'));
export const reportAttempts = (id: string, me: string, attempts: number) => ok(supabase.from('challenge_entries').update({ attempts }).eq('challenge_id', id).eq('user_id', me).select('challenge_id'));
export const finishEntry = (id: string, me: string, r: { passed: boolean; attempts: number; solveMs: number | null }) =>
  ok(supabase.from('challenge_entries').update({ status: 'finished', passed: r.passed, attempts: r.attempts, solve_ms: r.solveMs }).eq('challenge_id', id).eq('user_id', me).select('challenge_id'));
export const saveSolution = (id: string, code: string, lang: 'sql' | 'python') => ok(supabase.from('challenge_solutions').insert({ challenge_id: id, code: code.slice(0, 20_000), lang }).select('challenge_id').maybeSingle());
export const loadSolutions = (id: string) => ok<SolutionRow[]>(supabase.from('challenge_solutions').select('challenge_id, user_id, code, lang').eq('challenge_id', id));
export const joinWeekly = (id: string) => ok(supabase.from('challenge_entries').insert({ challenge_id: id, status: 'accepted' }).select('challenge_id').maybeSingle());
export async function ensureWeekly(problem: string): Promise<string> {
  const r = await supabase.rpc('ensure_weekly_challenge', { p_problem: problem });
  if (r.error) fail(r.error);
  return r.data as string;
}

/** server time minus this device's time, in ms, from one round trip. 0 when the call fails (a small skew is harmless). */
export async function measureServerOffset(): Promise<number> {
  const sent = Date.now();
  const r = await supabase.rpc('server_now');
  if (r.error || typeof r.data !== 'string') return 0;
  return serverOffset(r.data, sent, Date.now());
}

/* ───────── discussion and chat ───────── */

const MSG = 'id, thread_id, sender_id, parent_id, body, meta, created_at';
const toMessage = (m: MessageRow): MessageRow => ({ ...m, meta: parseMeta(m.meta) });

export async function findContentThread(refKind: 'lesson' | 'problem', refId: string): Promise<ThreadRow | null> {
  return ok<ThreadRow | null>(supabase.from('threads').select('id, kind, ref_kind, ref_id, direct_key').eq('kind', 'content').eq('ref_kind', refKind).eq('ref_id', refId).maybeSingle());
}
/** The first message under a lesson creates its thread. A second person creating it at the same moment just reads the winner's. */
export async function ensureContentThread(refKind: 'lesson' | 'problem', refId: string): Promise<string> {
  const found = await findContentThread(refKind, refId);
  if (found) return found.id;
  const ins = await supabase.from('threads').insert({ kind: 'content', ref_kind: refKind, ref_id: refId }).select('id').maybeSingle();
  if (ins.data?.id) return ins.data.id as string;
  if (ins.error && ins.error.code !== '23505') fail(ins.error);
  const again = await findContentThread(refKind, refId);
  if (!again) fail({ message: 'thread_missing' });
  return again.id;
}
export async function openDirectThread(friend: string): Promise<string> {
  const r = await supabase.rpc('open_direct_thread', { p_friend: friend });
  if (r.error) fail(r.error);
  return r.data as string;
}
export async function loadMessages(threadId: string, limit = 200): Promise<MessageRow[]> {
  const rows = await ok<MessageRow[]>(supabase.from('messages').select(MSG).eq('thread_id', threadId).order('created_at', { ascending: false }).limit(limit));
  return rows.map(toMessage).reverse();
}
export async function sendMessage(m: { threadId: string; body: string; parentId?: number | null; meta?: MessageMeta }): Promise<MessageRow> {
  const row = await ok<MessageRow>(supabase.from('messages').insert({ thread_id: m.threadId, body: m.body, parent_id: m.parentId ?? null, meta: m.meta ?? {} }).select(MSG).single());
  return toMessage(row);
}
export const deleteMessage = (id: number) => ok(supabase.from('messages').delete().eq('id', id).select('id'));
export const markRead = (threadId: string, me: string) => ok(supabase.from('thread_members').update({ last_read_at: new Date().toISOString() }).eq('thread_id', threadId).eq('user_id', me).select('thread_id'));

export interface DirectSummary {
  threadId: string;
  friendId: string;
  lastReadAt: string;
  last: MessageRow | null;
  unread: number;
}
/** One row per direct conversation of mine, with the last message and how many are unread. */
export async function loadDirectSummaries(me: string): Promise<DirectSummary[]> {
  const threads = await ok<Array<{ id: string; direct_key: string | null }>>(supabase.from('threads').select('id, direct_key').eq('kind', 'direct'));
  if (threads.length === 0) return [];
  const members = await ok<Array<{ thread_id: string; last_read_at: string }>>(supabase.from('thread_members').select('thread_id, last_read_at').eq('user_id', me));
  const msgs = (await ok<MessageRow[]>(supabase.from('messages').select(MSG).in('thread_id', threads.map((t) => t.id)).order('created_at', { ascending: false }).limit(300))).map(toMessage);
  const read = new Map(members.map((m) => [m.thread_id, m.last_read_at]));
  return threads.flatMap((t) => {
    const friendId = (t.direct_key ?? '').split(':').find((id) => id && id !== me);
    if (!friendId) return [];
    const mine = msgs.filter((m) => m.thread_id === t.id);
    const lastReadAt = read.get(t.id) ?? '1970-01-01T00:00:00Z';
    return [{ threadId: t.id, friendId, lastReadAt, last: mine[0] ?? null, unread: mine.filter((m) => m.sender_id !== me && Date.parse(m.created_at) > Date.parse(lastReadAt)).length }];
  });
}

/* ───────── shared goals ───────── */

const GOAL = 'id, created_by, partner_id, title, target_kind, target_ref, due_on, status, created_at';
export const listGoals = () => ok<GoalRow[]>(supabase.from('shared_goals').select(GOAL).order('created_at', { ascending: false }));
export const createGoal = (g: { partner: string; title: string; kind: GoalRow['target_kind']; ref: string | null; due: string | null }) =>
  ok(supabase.from('shared_goals').insert({ partner_id: g.partner, title: g.title, target_kind: g.kind, target_ref: g.ref, due_on: g.due }).select('id').maybeSingle());
export const acceptGoal = (id: string) => ok(supabase.from('shared_goals').update({ status: 'active' }).eq('id', id).select('id').maybeSingle());
export const finishGoal = (id: string) => ok(supabase.from('shared_goals').update({ status: 'done' }).eq('id', id).select('id').maybeSingle());
export const deleteGoal = (id: string) => ok(supabase.from('shared_goals').delete().eq('id', id).select('id'));

/** Problems I have solved, for suggesting something new. */
export async function loadSolvedIds(me: string): Promise<Set<string>> {
  const rows = await ok<Array<{ problem_id: string }>>(supabase.from('attempts').select('problem_id').eq('user_id', me).eq('passed', true).limit(2000));
  return new Set(rows.map((r) => r.problem_id));
}
