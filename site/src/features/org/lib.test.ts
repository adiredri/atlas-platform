import { describe, expect, it } from 'vitest';
import { chainUp, childMap, defaultExpanded, expandToShow, filterPeople, initials, visibleOrder } from './lib';
import type { Person } from './types';

const p = (id: string, reports_to: string | null, role = id, order = 0): Person => ({ id, slug: id, kind: 'person', name_he: id, role, reports_to, bio_he: '', order });
const people = [p('ceo', null, 'ceo', 0), p('cfo', 'ceo', 'cfo', 1), p('cto', 'ceo', 'cto', 2), p('fpa', 'cfo', 'fpa', 3), p('dev', 'cto', 'dev', 4)];
const byId = new Map(people.map((x) => [x.id, x]));
const div = (r: string) => (r === 'cfo' || r === 'fpa' ? 'finance' : 'exec');

describe('org tree', () => {
  it('walks up to the top', () => {
    expect(chainUp(byId, 'fpa').map((x) => x.id)).toEqual(['fpa', 'cfo', 'ceo']);
  });
  it('lists only open branches, in screen order', () => {
    const kids = childMap(people);
    expect(visibleOrder(kids, new Set(['ceo']), null)).toEqual(['ceo', 'cfo', 'cto']);
    expect(visibleOrder(kids, new Set(['ceo', 'cfo']), null)).toEqual(['ceo', 'cfo', 'fpa', 'cto']);
  });
  it('opens the top level by default', () => {
    expect([...defaultExpanded(childMap(people))]).toEqual(['ceo']);
  });
  it('a division filter keeps the bosses of the matches', () => {
    const r = filterPeople(people, byId, div, (x) => x, new Set(['finance']), '');
    expect([...(r?.match ?? [])].sort()).toEqual(['cfo', 'fpa']);
    expect([...(r?.show ?? [])].sort()).toEqual(['ceo', 'cfo', 'fpa']);
    expect([...expandToShow(byId, r!.match)].sort()).toEqual(['ceo', 'cfo']);
  });
  it('no filter means no filtering, and a text query matches names and role titles', () => {
    expect(filterPeople(people, byId, div, (x) => x, new Set(), '')).toBeNull();
    expect([...(filterPeople(people, byId, div, (x) => `title ${x}`, new Set(), 'TITLE dev')?.match ?? [])]).toEqual(['dev']);
  });
});

describe('initials', () => {
  it('takes two letters, from Hebrew or Latin names', () => {
    expect(initials('נועה שפירא')).toBe('נש');
    expect(initials('ליאת בן־דוד')).toBe('לב');
    expect(initials('Dana Cohen')).toBe('DC');
    expect(initials('אדיר')).toBe('א');
  });
});

describe('levelForScore', () => {
  it('maps the score bands of the level check', async () => {
    const { levelForScore } = await import('./lib');
    expect([0, 5, 6, 8, 9, 10].map(levelForScore)).toEqual(['simple', 'simple', 'normal', 'normal', 'advanced', 'advanced']);
  });
});
