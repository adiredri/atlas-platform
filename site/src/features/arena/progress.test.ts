import { beforeEach, describe, expect, it } from 'vitest';
import { getRecord, loadDraft, recordAttempt, recordHint, recordInterview, resetProgressForTests, saveDraft } from './progress';
import { queue } from '@/platform/progress/store';

const meta = { difficulty: 'medium' as const, topic: 'window-function' };

describe('arena progress', () => {
  beforeEach(() => {
    localStorage.clear();
    resetProgressForTests();
  });

  it('counts attempts, remembers the first pass and the best time', () => {
    recordAttempt('sql-001', meta, false, 9000, false);
    recordAttempt('sql-001', meta, true, 7000, false);
    recordAttempt('sql-001', meta, true, 5000, true);
    const r = getRecord('sql-001');
    expect(r).toMatchObject({ attempts: 3, passed: true, assisted: false, bestMs: 5000 });
    expect(r?.passedAt).toBeTruthy();
  });

  it('flags a pass that came after looking at the solution', () => {
    recordAttempt('sql-002', meta, true, 1000, true);
    expect(getRecord('sql-002')?.assisted).toBe(true);
  });

  it('keeps the highest hint number and reports each new hint once', () => {
    const before = queue.size();
    recordHint('sql-003', meta, 1);
    recordHint('sql-003', meta, 2);
    recordHint('sql-003', meta, 2);
    expect(getRecord('sql-003')?.hints).toBe(2);
    expect(queue.size() - before).toBe(2);
  });

  it('feeds the shared progress queue with the contract of backend/SCHEMA.md', () => {
    const before = queue.size();
    recordAttempt('sql-004', meta, true, 1234.6, false);
    const last = queue.all().at(-1);
    expect(queue.size()).toBe(before + 1);
    expect(last).toMatchObject({
      kind: 'problem_attempt',
      ref_id: 'sql-004',
      payload: { passed: true, ms: 1235, difficulty: 'medium', lang: 'sql', skill: 'sql', term: 'window-function' },
    });
  });

  it('records interview results', () => {
    recordInterview('sql-005', true, 4000);
    expect(getRecord('sql-005')?.interview).toMatchObject({ passed: true, ms: 4000 });
  });

  it('stores drafts and drops them when they equal the starter', () => {
    saveDraft('sql-006', 'SELECT 2', 'SELECT 1');
    expect(loadDraft('sql-006')).toBe('SELECT 2');
    saveDraft('sql-006', 'SELECT 1', 'SELECT 1');
    expect(loadDraft('sql-006')).toBeNull();
  });
});
