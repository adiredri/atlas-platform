import { describe, expect, it } from 'vitest';
import { pickContinue } from './ContinueCard';
import type { ProgressState } from '@/features/lesson/progress';

const seq = [
  { id: 'm01-l1', title_he: 'א', module: 'm01' },
  { id: 'm01-l2', title_he: 'ב', module: 'm01' },
  { id: 'm02-l1', title_he: 'ג', module: 'm02' },
];
const state = (lessons: ProgressState['lessons']): ProgressState => ({ v: 1, beginner: false, lessons });
const titles = (id: string) => (id === 'm01' ? 'יסודות' : 'מקורות');

describe('pickContinue', () => {
  it('a new learner starts at the first open lesson', () => {
    expect(pickContinue(null, state({}), seq, 'm01-l1', titles)).toMatchObject({ lessonId: 'm01-l1', kind: 'start', percent: 0 });
  });
  it('resumes the lesson touched last when it is not finished, even if the path points elsewhere', () => {
    const t = pickContinue('m02-l1', state({ 'm02-l1': { reached: 4 }, 'm01-l1': { reached: 10, completed: 'x' } }), seq, 'm01-l2', titles)!;
    expect(t).toMatchObject({ lessonId: 'm02-l1', kind: 'resume', reached: 4, percent: 40, moduleTitle: 'מקורות' });
  });
  it('moves to the next lesson of the track when the last one is finished', () => {
    const t = pickContinue('m01-l1', state({ 'm01-l1': { reached: 10, completed: 'x' } }), seq, 'm01-l2', titles)!;
    expect(t).toMatchObject({ lessonId: 'm01-l2', kind: 'next' });
  });
  it('calls a started next lesson "resume"', () => {
    expect(pickContinue(null, state({ 'm01-l1': { reached: 2 } }), seq, 'm01-l1', titles)).toMatchObject({ kind: 'resume', reached: 2 });
  });
  it('ignores a pointer to a lesson that no longer exists and returns null when everything is done', () => {
    expect(pickContinue('gone', state({}), seq, 'm01-l1', titles)?.lessonId).toBe('m01-l1');
    expect(pickContinue(null, state({}), seq, null, titles)).toBeNull();
  });
});
