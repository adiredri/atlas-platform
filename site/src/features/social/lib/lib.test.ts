import { describe, expect, it } from 'vitest';
import type { SkillDef, WeeklyRow } from '@/features/progress/lib/types';
import { buildMeta, cleanBody, dayLabel, extractCards, parseMeta, threadTree, unreadCount } from './chat';
import { buildInsights, headToHead, inList, judge, leadingSkills, paceChange, radarPoint, radarPolygon, radarSkills, sharedWeakness, type AttemptInfo, type PersonView } from './compare';
import { isUsernameQuery, normalizeUsername, relationOf, splitFriendships } from './friends';
import { goalProgress } from './goals';
import { buildBoard } from './leaderboard';
import { COUNTDOWN_MS, clock, outcome, raceClock, serverOffset } from './race';
import { commonWeakness, pickWeeklyProblem, sundayOf, type ProblemLite, type WeakFact } from './weekly';
import { buildView } from './view';
import type { ChallengeRow, EntryRow, FriendshipRow, MessageRow } from '../types';

const skills: SkillDef[] = [
  { id: 'sql', he: 'SQL', en: 'SQL', module: null },
  { id: 'python', he: 'Python', en: 'Python', module: null },
  { id: 'modeling', he: 'מידול', en: 'Modeling', module: 'm05' },
  { id: 'streaming', he: 'סטרימינג', en: 'Streaming', module: 'm08' },
];

const weeks = (mins: number[]): WeeklyRow[] => mins.map((minutes, i) => ({ week_start: `2026-10-${String(i + 1).padStart(2, '0')}`, minutes, lessons: 0, problems: 0, points: 0 }));
const view = (over: Partial<PersonView> = {}): PersonView => ({
  id: 'me',
  name: 'אני',
  isMe: true,
  lessons: 0,
  problems: 0,
  minutes: 0,
  points: 0,
  streak: 0,
  weeks: weeks([0, 0, 0, 0, 0, 0, 0, 0]),
  xp: {},
  levels: {},
  readability: 10,
  readiness: 10,
  attempts: new Map(),
  weak: [],
  ...over,
});

describe('friends', () => {
  const row = (id: string, requester: string, addressee: string, status: FriendshipRow['status']): FriendshipRow => ({ id, requester, addressee, status, created_at: '2026-12-01T00:00:00Z' });
  const rows = [row('1', 'me', 'a', 'accepted'), row('2', 'b', 'me', 'accepted'), row('3', 'me', 'c', 'pending'), row('4', 'd', 'me', 'pending'), row('5', 'x', 'y', 'accepted')];
  it('splits friends, incoming and outgoing requests, and ignores rows of other people', () => {
    const l = splitFriendships(rows, 'me');
    expect(l.friends.sort()).toEqual(['a', 'b']);
    expect(l.outgoing.map((r) => r.addressee)).toEqual(['c']);
    expect(l.incoming.map((r) => r.requester)).toEqual(['d']);
  });
  it('tells how a search result relates to me', () => {
    const l = splitFriendships(rows, 'me');
    expect(relationOf({ id: 'me' }, 'me', l)).toBe('self');
    expect(relationOf({ id: 'a' }, 'me', l)).toBe('friend');
    expect(relationOf({ id: 'c' }, 'me', l)).toBe('sent');
    expect(relationOf({ id: 'd' }, 'me', l)).toBe('received');
    expect(relationOf({ id: 'z' }, 'me', l)).toBe('none');
  });
  it('normalises a typed username', () => {
    expect(normalizeUsername('  @Dana_1 ')).toBe('dana_1');
    expect(isUsernameQuery('dana_1')).toBe(true);
    expect(isUsernameQuery('dana-1')).toBe(false);
    expect(isUsernameQuery('')).toBe(false);
  });
});

