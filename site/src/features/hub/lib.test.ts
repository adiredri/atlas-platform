import { describe, expect, it } from 'vitest';
import { closure, codeLabel, codeUrl, depths, formatDuration, layoutGraph, retryText, searchTables } from './lib';
import type { Task, TableCard } from './types';

const t = (key: string, up: string[] = [], down: string[] = [], extra: Partial<TableCard> = {}): TableCard =>
  ({
    id: key.split('.')[1]?.replace(/_/g, '-') ?? key,
    key,
    name: key.split('.')[1] ?? key,
    layer: (key.split('.')[0] ?? 'silver') as TableCard['layer'],
    summary: '',
    grain: '',
    columns: [],
    lineage: { upstream: up, downstream: down },
    ...extra,
  }) as TableCard;

describe('code links', () => {
  it('pins to main with a line number, and leaves the line off for whole files', () => {
    expect(codeUrl({ path: 'a/b.py', line: 12 })).toBe('https://github.com/adiredri/insurance-agent-commissions/blob/main/a/b.py#L12');
    expect(codeUrl({ path: 'a/b.py', line: 1 })).toBe('https://github.com/adiredri/insurance-agent-commissions/blob/main/a/b.py');
  });
  it('labels a symbol as file#symbol', () => {
    expect(codeLabel({ path: 'src/x/dim_agent.py', symbol: 'run' })).toBe('dim_agent.py#run');
    expect(codeLabel({ path: 'src/x/dim_agent.py', symbol: '@file' })).toBe('dim_agent.py');
  });
});

describe('searchTables', () => {
  const tables = [
    t('silver.dim_agent', [], [], { summary: 'ממד הסוכנים', columns: [{ name: 'agent_sk', type: 'string', nullable: true }] }),
    t('gold.agent_leaderboard', [], [], { summary: 'דירוג' }),
  ];
  it('finds by a column name', () => expect(searchTables(tables, 'agent_sk').map((x) => x.name)).toEqual(['dim_agent']));
  it('finds by Hebrew summary', () => expect(searchTables(tables, 'דירוג').map((x) => x.name)).toEqual(['agent_leaderboard']));
  it('filters by layer', () => expect(searchTables(tables, '', 'gold').map((x) => x.name)).toEqual(['agent_leaderboard']));
});

describe('closure', () => {
  const tables = [t('bronze.a', [], ['silver.b']), t('silver.b', ['bronze.a'], ['gold.c']), t('gold.c', ['silver.b'], [])];
  const byKey = new Map(tables.map((x) => [x.key, x]));
  it('follows lineage in both directions, transitively', () => {
    expect(closure(byKey, 'gold.c', 'upstream').sort()).toEqual(['bronze.a', 'silver.b']);
    expect(closure(byKey, 'bronze.a', 'downstream').sort()).toEqual(['gold.c', 'silver.b']);
  });
  it('ignores edges to tables that do not exist', () => {
    const lone = new Map([['x.y', t('x.y', [], ['nowhere'])]]);
    expect(closure(lone, 'x.y', 'downstream')).toEqual([]);
  });
});

describe('graph layout', () => {
  const edges = [
    { from: 'a', to: 'b' },
    { from: 'a', to: 'c' },
    { from: 'b', to: 'd' },
    { from: 'c', to: 'd' },
  ];
  it('puts each node one column after its latest dependency', () => {
    const d = depths(['a', 'b', 'c', 'd'], edges);
    expect([...d.entries()]).toEqual(expect.arrayContaining([['a', 0], ['b', 1], ['c', 1], ['d', 2]]));
  });
  it('survives a cycle instead of looping forever', () => {
    expect(depths(['x', 'y'], [{ from: 'x', to: 'y' }, { from: 'y', to: 'x' }]).size).toBe(2);
  });
  const o = { nodeW: 100, nodeH: 20, gapX: 40, gapY: 10, pad: 8, rtl: false };
  it('lays columns out left to right, or right to left for Hebrew', () => {
    const nodes = [{ id: 'a', col: 0 }, { id: 'b', col: 1 }];
    const ltr = layoutGraph(nodes, [{ from: 'a', to: 'b' }], o);
    const rtl = layoutGraph(nodes, [{ from: 'a', to: 'b' }], { ...o, rtl: true });
    const x = (l: typeof ltr, id: string) => l.nodes.find((n) => n.id === id)?.x ?? NaN;
    expect(x(ltr, 'a')).toBeLessThan(x(ltr, 'b'));
    expect(x(rtl, 'a')).toBeGreaterThan(x(rtl, 'b'));
    expect(ltr.width).toBe(8 * 2 + 2 * 100 + 40);
  });
  it('draws an edge between the facing sides of two nodes', () => {
    const l = layoutGraph([{ id: 'a', col: 0 }, { id: 'b', col: 1 }], [{ from: 'a', to: 'b' }], o);
    expect(l.edges[0]?.d.startsWith('M108,')).toBe(true);
  });
  it('keeps every node inside the canvas', () => {
    const nodes = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, col: i % 2 }));
    const l = layoutGraph(nodes, edges, o);
    for (const n of l.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x + o.nodeW).toBeLessThanOrEqual(l.width);
      expect(n.y + o.nodeH).toBeLessThanOrEqual(l.height);
    }
  });
});

describe('formatting', () => {
  it('formats durations in Hebrew', () => {
    expect(formatDuration(5400)).toBe('90 דקות');
    expect(formatDuration(7200)).toBe('2 שעות');
    expect(formatDuration(null)).toBe('ללא הגבלה');
  });
  it('describes retries', () => {
    const task = { max_retries: 3, retry_interval_s: 600 } as Task;
    expect(retryText(task)).toBe('3 ניסיונות חוזרים, 10 דקות בין ניסיון לניסיון');
    expect(retryText({ max_retries: 0, retry_interval_s: 0 } as Task)).toBe('בלי ניסיונות חוזרים');
  });
});
