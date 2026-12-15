import type { Domain } from '@/ui';
import { matchScore } from '@/ui';
import type { CodeRef, HubData, Job, Layer, TableCard, Task } from './types';

export const GITHUB = 'https://github.com/adiredri/insurance-agent-commissions';

/** A link into the repo. Line numbers are those of the generated catalog; the branch moves, so they can drift by a few lines. */
export function codeUrl(ref: Pick<CodeRef, 'path'> & { line?: number }): string {
  return `${GITHUB}/blob/main/${ref.path}${ref.line && ref.line > 1 ? `#L${ref.line}` : ''}`;
}

export function codeLabel(ref: CodeRef): string {
  const file = ref.path.split('/').slice(-1)[0] ?? ref.path;
  return ref.symbol === '@file' ? file : `${file}#${ref.symbol}`;
}

export const LAYERS: Array<{ id: Layer; label: string; blurb: string; domain: Domain }> = [
  { id: 'bronze', label: 'Bronze', blurb: 'גולמי, מחרוזות, בדיוק כמו שהגיע', domain: 'ingestion' },
  { id: 'silver', label: 'Silver', blurb: 'מוקלד, נקי ועם בדיקות איכות', domain: 'storage' },
  { id: 'gold', label: 'Gold', blurb: 'מארטים עסקיים', domain: 'processing' },
  { id: 'serving', label: 'Serving', blurb: 'תצוגות מוגנות לאנליסטים', domain: 'serving' },
];
export const LAYER_BY_ID = new Map(LAYERS.map((l) => [l.id, l]));
export const LAYER_RANK: Record<Layer, number> = { bronze: 0, silver: 1, gold: 2, serving: 3 };

export const tableHref = (id: string) => `/hub/table/${id}`;

export function tableIndex(data: HubData): { byId: Map<string, TableCard>; byKey: Map<string, TableCard> } {
  return { byId: new Map(data.tables.map((t) => [t.id, t])), byKey: new Map(data.tables.map((t) => [t.key, t])) };
}

