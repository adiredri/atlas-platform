import { describe, expect, it, vi } from 'vitest';
import { ContentClient, normalizeSearch, type ContentManifest } from './client';

// Expected values were produced by tools/course_ci build_content.normalize_search, so a change to either
// side that breaks the shared contract fails here.
const PARITY: Array<[string, string]> = [
  ["איך דימנשן זוכר את העבר", "איכ דימנשנ זוכר את העבר"],
  ["SCD Type 2", "scd type 2"],
  ["שָׁלוֹם עוֹלָם", "שלומ עולמ"],
  ["סוף: ך ם ן ף ץ", "סופ כ מ נ פ צ"],
  ["snake_case-and-kebab", "snake case and kebab"],
  ["  Hello,   World!  ", "hello world"],
  ["MERGE INTO t (a, b)", "merge into t a b"],
  ["Straße", "strasse"],
  ["מס' 12 – טווח", "מס 12 טווח"],
  ["x·y", "x y"],
  ["עמלות/תשלומים", "עמלות תשלומימ"],
  ["ǅ DŽ", "ǆ dž"],
  ["Ünïcode ñ", "ünïcode ñ"],
];

describe('normalizeSearch', () => {
  it.each(PARITY)('matches the Python build for %j', (input, expected) => {
    expect(normalizeSearch(input)).toBe(expected);
  });
});

const manifest: ContentManifest = {
  version: 1,
  commit: 'abc1234',
  domains: [],
  search_normalize: '',
  areas: {
    path: { count: 2, files: [{ name: 'path-1.json', bytes: 10, hash: 'h1' }], lookup: { a: 'path-1.json', b: 'path-1.json' } },
    glossary: { count: 1, files: [{ name: 'glossary-1.json', bytes: 10, hash: 'h2' }], lookup: { t: 'glossary-1.json' } },
  },
};

function fakeFetch() {
  const calls: string[] = [];
  const f = vi.fn(async (url: string) => {
    calls.push(url);
    const body = url.includes('manifest.json')
      ? manifest
      : url.includes('path-1')
        ? { area: 'path', items: [{ id: 'a' }, { id: 'b' }] }
        : url.includes('glossary-1')
          ? { area: 'glossary', items: [{ id: 't' }] }
          : null;
    return { ok: body !== null, status: body ? 200 : 404, json: async () => body };
  });
  return { f, calls };
}

describe('ContentClient', () => {
  it('loads the manifest once and only the chunk that holds the item, with the hash as cache key', async () => {
    const { f, calls } = fakeFetch();
    const c = new ContentClient('/content', f);
    expect(await c.item('path', 'b')).toEqual({ id: 'b' });
    expect(await c.item('path', 'a')).toEqual({ id: 'a' });
    expect(calls).toEqual(['/content/manifest.json', '/content/path-1.json?v=h1']);
  });

  it('answers undefined for an id the manifest does not know, without fetching a chunk', async () => {
    const { f, calls } = fakeFetch();
    const c = new ContentClient('/content', f);
    expect(await c.item('path', 'zzz')).toBeUndefined();
    expect(await c.item('nope', 'a')).toBeUndefined();
    expect(calls).toEqual(['/content/manifest.json']);
  });

  it('lists ids from the manifest and reads whole areas', async () => {
    const { f } = fakeFetch();
    const c = new ContentClient('/content', f);
    expect(await c.ids('path')).toEqual(['a', 'b']);
    expect(await c.all('glossary')).toEqual([{ id: 't' }]);
    expect(await c.all('missing')).toEqual([]);
  });

  it('does not cache a failed manifest request', async () => {
    let n = 0;
    const f = vi.fn(async () => (++n === 1 ? { ok: false, status: 503, json: async () => null } : { ok: true, status: 200, json: async () => manifest }));
    const c = new ContentClient('/content', f);
    await expect(c.manifest()).rejects.toThrow('503');
    await expect(c.manifest()).resolves.toMatchObject({ commit: 'abc1234' });
  });
});
