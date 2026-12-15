import { loadDataset, type DatasetSpec } from '@/engines';
import { normalizeProblem, type ArenaProblem, type RawProblem } from './problem';

/**
 * Reads the compiled content (`/content/*.json`, written by `python -m tools.course_ci build`).
 * Files are fetched once per page load and kept in memory.
 */

export const CONTENT_BASE = '/content/';

interface AreaEntry {
  count: number;
  files: Array<{ name: string; bytes: number; hash: string }>;
  lookup: Record<string, string>;
}
export interface ContentManifest {
  commit: string;
  areas: Record<string, AreaEntry | undefined>;
}

const cache = new Map<string, Promise<unknown>>();

function fetchJson<T>(file: string, hash?: string): Promise<T> {
  const url = `${CONTENT_BASE}${file}${hash ? `?v=${hash}` : ''}`;
  let p = cache.get(url) as Promise<T> | undefined;
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
      return r.json() as Promise<T>;
    });
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

export const loadManifest = () => fetchJson<ContentManifest>('manifest.json');

async function loadChunk<T>(area: string, file: string): Promise<T[]> {
  const m = await loadManifest();
  const hash = m.areas[area]?.files.find((f) => f.name === file)?.hash;
  const doc = await fetchJson<{ items: T[] }>(file, hash);
  return doc.items;
}

export async function loadAreaItems<T>(area: string): Promise<T[]> {
  const m = await loadManifest();
  const entry = m.areas[area];
  if (!entry) return [];
  const chunks = await Promise.all(entry.files.map((f) => loadChunk<T>(area, f.name)));
  return chunks.flat();
}

export async function loadAreaItem<T>(area: string, id: string): Promise<T | null> {
  const m = await loadManifest();
  const file = m.areas[area]?.lookup[id];
  if (!file) return null;
  const items = await loadChunk<T & { id: string }>(area, file);
  return (items.find((i) => i.id === id) as T | undefined) ?? null;
}

function isArena(p: RawProblem): boolean {
  return p.lang === 'sql' || p.lang === 'python';
}

/** Every arena problem (SQL and Python), sorted by language and number. Design problems belong to another page. */
let loadedAll: ArenaProblem[] | null = null;

export async function loadArenaProblems(): Promise<ArenaProblem[]> {
  const raw = await loadAreaItems<RawProblem>('problems');
  loadedAll = raw
    .filter(isArena)
    .map(normalizeProblem)
    .sort((a, b) => (a.lang === b.lang ? a.number - b.number : a.lang === 'sql' ? -1 : 1));
  return loadedAll;
}

export const loadSqlProblems = async (): Promise<ArenaProblem[]> => (await loadArenaProblems()).filter((p) => p.lang === 'sql');
export const loadPythonProblems = async (): Promise<ArenaProblem[]> => (await loadArenaProblems()).filter((p) => p.lang === 'python');

/** Synchronous view of the problems if they are already loaded (the palette must not wait for the network). */
export function peekArenaProblems(): ArenaProblem[] | null {
  return loadedAll;
}
export const peekSqlProblems = (): ArenaProblem[] | null => loadedAll?.filter((p) => p.lang === 'sql') ?? null;

export async function loadSqlProblem(id: string): Promise<ArenaProblem | null> {
  const raw = await loadAreaItem<RawProblem>('problems', id);
  return raw && raw.lang === 'sql' ? normalizeProblem(raw) : null;
}

export async function loadProblemDataset(p: ArenaProblem): Promise<DatasetSpec> {
  if (p.inlineDataset) return p.inlineDataset;
  if (!p.datasetName) throw new Error(`${p.id}: no dataset`);
  return loadDataset(p.datasetName, { contentBase: new URL(CONTENT_BASE, window.location.origin).href });
}

/** term id -> Hebrew name, for topic chips. Failing to load it is harmless: the id is shown instead. */
export async function loadTermNames(): Promise<Record<string, string>> {
  try {
    const terms = await loadAreaItems<{ id: string; he: string }>('glossary');
    return Object.fromEntries(terms.map((t) => [t.id, t.he]));
  } catch {
    return {};
  }
}

export interface LessonIndexItem {
  id: string;
  order: number;
  title_he: string;
  title_en: string;
  minutes: number;
  level: number;
  status: string;
}
export interface ModuleDoc {
  id: string;
  order: number;
  title_he: string;
  title_en: string;
  summary: string;
  lesson_index: LessonIndexItem[];
}

export const loadModules = () => loadAreaItems<ModuleDoc>('modules');
