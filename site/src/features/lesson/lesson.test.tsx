import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ContentStore } from './content';
import { BI_FIRST_ORDER, PLANNED, ROLE_TRACKS } from './curriculum';
import { lessonSequence, mergeModules, neighbours, orderForTrack, weightFor } from './order';
import { progress } from './progress';
import { codeLines, isSolved } from './BugHunt';
import { Quiz, optionState, score } from './Quiz';
import { enhance, placeCard, splitSimpler } from './Prose';
import { VERSIONS, commission, monthDate, versionOn } from './widgets/scd2-time-machine';
import { addCorrection, addReplayOfOld, runSilver, START } from './widgets/watermark-replay';
import { checkPasses } from './widgets/dq-tolerance';
import type { ModuleData, QuizQuestion } from './types';

const mod = (id: string, order: number, lessons: string[]): ModuleData => ({
  id,
  order,
  stage: 'processing',
  coverage: 'full',
  title_he: id,
  title_en: id,
  summary: 's',
  lessons,
  roles: { analyst: 1, analytics_engineer: 1, engineer: 1, platform: 1, architect: 1, head: 1 },
  lesson_index: lessons.map((l, i) => ({ id: l, order: i + 1, title_he: l, title_en: l, minutes: 10, level: 1, status: 'ready' })),
});

describe('ContentStore', () => {
  const files: Record<string, unknown> = {
    '/content/manifest.json': { version: 1, commit: 'x', domains: [], areas: { path: { count: 2, files: [{ name: 'path-1.json', bytes: 1, hash: 'h1' }, { name: 'path-2.json', bytes: 1, hash: 'h2' }], lookup: { a: 'path-1.json', b: 'path-2.json' } } } },
    '/content/path-1.json?v=h1': { items: [{ id: 'a' }] },
    '/content/path-2.json?v=h2': { items: [{ id: 'b' }] },
  };
  it('fetches only the chunk that holds an id, and caches it', async () => {
    const fetcher = vi.fn(async (u: string) => files[u]);
    const s = new ContentStore(fetcher);
    expect(await s.one('path', 'b')).toEqual({ id: 'b' });
    expect(await s.one('path', 'b')).toEqual({ id: 'b' });
    expect(fetcher).toHaveBeenCalledTimes(2); // manifest + one chunk
  });
  it('returns null for an unknown id and [] for an unknown area', async () => {
    const s = new ContentStore(async (u) => files[u]);
    expect(await s.one('path', 'zzz')).toBeNull();
    expect(await s.all('nope')).toEqual([]);
    expect((await s.all<{ id: string }>('path')).map((i) => i.id)).toEqual(['a', 'b']);
  });
});