/** Free-text search over the catalog: name, summary, grain and column names. The best matches come first. */
export function searchTables(tables: TableCard[], query: string, layer: Layer | 'all' = 'all'): TableCard[] {
  const scoped = layer === 'all' ? tables : tables.filter((t) => t.layer === layer);
  if (!query.trim()) return scoped;
  return scoped
    .map((t) => ({ t, s: matchScore(query, t.name, t.summary, t.grain, ...t.columns.map((c) => c.name)) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.t);
}

/** Every table reachable from `key` along `dir` (transitively), not including `key` itself. */
export function closure(byKey: Map<string, TableCard>, key: string, dir: 'upstream' | 'downstream'): string[] {
  const seen = new Set<string>();
  const stack = [key];
  while (stack.length) {
    const cur = stack.pop() as string;
    for (const next of byKey.get(cur)?.lineage[dir] ?? []) {
      if (!seen.has(next) && byKey.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return [...seen];
}

export function formatDuration(s: number | null | undefined): string {
  if (!s) return 'ללא הגבלה';
  if (s % 3600 === 0) return `${s / 3600} שעות`;
  if (s % 60 === 0) return `${s / 60} דקות`;
  return `${s} שניות`;
}

export function retryText(t: Task): string {
  if (!t.max_retries) return 'בלי ניסיונות חוזרים';
  const gap = t.retry_interval_s ? `, ${Math.round(t.retry_interval_s / 60)} דקות בין ניסיון לניסיון` : '';
  return `${t.max_retries} ניסיונות חוזרים${gap}`;
}

export const KIND_LABEL: Record<Task['kind'], string> = {
  python: 'קוד Python',
  condition: 'תנאי (if/else)',
  run_job: 'הפעלת job',
  for_each: 'לולאת for_each',
  other: 'אחר',
};

export const RUN_IF_LABEL: Record<string, string> = {
  ALL_SUCCESS: 'רץ כשכל התלויות הצליחו',
  NONE_FAILED: 'רץ כשאף תלות לא נכשלה, גם אם אחת דולגה',
  ALL_DONE: 'רץ תמיד, גם כשתלות נכשלה',
};

export function jobById(data: HubData, id: string): Job | undefined {
  return data.jobs.find((j) => j.id === id);
}

/* ───────────────────────── graph layout ───────────────────────── */

export interface GNode {
  id: string;
  /** the column the node belongs to (0 = first) */
  col: number;
}
export interface GEdge {
  from: string;
  to: string;
  label?: string;
}
export interface Placed extends GNode {
  x: number;
  y: number;
}
export interface Layout {
  nodes: Placed[];
  edges: Array<GEdge & { d: string }>;
  width: number;
  height: number;
}

export interface LayoutOptions {
  nodeW: number;
  nodeH: number;
  gapX: number;
  gapY: number;
  pad: number;
  /** Hebrew pages read from the right: column 0 is drawn at the right edge */
  rtl: boolean;
}

/** Column of every node of a DAG = the length of its longest path from a root. */
export function depths(ids: string[], edges: GEdge[]): Map<string, number> {
  const incoming = new Map<string, string[]>(ids.map((i) => [i, []]));
  for (const e of edges) if (incoming.has(e.to) && incoming.has(e.from)) incoming.get(e.to)?.push(e.from);
  const memo = new Map<string, number>();
  const visit = (id: string, stack: Set<string>): number => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    if (stack.has(id)) return 0; // a cycle cannot happen in a job DAG; do not loop if one is ever written
    stack.add(id);
    const d = Math.max(-1, ...(incoming.get(id) ?? []).map((p) => visit(p, stack))) + 1;
    stack.delete(id);
    memo.set(id, d);
    return d;
  };
  for (const id of ids) visit(id, new Set());
  return memo;
}

/**
 * Places nodes in columns and orders each column by the average row of its neighbours
 * (two sweeps), which keeps most edges from crossing without a layout library.
 */
export function layoutGraph(nodes: GNode[], edges: GEdge[], o: LayoutOptions): Layout {
  const cols = Math.max(0, ...nodes.map((n) => n.col)) + 1;
  const byCol: GNode[][] = Array.from({ length: cols }, () => []);
  for (const n of nodes) byCol[n.col]?.push(n);
  const row = new Map<string, number>();
  byCol.forEach((c) => c.forEach((n, i) => row.set(n.id, i)));
  const neighbours = (id: string) => edges.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : []));
  const sweep = (order: number[]) => {
    for (const ci of order) {
      const col = byCol[ci];
      if (!col) continue;
      const score = (n: GNode) => {
        const rows = neighbours(n.id).map((m) => row.get(m)).filter((r): r is number => r !== undefined);
        return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : (row.get(n.id) ?? 0);
      };
      col.sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id));
      col.forEach((n, i) => row.set(n.id, i));
    }
  };
  const forward = byCol.map((_, i) => i);
  sweep(forward);
  sweep([...forward].reverse());
  sweep(forward);

  const maxRows = Math.max(1, ...byCol.map((c) => c.length));
  const width = o.pad * 2 + cols * o.nodeW + (cols - 1) * o.gapX;
  const height = o.pad * 2 + maxRows * o.nodeH + (maxRows - 1) * o.gapY;
  const placed = new Map<string, Placed>();
  byCol.forEach((c, ci) => {
    const colH = c.length * o.nodeH + (c.length - 1) * o.gapY;
    const top = o.pad + (height - o.pad * 2 - colH) / 2;
    c.forEach((n, i) => {
      const lx = o.pad + ci * (o.nodeW + o.gapX);
      placed.set(n.id, { ...n, x: o.rtl ? width - lx - o.nodeW : lx, y: top + i * (o.nodeH + o.gapY) });
    });
  });
  const out = edges.flatMap((e) => {
    const a = placed.get(e.from);
    const b = placed.get(e.to);
    if (!a || !b) return [];
    // leave from the side that faces the target, enter on the side that faces the source
    const toward = Math.sign(b.x - a.x) || (o.rtl ? -1 : 1);
    const x1 = toward > 0 ? a.x + o.nodeW : a.x;
    const x2 = toward > 0 ? b.x : b.x + o.nodeW;
    const y1 = a.y + o.nodeH / 2;
    const y2 = b.y + o.nodeH / 2;
    const dx = Math.max(24, Math.abs(x2 - x1) / 2);
    return [{ ...e, d: `M${x1},${y1} C${x1 + toward * dx},${y1} ${x2 - toward * dx},${y2} ${x2},${y2}` }];
  });
  return { nodes: [...placed.values()], edges: out, width, height };
}
