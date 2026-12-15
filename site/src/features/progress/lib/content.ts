import { content } from '@/content/client';
import type { IndexedLesson, ProgressIndex, RolesContent, Round, BankQuestion, StoriesContent } from './types';

/** Loaders for the areas this workstream owns. Each result is fetched once per page load. */
let rolesP: Promise<RolesContent> | null = null;
let indexP: Promise<ProgressIndex> | null = null;
let metaP: Promise<{ rounds: Round[]; stories: StoriesContent | null }> | null = null;
let questionsP: Promise<BankQuestion[]> | null = null;

export function loadRoles(): Promise<RolesContent> {
  rolesP ??= content.all<RolesContent>('roles').then((xs) => xs[0] ?? { id: 'roles', skills: [], roles: [] });
  return rolesP;
}
export function loadIndex(): Promise<ProgressIndex> {
  indexP ??= content.all<{ id: string; lessons: IndexedLesson[] }>('progress-index').then((xs) => ({ id: 'progress-index', lessons: xs.flatMap((x) => x.lessons) }));
  return indexP;
}
export function loadInterviewMeta() {
  metaP ??= content.all<{ id: string; rounds?: Round[] }>('interview-meta').then((xs) => ({
    rounds: xs.find((x) => x.id === 'rounds')?.rounds ?? [],
    stories: (xs.find((x) => x.id === 'stories') as unknown as StoriesContent | undefined) ?? null,
  }));
  return metaP;
}
export function loadQuestions(): Promise<BankQuestion[]> {
  questionsP ??= content.all<BankQuestion>('interview');
  return questionsP;
}
/** Test helper: forget what was fetched. */
export function resetContentCache() {
  rolesP = indexP = metaP = questionsP = null;
}

export const lessonById = (index: ProgressIndex): Map<string, IndexedLesson> => new Map(index.lessons.map((l) => [l.id, l]));