describe('path order', () => {
  it('shows planned modules as not built and built ones from content', () => {
    const m = mergeModules([mod('m05', 6, ['m05-l1'])]);
    expect(m.length).toBe(PLANNED.length);
    expect(m.find((x) => x.id === 'm05')?.built).toBe(true);
    expect(m.find((x) => x.id === 'm06')?.built).toBe(false);
  });
  it('keeps academy modules (order 100 to 119) out of the path map', () => {
    const m = mergeModules([mod('m05', 6, ['m05-l1']), mod('m20', 100, ['m20-l1']), mod('m30', 110, ['m30-l1'])]);
    expect(m.some((x) => x.id === 'm20' || x.id === 'm30')).toBe(false);
    expect(lessonSequence(m).some((l) => l.id === 'm20-l1' || l.id === 'm30-l1')).toBe(false);
  });
  it('shows path modules that come after the academies (order 120 and up)', () => {
    const m = mergeModules([mod('m05', 6, ['m05-l1']), mod('m40', 120, ['m40-l1']), mod('m45', 125, ['m45-l1'])]);
    expect(m.some((x) => x.id === 'm40')).toBe(true);
    expect(lessonSequence(m).map((l) => l.id)).toEqual(['m05-l1', 'm40-l1', 'm45-l1']);
  });
  it('lists lessons in lifecycle order and finds neighbours', () => {
    const seq = lessonSequence(mergeModules([mod('m06', 7, ['m06-l1']), mod('m05', 6, ['m05-l1', 'm05-l2'])]));
    expect(seq.map((l) => l.id)).toEqual(['m05-l1', 'm05-l2', 'm06-l1']);
    const n = neighbours(seq, 'm05-l2');
    expect(n.prev?.id).toBe('m05-l1');
    expect(n.next?.id).toBe('m06-l1');
    expect(neighbours(seq, 'm05-l1').prev).toBeNull();
  });
  it('puts serving and modelling first on the BI to Data Engineer track', () => {
    const ordered = orderForTrack(mergeModules([]), 'bi_de').map((m) => m.id);
    expect(ordered.slice(0, 4)).toEqual(BI_FIRST_ORDER.slice(0, 4));
    expect(ordered.indexOf('m13')).toBeLessThan(ordered.indexOf('m02'));
    expect(orderForTrack(mergeModules([]), 'engineer')[0]?.id).toBe('m-1');
  });
  it('has a weight for every module on every track', () => {
    for (const t of ROLE_TRACKS) expect(t.weights.length).toBe(PLANNED.length);
    expect(weightFor('engineer', 'm03')).toBe(3);
    expect(weightFor('engineer', 'm05', { engineer: 1 })).toBe(1);
  });
});

describe('progress store', () => {
  beforeEach(() => {
    localStorage.clear();
    progress.reset();
  });
  it('counts only the first answer and announces progress events', () => {
    const seen: string[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent).detail.type);
    window.addEventListener('atlas:progress', on);
    progress.answer('m05-l3', 'q1', 1, true);
    progress.answer('m05-l3', 'q1', 0, false);
    progress.complete('m05-l3');
    window.removeEventListener('atlas:progress', on);
    expect(progress.lesson('m05-l3').quiz).toEqual({ q1: 1 });
    expect(seen).toEqual(['quiz_answer', 'lesson_completed']);
    expect(JSON.parse(localStorage.getItem('atlas.lessons.v1')!).lessons['m05-l3'].completed).toBeTruthy();
  });
  it('remembers how far the learner got and never goes back', () => {
    progress.reach('x', 4);
    progress.reach('x', 2);
    expect(progress.lesson('x').reached).toBe(4);
  });
});

const Q: QuizQuestion[] = [
  { id: 'q1', q: 'שאלה', options: [{ text: 'תשובה ראשונה', correct: false, explain: 'e1' }, { text: 'תשובה שנייה', correct: true, explain: 'e2' }, { text: 'תשובה שלישית', correct: false, explain: 'e3' }] },
];