describe('leaderboard', () => {
  it('ranks by points, then minutes, shares a rank on a tie and keeps people without a row', () => {
    const rows = [
      { user_id: 'a', minutes: 30, lessons: 1, problems: 1, points: 20 },
      { user_id: 'b', minutes: 30, lessons: 1, problems: 1, points: 20 },
      { user_id: 'me', minutes: 90, lessons: 3, problems: 0, points: 20 },
    ];
    const board = buildBoard(rows, ['a', 'b', 'me', 'quiet'], 'me');
    expect(board.map((r) => [r.user_id, r.rank])).toEqual([['me', 1], ['a', 2], ['b', 2], ['quiet', 4]]);
    expect(board[0]!.me).toBe(true);
  });
});

describe('compare', () => {
  it('finds skills where one is clearly ahead', () => {
    const a = view({ levels: { sql: 3, python: 1, modeling: 2 }, xp: { sql: 60, python: 8, modeling: 22 } });
    const b = view({ id: 'f', name: 'דנה', levels: { sql: 2, python: 2, modeling: 2 }, xp: { sql: 30, python: 25, modeling: 40 } });
    expect(leadingSkills(a, b, skills).map((s) => s.id)).toEqual(['sql']);
    expect(leadingSkills(b, a, skills).map((s) => s.id)).toEqual(['python', 'modeling']);
  });
  it('measures the pace change against the three weeks before the last full week', () => {
    expect(paceChange(weeks([60, 60, 60, 60, 60, 60, 36, 10]))).toBe(-40);
    expect(paceChange(weeks([0, 0, 0, 0, 0, 0, 5, 10]))).toBeNull();
    expect(paceChange(weeks([60, 60]))).toBeNull();
  });
  it('writes insights from the numbers', () => {
    const me = view({ levels: { sql: 3 }, xp: { sql: 60 }, weeks: weeks([60, 60, 60, 60, 60, 60, 36, 40]), streak: 5, weak: [{ skill: 'sql', term: 'null-handling', score: 3, wrong_count: 2, hint_count: 0, lapse_count: 0, correct_days: 0, status: 'open', last_event_at: '' }] });
    const them = view({ id: 'f', name: 'דנה', isMe: false, levels: { python: 3 }, xp: { python: 60 }, streak: 2, readability: null, attempts: null, weak: [{ skill: 'sql', term: 'null-handling', score: 1, wrong_count: 1, hint_count: 0, lapse_count: 0, correct_days: 0, status: 'open', last_event_at: '' }] });
    const out = buildInsights(me, them, { skills, goalMinutes: 120, now: new Date(2026, 11, 16), termNames: { 'null-handling': 'טיפול ב-NULL' } });
    const text = Object.fromEntries(out.map((i) => [i.id, i.text]));
    expect(text.leads).toBe('אתה מוביל ב-SQL. דנה מוביל ב-Python.');
    expect(inList(['SQL', 'מידול', 'Python'])).toBe('ב-SQL, במידול ו' + 'ב-Python');
    expect(text['pace-down']).toContain('40%');
    expect(text.goal).toBe('כדי לעמוד ביעד השבועי חסרות לך 80 דקות, בערך 20 דקות ביום עד סוף השבוע.');
    expect(text.streak).toContain('ארוך מהרצף של דנה');
    expect(text['shared-weak']).toContain('טיפול ב-NULL');
    expect(text.privacy).toContain('סיכום בלבד');
  });
  it('says the weekly goal is met', () => {
    const me = view({ weeks: weeks([0, 0, 0, 0, 0, 0, 0, 130]) });
    expect(buildInsights(me, view({ id: 'f', name: 'דנה' }), { skills, goalMinutes: 120, now: new Date() }).find((i) => i.id === 'goal')!.text).toBe('עמדת ביעד הדקות של השבוע.');
  });
  it('finds weaknesses both share, by term and by skill', () => {
    const w = (skill: string, term: string, status: 'open' | 'closed' = 'open') => ({ skill, term, score: 1, wrong_count: 1, hint_count: 0, lapse_count: 0, correct_days: 0, status, last_event_at: '' });
    const a = view({ weak: [w('sql', 'joins'), w('python', ''), w('sql', 'window', 'closed')] });
    const b = view({ weak: [w('sql', 'joins'), w('python', ''), w('sql', 'window')] });
    expect(sharedWeakness(a, b)).toEqual(['joins', 'python']);
    expect(sharedWeakness(a, view({ weak: null }))).toEqual([]);
  });
  it('judges a problem: solved, then attempts, then time', () => {
    const at = (attempts: number, passed: boolean, bestMs: number | null = null): AttemptInfo => ({ attempts, passed, bestMs, lastAt: '2026-12-10T00:00:00Z' });
    expect(judge(at(3, true), at(1, false))).toBe('me');
    expect(judge(at(1, false), at(2, true))).toBe('them');
    expect(judge(at(2, true), at(3, true))).toBe('me');
    expect(judge(at(2, true, 900), at(2, true, 400))).toBe('them');
    expect(judge(at(2, true, 400), at(2, true, 400))).toBe('tie');
    expect(judge(at(1, false), at(4, false))).toBe('tie');
  });
  it('lists the problems both tried, most recent first', () => {
    const mk = (items: Array<[string, number, boolean, string]>) => new Map(items.map(([id, attempts, passed, lastAt]) => [id, { attempts, passed, bestMs: null, lastAt }] as const));
    const rows = headToHead(mk([['p1', 1, true, '2026-12-01T00:00:00Z'], ['p2', 2, false, '2026-12-05T00:00:00Z'], ['p3', 1, true, '2026-12-02T00:00:00Z']]), mk([['p2', 1, true, '2026-12-06T00:00:00Z'], ['p1', 3, true, '2026-12-03T00:00:00Z'], ['p9', 1, true, '2026-12-09T00:00:00Z']]));
    expect(rows.map((r) => [r.problem, r.winner])).toEqual([['p2', 'them'], ['p1', 'me']]);
  });
  it('lays out the radar', () => {
    const a = view({ xp: { sql: 30, python: 2, modeling: 90 } });
    const b = view({ xp: { sql: 5, streaming: 1 } });
    const axes = radarSkills(a, b, skills, 3);
    expect(axes.map((s) => s.id)).toEqual(['modeling', 'sql', 'python']);
    expect(radarPoint(0, 4, 1, 50, 50, 40)).toEqual([50, 10]);
    expect(radarPoint(1, 4, 1, 50, 50, 40)).toEqual([90, 50]);
    expect(radarPolygon({ modeling: 4, sql: 2 }, axes, 50, 50, 40).split(' ')).toHaveLength(3);
  });
});

