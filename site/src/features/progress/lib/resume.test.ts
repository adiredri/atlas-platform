import { beforeEach, describe, expect, it } from 'vitest';
import { adoptRemoteDraft, problemState, readDrafts, resetPointer, touchLesson, touchProblem, getPointer } from './resume';

beforeEach(() => {
  localStorage.clear();
  resetPointer();
});

describe('arena drafts follow the learner across devices', () => {
  it('takes the code from the account when this browser has none', () => {
    expect(adoptRemoteDraft('sql-001', { code: 'select 1' }, '2026-12-15T10:00:00Z')).toBe(true);
    expect(readDrafts()['sql-001']).toBe('select 1');
  });
  it('keeps this browser code when it was edited after the account copy', () => {
    localStorage.setItem('atlas.arena.code.v1', JSON.stringify({ 'sql-001': 'mine' }));
    localStorage.setItem('atlas.resume.draftAt.v1', JSON.stringify({ 'sql-001': '2026-12-15T11:00:00Z' }));
    expect(adoptRemoteDraft('sql-001', { code: 'theirs' }, '2026-12-15T10:00:00Z')).toBe(false);
    expect(readDrafts()['sql-001']).toBe('mine');
  });
  it('takes the account code when it is newer than the local edit', () => {
    localStorage.setItem('atlas.arena.code.v1', JSON.stringify({ 'sql-001': 'old' }));
    localStorage.setItem('atlas.resume.draftAt.v1', JSON.stringify({ 'sql-001': '2026-12-15T09:00:00Z' }));
    expect(adoptRemoteDraft('sql-001', { code: 'new' }, '2026-12-15T10:00:00Z')).toBe(true);
    expect(readDrafts()['sql-001']).toBe('new');
  });
  it('removes the local draft when the account says the code is back to the starter', () => {
    localStorage.setItem('atlas.arena.code.v1', JSON.stringify({ 'sql-001': 'old' }));
    expect(adoptRemoteDraft('sql-001', { code: null }, '2026-12-15T10:00:00Z')).toBe(true);
    expect(readDrafts()['sql-001']).toBeUndefined();
  });
  it('sends null for a problem without a draft and caps long code', () => {
    expect(problemState('sql-002')).toEqual({ code: null });
    localStorage.setItem('atlas.arena.code.v1', JSON.stringify({ 'sql-002': 'x'.repeat(9000) }));
    expect(problemState('sql-002').code).toHaveLength(6000);
  });
});

describe('the pointer', () => {
  it('remembers the last lesson and problem and survives a reload of the module state', () => {
    touchLesson('m05-l3', '2026-12-15T10:00:00Z');
    touchProblem('sql-014', '2026-12-15T10:05:00Z');
    expect(getPointer()).toMatchObject({ lesson: 'm05-l3', problem: 'sql-014' });
    expect(JSON.parse(localStorage.getItem('atlas.resume.v1')!)).toMatchObject({ lesson: 'm05-l3', problem: 'sql-014' });
  });
});
