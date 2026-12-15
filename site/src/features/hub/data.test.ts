import { describe, expect, it } from 'vitest';
import { buildRegistry } from '@/app/features';
import manifest from './manifest';
import hub from './data/hub.json';
import type { HubData } from './types';

const d = hub as unknown as HubData;
const keys = new Set(d.tables.map((t) => t.key));
const ids = new Set(d.tables.map((t) => t.id));

describe('hub.json is internally consistent', () => {
  it('has unique table ids, keys and ADR anchors', () => {
    expect(ids.size).toBe(d.tables.length);
    expect(keys.size).toBe(d.tables.length);
    expect(new Set(d.adrs.map((a) => a.key)).size).toBe(d.adrs.length);
  });

  it('every lineage edge points at a table that exists, and every table has a key and a writer', () => {
    for (const t of d.tables) {
      for (const k of [...t.lineage.upstream, ...t.lineage.downstream]) expect(keys.has(k), `${t.key} -> ${k}`).toBe(true);
      if (t.layer !== 'serving') {
        expect(t.keys.primary.length, t.key).toBeGreaterThan(0);
        expect(t.writer, t.key).not.toBeNull();
      }
    }
  });

  it('upstream and downstream agree with each other', () => {
    const by = new Map(d.tables.map((t) => [t.key, t]));
    for (const t of d.tables) {
      for (const u of t.lineage.upstream) if (by.get(u)?.layer !== 'serving') expect(by.get(u)?.lineage.downstream, `${u} should list ${t.key}`).toContain(t.key);
    }
  });

  it('every column named as a key exists on the table', () => {
    for (const t of d.tables) for (const k of t.keys.primary) expect(t.columns.map((c) => c.name), t.key).toContain(k);
  });

  it('every task depends only on tasks of its own job', () => {
    for (const j of d.jobs) {
      const names = new Set(j.tasks.map((t) => t.key));
      for (const t of j.tasks) for (const x of t.depends_on) expect(names.has(x.task), `${j.id}.${t.key} -> ${x.task}`).toBe(true);
    }
  });

  it('the pages, guides and story only link to routes and tables that exist', () => {
    const routes = new Set(['/hub/story', '/hub/lineage', '/hub/day', '/hub/architecture', '/hub/jobs', '/hub/adrs', '/hub/history', '/hub/tables']);
    for (const g of d.guides) {
      for (const s of g.steps) {
        const m = /^\/hub\/table\/(.+)$/.exec(s.to);
        if (m) expect(ids.has(m[1] ?? ''), s.to).toBe(true);
        else expect(routes.has(s.to), s.to).toBe(true);
      }
    }
    for (const s of d.story.steps) for (const k of s.tables ?? []) expect(keys.has(k), k).toBe(true);
    for (const n of [...d.architecture.nodes, ...d.architecture.rails]) for (const k of n.tables ?? []) expect(keys.has(k), k).toBe(true);
  });

  it('every day step names a real job and task', () => {
    for (const s of d.day) {
      const job = d.jobs.find((j) => j.id === s.job);
      expect(job, s.job).toBeDefined();
      expect(job?.tasks.map((t) => t.key), s.job).toContain(s.task);
    }
  });
});

describe('hub feature manifest', () => {
  it('registers without clashing and all hub routes sit under /hub', () => {
    const reg = buildRegistry([manifest]);
    expect(reg.routes.length).toBeGreaterThanOrEqual(10);
    for (const r of reg.routes) expect(r.path === '/hub' || r.path.startsWith('/hub/')).toBe(true);
  });
});