describe('race', () => {
  const T = Date.parse('2026-12-15T10:00:00Z');
  const iso = (offsetMs: number) => new Date(T + offsetMs).toISOString();
  const entry = (user_id: string, over: Partial<EntryRow> = {}): EntryRow => ({ challenge_id: 'c', user_id, status: 'accepted', attempts: 0, passed: false, solve_ms: null, started_at: null, finished_at: null, ...over });
  const race: Pick<ChallengeRow, 'kind' | 'time_limit_s'> = { kind: 'race', time_limit_s: 300 };

  it('walks through the phases of a race on the server clock', () => {
    expect(raceClock(race, [entry('a'), entry('b', { status: 'invited' })], T).phase).toBe('invited');
    expect(raceClock(race, [entry('a'), entry('b', { status: 'declined' })], T).phase).toBe('declined');
    expect(raceClock(race, [entry('a', { started_at: iso(0) }), entry('b')], T).phase).toBe('getting-ready');
    const both = [entry('a', { started_at: iso(0) }), entry('b', { started_at: iso(2000) })];
    const c = raceClock(race, both, T + 3000);
    expect(c).toMatchObject({ phase: 'countdown', startMs: T + 2000 + COUNTDOWN_MS, leftMs: 4000 });
    expect(raceClock(race, both, T + 8000)).toMatchObject({ phase: 'running', leftMs: 299_000 });
    expect(raceClock(race, both, T + 400_000).phase).toBe('over');
    expect(raceClock({ kind: 'race', time_limit_s: null }, both, T + 900_000).phase).toBe('running');
  });

  it('gives a race to whoever finished first by the server time', () => {
    const e = [entry('a', { status: 'finished', passed: true, finished_at: iso(40_000) }), entry('b', { status: 'finished', passed: true, finished_at: iso(30_000) })];
    expect(outcome(race, e, T)).toEqual({ decided: true, winner: 'b', reason: 'first' });
  });
  it('waits for both, and ends a race when the clock runs out', () => {
    const open = [entry('a', { started_at: iso(0), status: 'finished', passed: true, finished_at: iso(60_000) }), entry('b', { started_at: iso(0) })];
    expect(outcome(race, open, T + 60_000).decided).toBe(false);
    expect(outcome(race, open, T + 400_000)).toEqual({ decided: true, winner: 'a', reason: 'only_one' });
    expect(outcome(race, [entry('a', { started_at: iso(0) }), entry('b', { started_at: iso(0) })], T + 400_000)).toEqual({ decided: true, winner: null, reason: 'nobody' });
  });
  it('judges a send challenge by solving, then time, then attempts', () => {
    const send: Pick<ChallengeRow, 'kind' | 'time_limit_s'> = { kind: 'send', time_limit_s: null };
    const fin = (u: string, solve_ms: number | null, attempts: number, passed = true) => entry(u, { status: 'finished', passed, solve_ms, attempts });
    expect(outcome(send, [fin('a', 5000, 3), fin('b', 9000, 1)], T).winner).toBe('a');
    expect(outcome(send, [fin('a', 5000, 3), fin('b', 5000, 1)], T)).toEqual({ decided: true, winner: 'b', reason: 'fewer_attempts' });
    expect(outcome(send, [fin('a', 5000, 3), fin('b', 5000, 3)], T)).toEqual({ decided: true, winner: null, reason: 'tie' });
    expect(outcome(send, [fin('a', 5000, 3), fin('b', null, 9, false)], T)).toEqual({ decided: true, winner: 'a', reason: 'only_one' });
    expect(outcome(send, [fin('a', 5000, 3), entry('b')], T).decided).toBe(false);
    expect(outcome(send, [entry('a'), entry('b', { status: 'declined' })], T).reason).toBe('declined');
  });
  it('formats a clock and measures the server offset', () => {
    expect(clock(65_400)).toBe('01:05');
    expect(clock(-5)).toBe('00:00');
    expect(serverOffset(iso(1000), T - 100, T + 100)).toBe(1000);
  });
});

