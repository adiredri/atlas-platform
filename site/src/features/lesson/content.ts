import type { Lesson, Manifest, ModuleData, SearchRecord, Term } from './types';

/*
  Loads the compiled course content (site/public/content, built by tools/course_ci). Every file is
  fetched once and cached for the session. Files are named by area and chunk; the manifest says
  which chunk holds an id, so a lesson page fetches the manifest plus one 100 KB file.
*/

export type Fetcher = (url: string) => Promise<unknown>;

const defaultFetch: Fetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`content ${url}: ${res.status}`);
  return res.json();
};

export class ContentStore {
  private manifestP: Promise<Manifest> | null = null;
  private files = new Map<string, Promise<unknown[]>>();
  constructor(
    private readonly fetcher: Fetcher = defaultFetch,
    private readonly base = '/content/',
  ) {}

  manifest(): Promise<Manifest> {
    this.manifestP ??= this.fetcher(`${this.base}manifest.json`) as Promise<Manifest>;
    return this.manifestP;
  }

  private chunk(name: string, hash: string): Promise<unknown[]> {
    let p = this.files.get(name);
    if (!p) {
      p = this.fetcher(`${this.base}${name}?v=${hash}`).then((j) => (j as { items: unknown[] }).items);
      this.files.set(name, p);
    }
    return p;
  }

  /** All items of one area, in chunk order. */
  async all<T>(area: string): Promise<T[]> {
    const m = await this.manifest();
    const a = m.areas[area];
    if (!a) return [];
    const parts = await Promise.all(a.files.map((f) => this.chunk(f.name, f.hash)));
    return parts.flat() as T[];
  }

  /** One item by id, fetching only the chunk that holds it. Resolves to null when the id is unknown. */
  async one<T extends { id: string }>(area: string, id: string): Promise<T | null> {
    const m = await this.manifest();
    const a = m.areas[area];
    const name = a?.lookup[id];
    if (!a || !name) return null;
    const file = a.files.find((f) => f.name === name);
    if (!file) return null;
    const items = (await this.chunk(file.name, file.hash)) as T[];
    return items.find((i) => i.id === id) ?? null;
  }

  lesson(id: string) {
    return this.one<Lesson>('path', id);
  }
  term(id: string) {
    return this.one<Term>('glossary', id);
  }
  modules() {
    return this.all<ModuleData>('modules');
  }
  search() {
    return this.all<SearchRecord>('search');
  }
}

export const content = new ContentStore();
