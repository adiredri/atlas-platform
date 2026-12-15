/**
 * Reader for the course content that tools/course_ci builds into /content (see course/AUTHORING.md §11).
 *
 * `manifest.json` lists, per area, the chunk files (name, size, hash) and an `id -> file` lookup, so a page
 * loads only the chunk that holds what it shows. Chunks are fetched with `?v=<hash>`, so a new build is
 * never served from a stale cache. Areas: modules, path, glossary, library, problems, datasets, hub, search.
 */

export interface ChunkFile {
  name: string;
  bytes: number;
  hash: string;
}
export interface AreaManifest {
  count: number;
  files: ChunkFile[];
  lookup: Record<string, string>;
}
export interface DomainInfo {
  id: string;
  he: string;
  en: string;
  stage: string;
}
export interface ContentManifest {
  version: number;
  commit: string;
  areas: Record<string, AreaManifest>;
  domains: DomainInfo[];
  search_normalize: string;
}

/** One lesson as the build writes it. Section bodies are HTML sanitised at build time (nh3). */
export interface LessonSection {
  heading: string;
  html: string;
}
export interface CodeRef {
  path: string;
  symbol: string;
  line: number;
  url: string;
}
export interface Lesson {
  id: string;
  module: string;
  order: number;
  level: number;
  minutes: number;
  title_he: string;
  title_en: string;
  status: string;
  terms: string[];
  prereq_terms: string[];
  sections: LessonSection[];
  code_refs: CodeRef[];
  [more: string]: unknown;
}

export interface SearchRecord {
  id: string;
  /** area kind: lesson, term, tool, problem, table ... */
  k: string;
  /** Hebrew title */
  t: string;
  /** English title */
  e: string;
  /** normalised haystack */
  n: string;
}

const NIQQUD = /[֑-ׇ]/g;
const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

/** The same normalisation as tools/course_ci `normalize_search`: queries must be normalised this way to match `n`. */
export function normalizeSearch(text: string): string {
  return text
    .replace(NIQQUD, '')
    .replace(/[ךםןףץ]/g, (c) => FINALS[c] ?? c)
    .toLowerCase()
    .replace(/ß/g, 'ss') // casefold() in Python; the one common difference from toLowerCase
    .replace(/_/g, ' ')
    .replace(/[^\p{L}\p{N}֐-׿]+/gu, ' ')
    .trim();
}

type Fetch = (input: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

export class ContentClient {
  private manifestP?: Promise<ContentManifest>;
  private chunks = new Map<string, Promise<{ items: unknown[] }>>();

  constructor(
    private readonly base = '/content',
    private readonly doFetch: Fetch = (u) => fetch(u),
  ) {}

  private async getJson<T>(path: string): Promise<T> {
    const res = await this.doFetch(`${this.base}/${path}`);
    if (!res.ok) throw new Error(`content: ${path} answered ${res.status}`);
    return (await res.json()) as T;
  }

  manifest(): Promise<ContentManifest> {
    this.manifestP ??= this.getJson<ContentManifest>('manifest.json').catch((e) => {
      this.manifestP = undefined; // let a retry try again
      throw e;
    });
    return this.manifestP;
  }

  private async chunk(area: string, name: string): Promise<unknown[]> {
    const m = await this.manifest();
    const hash = m.areas[area]?.files.find((f) => f.name === name)?.hash ?? '';
    const key = `${area}/${name}`;
    let p = this.chunks.get(key);
    if (!p) {
      p = this.getJson<{ items: unknown[] }>(`${name}?v=${hash}`);
      this.chunks.set(key, p);
      p.catch(() => this.chunks.delete(key));
    }
    return (await p).items;
  }

  /** One item by id, or undefined when the area has no such id. Loads only the chunk that holds it. */
  async item<T extends { id: string }>(area: string, id: string): Promise<T | undefined> {
    const file = (await this.manifest()).areas[area]?.lookup[id];
    if (!file) return undefined;
    return (await this.chunk(area, file) as T[]).find((x) => x.id === id);
  }

  /** Every item of an area, chunk by chunk. */
  async all<T>(area: string): Promise<T[]> {
    const files = (await this.manifest()).areas[area]?.files ?? [];
    const parts = await Promise.all(files.map((f) => this.chunk(area, f.name)));
    return parts.flat() as T[];
  }

  /** The ids an area holds, from the manifest alone (no chunk is loaded). */
  async ids(area: string): Promise<string[]> {
    return Object.keys((await this.manifest()).areas[area]?.lookup ?? {});
  }
}

/** The client every page shares. */
export const content = new ContentClient();