describe('weekly challenge', () => {
  const p = (id: string, difficulty: ProblemLite['difficulty'], topics: string[], lang: ProblemLite['lang'] = 'sql'): ProblemLite => ({ id, difficulty, topics, lang });
  const problems = [p('sql-001', 'easy', ['joins']), p('sql-002', 'medium', ['null-handling']), p('sql-003', 'hard', ['null-handling']), p('sql-004', 'medium', ['joins']), p('py-001', 'medium', ['dicts'], 'python')];
  const w = (user_id: string, term: string, score = 1, status: WeakFact['status'] = 'open', skill = 'sql'): WeakFact => ({ user_id, skill, term, status, score });

  it('picks the weakness most people share', () => {
    expect(commonWeakness([w('a', 'joins'), w('b', 'joins'), w('a', 'null-handling', 9)])).toMatchObject({ key: 'joins', users: 2 });
    expect(commonWeakness([w('a', 'x', 1, 'closed')])).toBeNull();
    expect(commonWeakness([w('a', '', 2, 'open', 'python')])).toMatchObject({ key: 'python', isTerm: false });
  });
  it('chooses a medium unsolved problem on that topic', () => {
    const pick = pickWeeklyProblem(problems, [w('a', 'null-handling'), w('b', 'null-handling')], new Set());
    expect(pick).toMatchObject({ reason: 'weakness', problem: { id: 'sql-002' } });
    expect(pickWeeklyProblem(problems, [w('a', 'null-handling')], new Set(['sql-002'])).problem?.id).toBe('sql-003');
  });
  it('falls back to a medium SQL problem, and handles an empty arena', () => {
    expect(pickWeeklyProblem(problems, [], new Set())).toMatchObject({ reason: 'fallback', problem: { id: 'sql-002' } });
    expect(pickWeeklyProblem(problems, [w('a', 'unknown-term')], new Set()).reason).toBe('fallback');
    expect(pickWeeklyProblem([], [], new Set())).toMatchObject({ reason: 'none', problem: null });
  });
  it('finds the Sunday of a week', () => {
    expect(sundayOf(new Date(2026, 11, 15))).toBe('2026-12-13');
    expect(sundayOf(new Date(2026, 11, 13))).toBe('2026-12-13');
    expect(sundayOf(new Date(2026, 11, 19))).toBe('2026-12-13');
  });
});

