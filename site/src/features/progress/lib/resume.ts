import { useSyncExternalStore } from 'react';
import { supabase } from '@/platform/client';
import { getAuth } from '@/platform/auth/store';
import { progress, type LessonState } from '@/features/lesson/progress';

/**
 * "Continue where I left off". Two things are remembered:
 *  1. the lesson state (how far, which answers, written answers), kept by the lesson page in this browser;
 *  2. a pointer to the lesson touched last.
 * Signed in, both are copied to the account (table resume_state, backend migration 5) after every change and restored on
 * the next sign-in on any device. Offline, the browser copy keeps working and is pushed later.
 */

const POINTER_KEY = 'atlas.resume.v1';
const MAX_ANSWER = 3000;

export interface ResumePointer {
  lesson: string | null;
  lessonAt: string | null;
  problem: string | null;
  problemAt: string | null;
}
const emptyPointer = (): ResumePointer => ({ lesson: null, lessonAt: null, problem: null, problemAt: null });

let pointer: ResumePointer = readPointer();
const listeners = new Set<() => void>();

function readPointer(): ResumePointer {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(POINTER_KEY);
    return raw ? { ...emptyPointer(), ...(JSON.parse(raw) as Partial<ResumePointer>) } : emptyPointer();
  } catch {
    return emptyPointer();
  }
}
function writePointer(next: ResumePointer) {
  pointer = next;
  try {
    localStorage.setItem(POINTER_KEY, JSON.stringify(next));
  } catch {
    /* private mode: the pointer lives for this visit */
  }
  listeners.forEach((l) => l());
}
export const getPointer = () => pointer;
export function usePointer(): ResumePointer {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), getPointer, getPointer);
}
export function touchLesson(id: string, at = new Date().toISOString()) {
  if (pointer.lesson === id && pointer.lessonAt && at.slice(0, 16) === pointer.lessonAt.slice(0, 16)) return;
  writePointer({ ...pointer, lesson: id, lessonAt: at });
}
export function touchProblem(id: string, at = new Date().toISOString()) {
  writePointer({ ...pointer, problem: id, problemAt: at });
}
/** Test helper. */
export function resetPointer() {
  writePointer(emptyPointer());
}

/* ───────────── merging two copies of one lesson ───────────── */

/** Union of what two devices know. Neither side loses an answer: the earlier completion, the further position, all ticks. */
export function mergeLessonState(local: LessonState | undefined, remote: Partial<LessonState> | undefined): LessonState {
  const a: LessonState = local ?? { reached: 0 };
  const b = remote ?? {};
  const completed = [a.completed, b.completed].filter((x): x is string => !!x).sort()[0];
  const quiz = { ...(b.quiz ?? {}), ...(a.quiz ?? {}) }; // the first answer counts: this device's answer wins on a conflict
  const bugPicked = [...new Set([...(a.bug?.picked ?? []), ...(b.bug?.picked ?? [])])].sort((x, y) => x - y);
  const merged: LessonState = {
    reached: Math.max(a.reached ?? 0, b.reached ?? 0),
    ...(completed ? { completed } : {}),
    ...(Object.keys(quiz).length ? { quiz } : {}),
    ...(a.bug || b.bug ? { bug: { picked: bugPicked, solved: Boolean(a.bug?.solved || b.bug?.solved) } } : {}),
    ...((a.answer || b.answer) ? { answer: (a.answer && a.answer.length >= (b.answer?.length ?? 0) ? a.answer : b.answer) ?? '' } : {}),
    ...(a.revealed || b.revealed ? { revealed: true } : {}),
    ...((a.rubric?.length || b.rubric?.length) ? { rubric: [...new Set([...(a.rubric ?? []), ...(b.rubric ?? [])])].sort((x, y) => x - y) } : {}),
  };
  return merged;
}

export const sameState = (x: LessonState | undefined, y: LessonState | undefined) => JSON.stringify(mergeLessonState(x, undefined)) === JSON.stringify(mergeLessonState(y, undefined));

/** What is sent to the server: the written answer is capped so one row stays far below 8000 bytes. */
export function packState(s: LessonState): LessonState {
  return { ...s, ...(s.answer ? { answer: s.answer.slice(0, MAX_ANSWER) } : {}) };
}

/* ───────────── sync with the account ───────────── */

interface RemoteRow {
  ref_kind: 'lesson' | 'problem';
  ref_id: string;
  state: Partial<LessonState> & Record<string, unknown>;
  updated_at: string;
}

const pushed = new Map<string, string>();
let lastSeen = new Map<string, string>();
const dirty = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let hydratedFor: string | null = null;
let hydrating = false;