describe('quiz', () => {
  beforeEach(() => {
    localStorage.clear();
    progress.reset();
  });
  it('marks the chosen option and the right one', () => {
    expect(optionState(Q[0]!, undefined, 0)).toBe('idle');
    expect(optionState(Q[0]!, 0, 0)).toBe('wrong');
    expect(optionState(Q[0]!, 0, 1)).toBe('correct');
    expect(optionState(Q[0]!, 1, 1)).toBe('correct');
    expect(optionState(Q[0]!, 1, 0)).toBe('idle');
  });
  it('scores answers', () => {
    expect(score(Q, { q1: 1 })).toEqual({ right: 1, answered: 1, total: 1 });
    expect(score(Q, { q1: 0 })).toEqual({ right: 0, answered: 1, total: 1 });
    expect(score(Q, undefined).answered).toBe(0);
  });
  it('shows the explanation after a wrong choice and locks the question', () => {
    render(<Quiz lessonId="t" questions={Q} />);
    fireEvent.click(screen.getByText('תשובה ראשונה'));
    expect(screen.getByText('e1')).toBeTruthy();
    expect(screen.getByText('e2')).toBeTruthy();
    expect(screen.getByText('0 נכון מתוך 1')).toBeTruthy();
    expect((screen.getByText('תשובה שנייה').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('bug hunt', () => {
  it('needs exactly the culprit lines', () => {
    expect(isSolved([2], [2])).toBe(true);
    expect(isSolved([2, 3], [2])).toBe(false);
    expect(isSolved([], [2])).toBe(false);
    expect(isSolved([3, 2, 2], [2, 3])).toBe(true);
  });
  it('drops the trailing empty line of a block scalar', () => {
    expect(codeLines('a\nb\n')).toEqual(['a', 'b']);
    expect(codeLines('a')).toEqual(['a']);
  });
});

describe('prose helpers', () => {
  it('splits the simpler layer out of a section', () => {
    const html = '<p>one</p><p><strong>תסביר יותר פשוט.</strong> two</p><p>three</p>';
    const r = splitSimpler(html);
    expect(r.before).toBe('<p>one</p>');
    expect(r.simpler).toContain('two');
    expect(r.after).toBe('<p>three</p>');
    expect(splitSimpler('<p>x</p>').simpler).toBeNull();
  });
  it('keeps the term card inside the viewport', () => {
    const p = placeCard({ top: 100, bottom: 120, left: 10, right: 40 }, 360, 700, true);
    expect(p.start).toBeGreaterThanOrEqual(12);
    expect(p.start + p.width).toBeLessThanOrEqual(360 - 12);
    expect(p.width).toBe(300);
  });
  it('colours code, wraps tables and opens GitHub links in a new tab', () => {
    const root = document.createElement('div');
    root.innerHTML = '<pre><code class="language-python">def f():\n    return 1</code></pre><table><tr><td>x</td></tr></table><a href="https://github.com/x">g</a>';
    enhance(root);
    enhance(root); // idempotent
    expect(root.querySelectorAll('pre code span').length).toBeGreaterThan(0);
    expect(root.querySelector('pre code')?.textContent).toBe('def f():\n    return 1');
    expect(root.querySelectorAll('.table-wrap').length).toBe(1);
    expect(root.querySelector('a')?.getAttribute('target')).toBe('_blank');
  });
});

describe('widgets', () => {
  it('scd2: the version in force on a date, and the overpayment of the current-row join', () => {
    expect(versionOn('2024-06-15').tier).toBe('Silver');
    expect(versionOn('2026-06-30').tier).toBe('Gold');
    expect(versionOn('2026-07-01').tier).toBe('Platinum');
    expect(monthDate(0)).toBe('2024-01-15');
    expect(monthDate(35)).toBe('2026-12-15');
    expect(commission('2025-03-15', 'scd2').diff).toBe(0);
    expect(commission('2025-03-15', 'scd1').diff).toBe(400);
    expect(VERSIONS.filter((v) => v.current).length).toBe(1);
  });
  it('watermark: a re-run changes nothing, a correction updates, an old replay cannot roll back', () => {
    let s = runSilver(START);
    expect(s.lastRead).toBe(2);
    s = runSilver(s);
    expect(s.lastRead).toBe(0);
    s = runSilver(addCorrection(s));
    expect(s.silver['T-1']?.amount).toBe(175);
    const replay = addReplayOfOld(s);
    expect(replay.bronze.length).toBe(s.bronze.length); // the manifest refuses a file it has seen
    expect(replay.note).toContain('day1.csv');
    expect(runSilver(s, true).silver['T-1']?.amount).toBe(175); // full refresh: same answer from all of Bronze
  });
  it('dq tolerance: ratio OR floor', () => {
    expect(checkPasses(1, 40)).toBe(true); // 2.5% but under the floor of 3 rows
    expect(checkPasses(4, 40)).toBe(false); // 10% and over the floor
    expect(checkPasses(30, 2000)).toBe(true); // 1.5%
    expect(checkPasses(50, 2000)).toBe(false); // 2.5% and over the floor
  });
});