describe('chat', () => {
  const msg = (id: number, parent: number | null, at: string, sender = 'a'): MessageRow => ({ id, thread_id: 't', sender_id: sender, parent_id: parent, body: `m${id}`, meta: {}, created_at: at });
  it('cleans what was typed', () => {
    expect(cleanBody('  שלום\r\nעולם \n\n')).toBe('שלום\nעולם');
    expect(cleanBody('x'.repeat(3000))).toHaveLength(2000);
  });
  it('turns links to this site into cards, once each', () => {
    const cards = extractCards('תראה https://data-atlas-six.vercel.app/lesson/m05-l3 וגם /arena/sql-042 ושוב /lesson/m05-l3 ו-/other/x');
    expect(cards).toEqual([{ kind: 'lesson', id: 'm05-l3' }, { kind: 'problem', id: 'sql-042' }]);
    expect(extractCards('/lesson/a /lesson/b /lesson/c /lesson/d')).toHaveLength(3);
  });
  it('builds meta that fits the 1000 byte column', () => {
    expect(buildMeta({})).toEqual({});
    expect(buildMeta({ spoiler: true, quote: '  SELECT 1 ', card: { kind: 'problem', id: 'sql-001' } })).toEqual({ spoiler: true, quote: { text: 'SELECT 1' }, card: { kind: 'problem', id: 'sql-001' } });
    const big = buildMeta({ quote: 'ש'.repeat(600), card: { kind: 'lesson', id: 'm05-l3' } });
    expect(new TextEncoder().encode(JSON.stringify(big)).length).toBeLessThanOrEqual(1000);
    expect(buildMeta({ card: { kind: 'lesson', id: '../x' } })).toEqual({});
  });
  it('reads meta defensively', () => {
    expect(parseMeta({ spoiler: 'yes', quote: { text: 5 }, card: { kind: 'evil', id: 'x' } })).toEqual({});
    expect(parseMeta({ spoiler: true, card: { kind: 'lesson', id: 'm05-l3' }, extra: 1 })).toEqual({ spoiler: true, card: { kind: 'lesson', id: 'm05-l3' } });
    expect(parseMeta(null)).toEqual({});
  });
  it('groups replies under their message, one level deep', () => {
    const tree = threadTree([msg(3, 1, '2026-12-15T10:02:00Z'), msg(1, null, '2026-12-15T10:00:00Z'), msg(2, null, '2026-12-15T10:01:00Z'), msg(4, 3, '2026-12-15T10:03:00Z'), msg(5, 99, '2026-12-15T10:04:00Z')]);
    expect(tree.map((n) => [n.message.id, n.replies.map((r) => r.id)])).toEqual([[1, [3, 4]], [2, []], [5, []]]);
  });
  it('counts unread messages from the other side only', () => {
    const ms = [msg(1, null, '2026-12-15T10:00:00Z', 'f'), msg(2, null, '2026-12-15T11:00:00Z', 'me'), msg(3, null, '2026-12-15T12:00:00Z', 'f')];
    expect(unreadCount(ms, '2026-12-15T10:30:00Z', 'me')).toBe(1);
    expect(unreadCount(ms, null, 'me')).toBe(2);
  });
  it('labels days', () => {
    const now = new Date(2026, 11, 15, 12);
    expect(dayLabel(new Date(2026, 11, 15, 8).toISOString(), now)).toBe('היום');
    expect(dayLabel(new Date(2026, 11, 14, 23).toISOString(), now)).toBe('אתמול');
  });
});

