import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { content } from '@/features/lesson/content';
import type { Term } from '@/features/lesson/types';
import { useAsync } from '@/features/lesson/hooks';
import { progress, useProgress } from '@/features/lesson/progress';
import { loadIndex, loadInterviewMeta, loadQuestions, loadRoles } from './lib/content';

export const useRoles = () => useAsync(loadRoles, 'roles');
export const useIndex = () => useAsync(loadIndex, 'index');
export const useInterviewMeta = () => useAsync(loadInterviewMeta, 'meta');
export const useQuestions = () => useAsync(loadQuestions, 'questions');

const KEY = 'atlas.role.v1';
const listeners = new Set<() => void>();
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/**
 * The role the learner is aiming at. The choice is shared by the path page (which keeps it as the lesson "track"),
 * the interview room and the progress page: changing it in one place changes it everywhere.
 */
export function useRoleChoice(): [string, (id: string) => void] {
  const stored = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    read,
    () => null,
  );
  const track = useProgress().track;
  const set = useCallback((id: string) => {
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* private mode: the choice lasts for this visit through the lesson store */
    }
    progress.setTrack(id);
    listeners.forEach((l) => l());
  }, []);
  return [stored ?? track ?? 'bi_de', set];
}

/** Glossary entries for some term ids (each fetched from its own chunk, once). Unknown ids are left out. `ready` is false while they load. */
export function useTermsState(ids: readonly string[]): { terms: Map<string, Term>; ready: boolean } {
  const key = useMemo(() => [...new Set(ids)].sort().join('|'), [ids]);
  const res = useAsync(
    () =>
      Promise.all(key ? key.split('|').map((id) => content.term(id).catch(() => null)) : []).then(
        (xs) => new Map(xs.filter((t): t is Term => !!t).map((t) => [t.id, t])),
      ),
    key,
  );
  return useMemo(() => ({ terms: res.status === 'ready' ? res.data : new Map<string, Term>(), ready: res.status !== 'loading' }), [res]);
}
export const useTerms = (ids: readonly string[]): Map<string, Term> => useTermsState(ids).terms;
