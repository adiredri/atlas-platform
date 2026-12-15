import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFS,
  LEGACY_THEME_KEY,
  PREFS_KEY,
  applyPrefs,
  isDefaultPrefs,
  pageKind,
  readStored,
  sanitizePrefs,
  toApplied,
  writeStored,
  type KV,
  type Prefs,
} from './prefs';

const memory = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};
const all: Prefs = { theme: 'dark', textScale: 130, spacing: 'wide', font: 'system', contrast: 'high', motion: 'reduce', links: 'strong', reading: true, colorblind: true };

describe('sanitizePrefs', () => {
  it('turns anything unusable into the defaults and drops unknown keys', () => {
    expect(sanitizePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(sanitizePrefs('x')).toEqual(DEFAULT_PREFS);
    expect(sanitizePrefs([1, 2])).toEqual(DEFAULT_PREFS);
    expect(sanitizePrefs({ theme: 'purple', textScale: 999, spacing: 1, extra: 'x' })).toEqual(DEFAULT_PREFS);
  });
  it('keeps every valid value', () => {
    expect(sanitizePrefs(all)).toEqual(all);
  });
  it('only accepts true for the boolean switches', () => {
    expect(sanitizePrefs({ reading: 'yes', colorblind: 1 })).toEqual(DEFAULT_PREFS);
  });
});

describe('toApplied / applyPrefs', () => {
  it('the defaults put nothing on the page', () => {
    const a = toApplied(DEFAULT_PREFS);
    expect(Object.values(a.attrs).every((v) => v === null)).toBe(true);
    expect(a.style['--fs-scale']).toBeNull();
    expect(isDefaultPrefs(DEFAULT_PREFS)).toBe(true);
  });

  it('every choice becomes its attribute and the text scale a CSS variable', () => {
    const root = document.createElement('html');
    applyPrefs(all, root);
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.getAttribute('data-text')).toBe('130');
    expect(root.getAttribute('data-spacing')).toBe('wide');
    expect(root.getAttribute('data-font')).toBe('system');
    expect(root.getAttribute('data-contrast')).toBe('high');
    expect(root.getAttribute('data-motion')).toBe('reduce');
    expect(root.getAttribute('data-links')).toBe('strong');
    expect(root.getAttribute('data-reading')).toBe('on');
    expect(root.getAttribute('data-cb')).toBe('on');
    expect(root.style.getPropertyValue('--fs-scale')).toBe('1.3');
  });

  it('going back to the defaults removes what was set', () => {
    const root = document.createElement('html');
    applyPrefs(all, root);
    applyPrefs(DEFAULT_PREFS, root);
    expect(root.getAttributeNames().filter((n) => n.startsWith('data-'))).toEqual([]);
    expect(root.style.getPropertyValue('--fs-scale')).toBe('');
  });
});

describe('storage', () => {
  it('round-trips and mirrors the theme under the legacy key', () => {
    const kv = memory();
    writeStored(kv, all, 1234);
    expect(readStored(kv)).toEqual({ prefs: all, t: 1234 });
    expect(kv.getItem(LEGACY_THEME_KEY)).toBe('dark');
    writeStored(kv, { ...all, theme: 'system' }, 1235);
    expect(kv.getItem(LEGACY_THEME_KEY)).toBeNull();
  });
  it('survives corrupted storage', () => {
    const kv = memory();
    kv.setItem(PREFS_KEY, '{nope');
    expect(readStored(kv)).toEqual({ prefs: DEFAULT_PREFS, t: 0 });
  });
  it('keeps a theme chosen with the first version of the site', () => {
    const kv = memory();
    kv.setItem(LEGACY_THEME_KEY, 'dark');
    expect(readStored(kv)).toEqual({ prefs: { ...DEFAULT_PREFS, theme: 'dark' }, t: 0 });
  });
});

describe('pageKind', () => {
  it('knows lesson pages', () => {
    expect(pageKind('/lesson/m05-l3')).toBe('lesson');
    expect(pageKind('/lessons')).toBe('other');
    expect(pageKind('/')).toBe('other');
  });
});

describe('public/theme-init.js (runs before first paint)', () => {
  const script = readFileSync(join(process.cwd(), 'public', 'theme-init.js'), 'utf8');
  const run = () => new Function(script)();
  beforeEach(() => {
    localStorage.clear();
    for (const n of document.documentElement.getAttributeNames()) if (n.startsWith('data-')) document.documentElement.removeAttribute(n);
    document.documentElement.style.removeProperty('--fs-scale');
  });

  it('produces exactly what applyPrefs produces', () => {
    writeStored(localStorage, all, 99);
    run();
    const fromScript = Object.fromEntries(document.documentElement.getAttributeNames().filter((n) => n !== 'data-page').map((n) => [n, document.documentElement.getAttribute(n)]));
    const fresh = document.createElement('html');
    applyPrefs(all, fresh);
    const fromApp = Object.fromEntries(fresh.getAttributeNames().map((n) => [n, fresh.getAttribute(n)]));
    expect(fromScript).toEqual(fromApp);
    expect(document.documentElement.style.getPropertyValue('--fs-scale')).toBe('1.3');
  });

  it('applies a theme saved by the first version of the site', () => {
    localStorage.setItem(LEGACY_THEME_KEY, 'light');
    run();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('ignores broken storage and refuses attribute names it does not own', () => {
    localStorage.setItem(PREFS_KEY, '{nope');
    expect(run).not.toThrow();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ applied: { attrs: { onclick: 'alert(1)', 'data-theme': 'dark' }, style: {} } }));
    run();
    expect(document.documentElement.hasAttribute('onclick')).toBe(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('marks the page kind', () => {
    run();
    expect(document.documentElement.getAttribute('data-page')).toBe('other');
  });
});
