import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PREFS_KEY, writeStored, type Prefs } from './prefs';

const dark: Prefs = { theme: 'dark', textScale: 115, spacing: 'normal', font: 'site', contrast: 'normal', motion: 'system', links: 'normal', reading: false, colorblind: false };

async function boot(opts: { userId: string | null; server: { preferences: unknown; updated_at: string } | null; stored?: { prefs: Prefs; t: number } }) {
  vi.resetModules();
  localStorage.clear();
  if (opts.stored) writeStored(localStorage, opts.stored.prefs, opts.stored.t);
  const upserts: unknown[] = [];
  const client = {
    auth: {
      onAuthStateChange: vi.fn(),
      getSession: async () => ({ data: { session: opts.userId ? { user: { id: opts.userId } } : null } }),
    },
    from: () => ({
      select: () => ({ maybeSingle: async () => ({ data: opts.server, error: null }) }),
      upsert: (row: unknown) => {
        upserts.push(row);
        return { select: () => ({ maybeSingle: async () => ({ data: { updated_at: '2026-12-15T12:00:00Z' }, error: null }) }) };
      },
    }),
  };
  vi.doMock('@/platform/client', () => ({ supabase: client }));
  const store = await import('./store');
  return { store, upserts };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('prefs store', () => {
  beforeEach(() => {
    for (const n of document.documentElement.getAttributeNames()) if (n.startsWith('data-')) document.documentElement.removeAttribute(n);
  });

  it('applies and saves a change at once, without touching the server while signed out', async () => {
    const { store, upserts } = await boot({ userId: null, server: null });
    store.startPrefsSync();
    store.setPref('theme', 'dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}').prefs.theme).toBe('dark');
    await settle();
    expect(upserts).toHaveLength(0);
  });

  it('adopts the account copy when it is newer than anything changed on this device', async () => {
    const { store } = await boot({ userId: 'u1', server: { preferences: dark, updated_at: '2026-12-15T11:00:00Z' } });
    store.startPrefsSync();
    await settle();
    expect(store.getPrefs()).toEqual(dark);
    expect(document.documentElement.getAttribute('data-text')).toBe('115');
  });

  it('sends this device\'s choices when they are newer than the account copy', async () => {
    const { store, upserts } = await boot({
      userId: 'u1',
      server: { preferences: dark, updated_at: '2026-12-15T09:00:00Z' },
      stored: { prefs: { ...dark, theme: 'light' }, t: Date.parse('2026-12-15T10:00:00Z') },
    });
    store.startPrefsSync();
    await settle();
    expect(upserts).toEqual([{ preferences: { ...dark, theme: 'light' } }]);
  });

  it('a first sign-in with nothing saved anywhere sends nothing', async () => {
    const { store, upserts } = await boot({ userId: 'u1', server: null });
    store.startPrefsSync();
    await settle();
    expect(upserts).toHaveLength(0);
  });

  it('the account copy is sanitised before it is applied', async () => {
    const { store } = await boot({ userId: 'u1', server: { preferences: { theme: 'neon', textScale: 150, junk: 1 }, updated_at: '2026-12-15T11:00:00Z' } });
    store.startPrefsSync();
    await settle();
    expect(store.getPrefs()).toMatchObject({ theme: 'system', textScale: 150 });
  });
});