async function push() {
  const userId = getAuth().userId;
  if (!userId || hydratedFor !== userId) return;
  const ids = [...dirty].slice(0, 20);
  for (const id of ids) {
    const state = packState(progress.lesson(id));
    const body = JSON.stringify(state);
    if (pushed.get(id) === body) {
      dirty.delete(id);
      continue;
    }
    const { error } = await supabase.rpc('save_resume', { p_kind: 'lesson', p_ref: id, p_state: state });
    if (error) {
      timer = setTimeout(() => void push(), 30_000);
      return;
    }
    pushed.set(id, body);
    dirty.delete(id);
  }
  if (dirty.size) timer = setTimeout(() => void push(), 500);
}
const schedule = (ms = 2500) => {
  clearTimeout(timer);
  timer = setTimeout(() => void push(), ms);
};

/** Writes one problem's state (code, hints) to the account. For the arena; lessons are handled here. */
export async function saveProblemResume(problemId: string, state: Record<string, unknown>): Promise<void> {
  touchProblem(problemId);
  if (!getAuth().userId) return;
  await supabase.rpc('save_resume', { p_kind: 'problem', p_ref: problemId, p_state: state });
}
export async function loadProblemResume(problemId: string): Promise<Record<string, unknown> | null> {
  if (!getAuth().userId) return null;
  const { data } = await supabase.from('resume_state').select('state').eq('ref_kind', 'problem').eq('ref_id', problemId).maybeSingle();
  return (data as { state: Record<string, unknown> } | null)?.state ?? null;
}

/** Pulls the account's positions into this browser (union merge), then pushes whatever this browser knows that the account does not. */
export async function hydrate(userId: string): Promise<void> {
  if (hydrating || hydratedFor === userId) return;
  hydrating = true;
  try {
    const { data, error } = await supabase.from('resume_state').select('ref_kind, ref_id, state, updated_at').order('updated_at', { ascending: false }).limit(500);
    if (error) throw error;
    const rows = (data ?? []) as RemoteRow[];
    let newest: RemoteRow | undefined;
    for (const r of rows) {
      if (r.ref_kind === 'problem') {
        if (!pointer.problemAt || r.updated_at > pointer.problemAt) writePointer({ ...pointer, problem: r.ref_id, problemAt: r.updated_at });
        continue;
      }
      if (!newest) newest = r;
      const local = progress.get().lessons[r.ref_id];
      const merged = mergeLessonState(local, r.state);
      if (!sameState(local, merged)) {
        progress.patch(r.ref_id, merged);
        lastSeen.set(r.ref_id, JSON.stringify(progress.lesson(r.ref_id)));
      }
      pushed.set(r.ref_id, JSON.stringify(packState(progress.lesson(r.ref_id))));
    }
    if (newest && (!pointer.lessonAt || newest.updated_at > pointer.lessonAt)) writePointer({ ...pointer, lesson: newest.ref_id, lessonAt: newest.updated_at });
    hydratedFor = userId;
    // anything this browser has that the account lacks (made before signing in, or offline)
    for (const id of Object.keys(progress.get().lessons)) if (!pushed.has(id) || pushed.get(id) !== JSON.stringify(packState(progress.lesson(id)))) dirty.add(id);
    if (dirty.size) schedule(300);
  } catch {
    setTimeout(() => void maybeHydrate(), 20_000);
  } finally {
    hydrating = false;
  }
}

function maybeHydrate() {
  const id = getAuth().userId;
  if (id) return hydrate(id);
  if (hydratedFor) {
    hydratedFor = null;
    pushed.clear();
    dirty.clear();
  }
  return undefined;
}

let started = false;
/** Called once from the progress manifest. Tracks lesson changes, restores on sign-in, keeps the pointer fresh. */
export function startResumeSync(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  lastSeen = new Map(Object.entries(progress.get().lessons).map(([id, s]) => [id, JSON.stringify(s)]));
  progress.subscribe(() => {
    if (hydrating) return; // our own restore: not a change the learner made
    for (const [id, s] of Object.entries(progress.get().lessons)) {
      const body = JSON.stringify(s);
      if (lastSeen.get(id) !== body) {
        lastSeen.set(id, body);
        dirty.add(id);
        touchLesson(id);
      }
    }
    if (dirty.size) schedule();
  });
  supabase.auth.onAuthStateChange(() => queueMicrotask(() => void maybeHydrate()));
  void maybeHydrate();
  // the auth store may settle after this runs: look again shortly
  setTimeout(() => void maybeHydrate(), 1500);
}