describe('shared goals', () => {
  const lessons = [{ id: 'l1', module: 'm06' }, { id: 'l2', module: 'm06' }, { id: 'l3', module: 'm07' }];
  const set = (...xs: string[]) => new Set(xs);
  it('counts a module for both and takes the lower side', () => {
    const p = goalProgress({ target_kind: 'module', target_ref: 'm06' }, lessons, { completed: set('l1', 'l2'), solved: set() }, { completed: set('l1'), solved: set() });
    expect(p).toEqual({ mine: { done: 2, total: 2 }, theirs: { done: 1, total: 2 }, percent: 50 });
  });
  it('hides the partner when their privacy does', () => {
    const p = goalProgress({ target_kind: 'module', target_ref: 'm06' }, lessons, { completed: set('l1'), solved: set() }, null);
    expect(p).toEqual({ mine: { done: 1, total: 2 }, theirs: null, percent: 50 });
  });
  it('handles a problem goal and a custom goal', () => {
    expect(goalProgress({ target_kind: 'problem', target_ref: 'sql-001' }, lessons, { completed: set(), solved: set('sql-001') }, null).percent).toBe(100);
    expect(goalProgress({ target_kind: 'custom', target_ref: null }, lessons, { completed: set(), solved: set() }, null)).toEqual({ mine: null, theirs: null, percent: null });
  });
});

describe('person view', () => {
  const lessons = [
    { id: 'l1', module: 'm05', title_he: 'א', minutes: 5, terms: [], files: ['a.py'], questions: 0, interview_q: '' },
    { id: 'l2', module: 'm05', title_he: 'ב', minutes: 5, terms: [], files: ['b.py'], questions: 0, interview_q: '' },
  ];
  const data = {
    userId: 'f',
    summary: { user_id: 'f', lessons_completed: 1, problems_solved: 2, minutes_total: 50, points_total: 25, streak_current: 3, streak_best: 4, last_active_date: '2026-12-15' },
    weekly: [],
    skills: [{ skill: 'sql', xp: 22, level: 2 }],
    states: [{ lesson_id: 'l1', status: 'completed' as const, quiz_correct: 0, quiz_total: 0 }],
    attempts: [{ problem_id: 'sql-001', attempts_count: 2, passed: true, best_ms: 900, last_attempt_at: null }],
    weak: [],
  };
  const base = { id: 'f', name: 'דנה', isMe: false, data, lessons, skills, role: null, now: new Date(2026, 11, 15, 12) };
  it('fills everything for a friend who shares all', () => {
    const v = buildView({ ...base, tier: 'all' });
    expect(v).toMatchObject({ lessons: 1, problems: 2, streak: 3, readability: 50, readiness: null });
    expect(v.weeks).toHaveLength(8);
    expect(v.attempts?.get('sql-001')).toEqual({ attempts: 2, passed: true, bestMs: 900, lastAt: null });
  });
  it('leaves hidden parts empty for a friend who shares a summary', () => {
    const v = buildView({ ...base, tier: 'summary' });
    expect(v.readability).toBeNull();
    expect(v.attempts).toBeNull();
    expect(v.weak).toBeNull();
    expect(v.points).toBe(25);
  });
});
