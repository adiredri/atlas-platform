import { BI_FIRST_ORDER, PLANNED, ROLE_TRACKS, moduleIndex, type PlannedModule } from './curriculum';
import type { LessonIndexEntry, ModuleData } from './types';

/** A module as the path page shows it: planned metadata, overridden by built content when it exists. */
export interface PathModule extends PlannedModule {
  built: boolean;
  order: number;
  lessons: LessonIndexEntry[];
}

/**
 * Academy modules (SQL academy m20-m25 at /sql, Python academy m30-m35) have module order 100 to 119 and
 * their own pages, so they stay out of the path map. Path modules that come later in the curriculum
 * (organisation and business m40-m44 at 120 to 124, the AI track at 125) have order 120 and up and are shown.
 */
export const ACADEMY_ORDER_FROM = 100;
export const ACADEMY_ORDER_UNTIL = 120;

export function isAcademyOrder(order: number): boolean {
  return order >= ACADEMY_ORDER_FROM && order < ACADEMY_ORDER_UNTIL;
}

export function mergeModules(allBuilt: ModuleData[]): PathModule[] {
  const built = allBuilt.filter((m) => !isAcademyOrder(m.order));
  const byId = new Map(built.map((m) => [m.id, m]));
  const merged: PathModule[] = PLANNED.map((p, i) => {
    const b = byId.get(p.id);
    return b
      ? { id: b.id, stage: b.stage, cross: p.cross, coverage: b.coverage, title_he: b.title_he, title_en: b.title_en, summary: b.summary, built: true, order: b.order, lessons: b.lesson_index }
      : { ...p, built: false, order: i, lessons: [] };
  });
  // a built module that the static map does not know yet is still shown
  for (const b of built) {
    if (!PLANNED.some((p) => p.id === b.id)) {
      merged.push({ id: b.id, stage: b.stage, coverage: b.coverage, title_he: b.title_he, title_en: b.title_en, summary: b.summary, built: true, order: b.order, lessons: b.lesson_index });
    }
  }
  return merged.sort((a, b) => a.order - b.order);
}

/** Modules in the order a role should walk them. `bi_de` follows BI_FIRST_ORDER; the others follow the lifecycle. */
export function orderForTrack(modules: PathModule[], track: string): PathModule[] {
  if (track !== 'bi_de') return modules;
  const rank = (id: string) => {
    const i = BI_FIRST_ORDER.indexOf(id);
    return i === -1 ? BI_FIRST_ORDER.length + moduleIndex(id) : i;
  };
  return [...modules].sort((a, b) => rank(a.id) - rank(b.id));
}

/** Weight (0-3) of a module for a role track. Built module.yaml role weights win over the heatmap. */
export function weightFor(track: string, moduleId: string, builtRoles?: Record<string, number>): number {
  if (track !== 'bi_de' && builtRoles && typeof builtRoles[track] === 'number') return builtRoles[track];
  const t = ROLE_TRACKS.find((r) => r.id === track);
  const i = moduleIndex(moduleId);
  return t && i >= 0 ? (t.weights[i] ?? 0) : 1;
}

/** Every built lesson in lifecycle path order (what "next lesson" means for lessons and the validators). */
export function lessonSequence(modules: PathModule[]): Array<LessonIndexEntry & { module: string }> {
  return [...modules]
    .filter((m) => m.built)
    .sort((a, b) => a.order - b.order)
    .flatMap((m) => m.lessons.map((l) => ({ ...l, module: m.id })));
}

export function neighbours<T extends { id: string }>(seq: T[], id: string) {
  const i = seq.findIndex((l) => l.id === id);
  return { prev: i > 0 ? seq[i - 1]! : null, next: i >= 0 && i < seq.length - 1 ? seq[i + 1]! : null, index: i };
}
