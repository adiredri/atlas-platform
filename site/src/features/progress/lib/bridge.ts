import { content } from '@/content/client';
import { track } from '@/platform/progress/store';
import type { ProgressKind } from '@/platform/types';
import { progress, type ProgressEventDetail } from '@/features/lesson/progress';
import { loadIndex, loadRoles } from './content';
import { skillOfModule } from './readiness';
import { lessonQuestionCard, termCard } from './srs';
import type { IndexedLesson, SkillDef } from './types';

/**
 * The lesson page keeps its own local state and announces what happens as an "atlas:progress" window event
 * (features/lesson/progress.ts). This bridge turns those announcements into the six event kinds of the progress log,
 * with the skill, term and cards that the server's meters need (backend/SCHEMA.md). It is the only place in the site
 * where lesson activity becomes `track()` calls.
 */

export interface TrackCall {
  kind: ProgressKind;
  refId: string | null;
  payload: Record<string, unknown>;
}

export interface BridgeContext {
  skills: SkillDef[];
  lessons: Map<string, IndexedLesson>;
  /** true when every lesson of the module is completed on this device */
  isCompleted: (lessonId: string) => boolean;
  /** the glossary term that the question text mentions, or '' */
  termFor?: (lessonId: string, questionId: string) => string;
}

const SLUG = /^[a-z0-9][a-z0-9_.:-]{0,47}$/;
export const slug = (s: string | null | undefined): string | undefined => (s && SLUG.test(s) ? s : undefined);

/** Pure mapping from one lesson announcement to zero or more track() calls. */
export function mapLessonEvent(d: ProgressEventDetail, ctx: BridgeContext): TrackCall[] {
  const lesson = ctx.lessons.get(d.lesson);
  const skill = lesson ? slug(skillOfModule(ctx.skills, lesson.module)) : undefined;
  const base = { lesson: d.lesson, ...(skill ? { skill } : {}) };
  switch (d.type) {
    case 'quiz_answer': {
      const q = String(d.data?.question ?? '');
      if (!q) return [];
      const term = slug(ctx.termFor?.(d.lesson, q));
      return [{ kind: 'quiz_answer', refId: `${d.lesson}:${q}`, payload: { ...base, correct: d.data?.correct === true, ...(term ? { term } : {}) } }];
    }
    case 'bug_hunt':
      return [{ kind: 'quiz_answer', refId: `${d.lesson}:bug`, payload: { ...base, correct: d.data?.solved === true } }];
    case 'lesson_completed': {
      const cards = lesson ? [...lesson.terms.map(termCard), ...(lesson.interview_q ? [lessonQuestionCard(lesson.id)] : [])].slice(0, 20) : [];
      const siblings = lesson ? [...ctx.lessons.values()].filter((l) => l.module === lesson.module) : [];
      const moduleDone = siblings.length > 0 && siblings.every((l) => l.id === d.lesson || ctx.isCompleted(l.id));
      return [
        {
          kind: 'lesson_completed',
          refId: d.lesson,
          payload: {
            ...(lesson ? { module: lesson.module, module_done: moduleDone } : {}),
            ...(skill ? { skills: [skill] } : {}),
            cards,
          },
        },
      ];
    }
    default:
      return [];
  }
}

/** Looks for a glossary term of the lesson inside the question text: "SCD2" or "as of join" for `as-of-join`. */
export function findTerm(text: string, terms: readonly string[], names: Record<string, string> = {}): string {
  const hay = text.toLowerCase();
  for (const t of terms) {
    const needles = [t.replace(/-/g, ' '), t, names[t]?.toLowerCase()].filter((x): x is string => !!x && x.length > 2);
    if (needles.some((n) => hay.includes(n))) return t;
  }
  return '';
}

const termCache = new Map<string, Promise<(q: string) => string>>();
/** Builds (once per lesson) a function question id -> term, from the lesson's quiz text and its terms. */
function termMatcher(lessonId: string, terms: string[]): Promise<(q: string) => string> {
  let p = termCache.get(lessonId);
  if (!p) {
    p = (async () => {
      try {
        const lesson = await content.item<{ id: string; quiz?: Array<{ id: string; q: string; options: Array<{ text: string }> }> }>('path', lessonId);
        const names: Record<string, string> = {};
        await Promise.all(
          terms.slice(0, 8).map(async (t) => {
            const term = await content.item<{ id: string; en?: string }>('glossary', t);
            if (term?.en) names[t] = term.en;
          }),
        );
        const text = new Map((lesson?.quiz ?? []).map((q) => [q.id, [q.q, ...q.options.map((o) => o.text)].join(' ')]));
        return (qid: string) => findTerm(text.get(qid) ?? '', terms, names);
      } catch {
        return () => '';
      }
    })();
    termCache.set(lessonId, p);
  }
  return p;
}

async function handle(d: ProgressEventDetail) {
  const [index, roles] = await Promise.all([loadIndex(), loadRoles()]);
  const lessons = new Map(index.lessons.map((l) => [l.id, l]));
  const lesson = lessons.get(d.lesson);
  let termFor: BridgeContext['termFor'];
  if (d.type === 'quiz_answer' && lesson) {
    const m = await termMatcher(lesson.id, lesson.terms);
    termFor = (_l, q) => m(q);
  }
  const calls = mapLessonEvent(d, { skills: roles.skills, lessons, isCompleted: (id) => Boolean(progress.get().lessons[id]?.completed), termFor });
  for (const c of calls) track(c.kind, c.refId, c.payload);
}

let started = false;
/** Called once from the progress feature's manifest. Safe on the server and in tests (no window = nothing happens). */
export function installProgressBridge(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('atlas:progress', (e) => {
    const d = (e as CustomEvent<ProgressEventDetail>).detail;
    if (d) void handle(d).catch(() => undefined);
  });
}

/* ───────────── study time: active minutes become `minutes` events ───────────── */

export const TIMER = { idleMs: 90_000, flushMinutes: 5 } as const;

/**
 * Counts a minute only while the tab is visible and the person did something in the last 90 seconds, and records
 * 5 active minutes at a time (plus the remainder when the page is hidden), so the weekly goal reflects real study.
 */
export function startStudyTimer(now: () => number = Date.now): () => void {
  if (typeof window === 'undefined') return () => undefined;
  let lastActive = now();
  let pendingMs = 0;
  let lastTick = now();
  const onActivity = () => {
    lastActive = now();
  };
  const flush = (force: boolean) => {
    const minutes = Math.floor(pendingMs / 60_000);
    if (minutes >= (force ? 1 : TIMER.flushMinutes)) {
      track('minutes', null, { minutes: Math.min(minutes, 240) });
      pendingMs -= minutes * 60_000;
    }
  };
  const tick = () => {
    const t = now();
    const dt = Math.min(t - lastTick, 15_000);
    lastTick = t;
    if (document.visibilityState === 'visible' && t - lastActive <= TIMER.idleMs) pendingMs += dt;
    flush(false);
  };
  const onHide = () => {
    if (document.visibilityState === 'hidden') {
      tick();
      flush(true);
    }
  };
  const opts = { passive: true } as const;
  for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const) window.addEventListener(ev, onActivity, opts);
  document.addEventListener('visibilitychange', onHide);
  const id = setInterval(tick, 10_000);
  return () => {
    clearInterval(id);
    for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const) window.removeEventListener(ev, onActivity);
    document.removeEventListener('visibilitychange', onHide);
  };
}
