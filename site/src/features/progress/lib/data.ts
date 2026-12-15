import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/platform/client';
import { useAuth } from '@/platform/auth/store';
import { queue, usePendingCount, useLocalProgress } from '@/platform/progress/store';
import type { ProgressSummary } from '@/platform/types';
import { deriveFromEvents, levelsFromXp } from './derive';
import type { LessonResult } from './readability';
import { effectiveStreak } from './summary';
import type { LessonStateRow, SkillRow, SrsRow, WeakRow, WeeklyRow } from './types';

export interface ProgressData {
  source: 'server' | 'local';
  status: 'loading' | 'ready' | 'error';
  lessons: number;
  problems: number;
  minutes: number;
  points: number;
  streak: number;
  streakBest: number;
  weekly: WeeklyRow[];
  xp: Record<string, number>;
  levels: Record<string, number>;
  results: Record<string, LessonResult>;
  srs: SrsRow[];
  weak: WeakRow[];
  passedProblems: string[];
  refresh: () => void;
}

interface Server {
  summary: ProgressSummary | null;
  weekly: WeeklyRow[];
  skills: SkillRow[];
  states: LessonStateRow[];
  srs: SrsRow[];
  weak: WeakRow[];
  passed: string[];
}

async function fetchServer(userId: string): Promise<Server> {
  const q = <T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> =>
    Promise.resolve(p).then((r) => {
      if (r.error) throw r.error;
      return r.data as T;
    });
  const [summary, weekly, skills, states, srs, weak, attempts] = await Promise.all([
    q<ProgressSummary | null>(supabase.from('progress_summary').select('*').eq('user_id', userId).maybeSingle()),
    q<WeeklyRow[]>(supabase.from('weekly_stats').select('week_start, minutes, lessons, problems, points').eq('user_id', userId).order('week_start', { ascending: false }).limit(12)),
    q<SkillRow[]>(supabase.from('skill_mastery').select('skill, xp, level, correct_count, wrong_count').eq('user_id', userId)),
    q<LessonStateRow[]>(supabase.from('lesson_state').select('lesson_id, status, times_completed, quiz_correct, quiz_total, last_completed_at').eq('user_id', userId)),
    q<SrsRow[]>(supabase.from('srs_cards').select('card_id, box, due_at, reviews, lapses, last_reviewed_at').eq('user_id', userId).limit(2000)),
    q<WeakRow[]>(supabase.from('weak_spots').select('skill, term, score, wrong_count, hint_count, lapse_count, correct_days, status, last_event_at').eq('user_id', userId)),
    q<Array<{ problem_id: string }>>(supabase.from('attempts').select('problem_id').eq('user_id', userId).eq('passed', true).limit(2000)),
  ]);
  return { summary, weekly: weekly ?? [], skills: skills ?? [], states: states ?? [], srs: srs ?? [], weak: weak ?? [], passed: (attempts ?? []).map((a) => a.problem_id) };
}

/**
 * Everything the meters, the home page and the review need, in one shape. Signed in: the server's derived tables.
 * Signed out: the same numbers computed from the events on this device (no spaced repetition or weak spots, which need an account).
 */
export function useProgressData(): ProgressData {
  const auth = useAuth();
  const local = useLocalProgress();
  const pending = usePendingCount();
  const [server, setServer] = useState<{ user: string; data: Server } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const userId = auth.status === 'authed' ? auth.userId : null;
  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    fetchServer(userId).then(
      (data) => live && (setServer({ user: userId, data }), setFailed(null)),
      () => live && setFailed(userId),
    );
    return () => {
      live = false;
    };
  }, [userId, tick]);

  // fetch again when the events waiting to be sent have all been confirmed, and when the tab comes back into view
  const lastPending = useRef(pending);
  useEffect(() => {
    if (lastPending.current > 0 && pending === 0) refresh();
    lastPending.current = pending;
  }, [pending, refresh]);
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [refresh]);

  return useMemo<ProgressData>(() => {
    const now = new Date();
    if (userId) {
      const s = server && server.user === userId ? server.data : null;
      if (!s) return { ...emptyData(refresh), source: 'server', status: failed === userId ? 'error' : 'loading' };
      const xp = Object.fromEntries(s.skills.map((r) => [r.skill, r.xp]));
      return {
        source: 'server',
        status: 'ready',
        lessons: s.summary?.lessons_completed ?? 0,
        problems: s.summary?.problems_solved ?? 0,
        minutes: s.summary?.minutes_total ?? 0,
        points: s.summary?.points_total ?? 0,
        streak: effectiveStreak(s.summary?.streak_current ?? 0, s.summary?.last_active_date ?? null, now),
        streakBest: s.summary?.streak_best ?? 0,
        weekly: s.weekly,
        xp,
        levels: Object.fromEntries(s.skills.map((r) => [r.skill, r.level])),
        results: Object.fromEntries(s.states.map((r) => [r.lesson_id, { completed: r.status === 'completed', correct: r.quiz_correct, total: r.quiz_total }])),
        srs: s.srs,
        weak: s.weak,
        passedProblems: s.passed,
        refresh,
      };
    }
    const d = deriveFromEvents(queue.all());
    return {
      ...emptyData(refresh),
      source: 'local',
      status: auth.status === 'loading' ? 'loading' : 'ready',
      lessons: Object.values(d.lessons).filter((l) => l.completed).length,
      problems: d.problemsPassed,
      minutes: d.minutes,
      streak: local.streak,
      xp: d.skillXp,
      levels: levelsFromXp(d.skillXp),
      results: d.lessons,
      passedProblems: Object.keys(local.problems).filter((k) => local.problems[k]!.passed),
    };
    // `local` changes whenever the queue does, so it is the dependency that refreshes the derived numbers
  }, [userId, server, failed, local, auth.status, refresh]);
}

function emptyData(refresh: () => void): ProgressData {
  return { source: 'local', status: 'ready', lessons: 0, problems: 0, minutes: 0, points: 0, streak: 0, streakBest: 0, weekly: [], xp: {}, levels: {}, results: {}, srs: [], weak: [], passedProblems: [], refresh };
}
