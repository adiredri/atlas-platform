import { content, type SearchRecord } from '@/content/client';
import type { GlossaryDomain, GlossaryTerm, LibraryEntry } from './types';

/** Reads the compiled glossary (`/content/glossary-N.json`, `library-N.json`). Every promise is shared, and a failure is not cached. */

function once<T>(load: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | undefined;
  return () => {
    p ??= load().catch((e) => {
      p = undefined;
      throw e;
    });
    return p;
  };
}

export const loadGlossary = once(() => content.all<GlossaryTerm>('glossary'));
export const loadDomains = once(async (): Promise<GlossaryDomain[]> => (await content.manifest()).domains);

/** lesson id -> Hebrew title, from the small search index (never the lesson bodies) */
export const loadLessonTitles = once(async () => {
  const recs = await content.all<SearchRecord>('search');
  return new Map(recs.filter((r) => r.k === 'lesson').map((r) => [r.id, r.t] as const));
});

export const loadTerm = (id: string) => content.item<GlossaryTerm>('glossary', id);
export const loadEntry = (id: string) => content.item<LibraryEntry>('library', id);
