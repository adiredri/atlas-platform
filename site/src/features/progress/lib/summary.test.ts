import { describe, expect, it } from 'vitest';
import { effectiveStreak, isSummaryTime, lastWeeks, mondayOf, weekGoal } from './summary';

describe('weeks and streaks', () => {
  it('finds Monday', () => {
    expect(mondayOf(new Date(2026, 11, 15))).toBe('2026-12-14'); // Tuesday
    expect(mondayOf(new Date(2026, 11, 14))).toBe('2026-12-14'); // Monday
    expect(mondayOf(new Date(2026, 11, 20))).toBe('2026-12-14'); // Sunday belongs to the week that started on Monday
  });
  it('drops the streak after a missed day', () => {
    const now = new Date(2026, 11, 15, 12);
    expect(effectiveStreak(5, '2026-12-15', now)).toBe(5);
    expect(effectiveStreak(5, '2026-12-14', now)).toBe(5);
    expect(effectiveStreak(5, '2026-12-13', now)).toBe(0);
    expect(effectiveStreak(0, '2026-12-15', now)).toBe(0);
    expect(effectiveStreak(3, null, now)).toBe(0);
  });
  it('measures the week against the goal', () => {
    const w = [{ week_start: '2026-12-14', minutes: 45, lessons: 2, problems: 1, points: 30 }];
    expect(weekGoal(w, 90, new Date(2026, 11, 16))).toMatchObject({ minutes: 45, ratio: 0.5, minutesLeft: 45 });
    expect(weekGoal([], 90, new Date(2026, 11, 16))).toMatchObject({ minutes: 0, ratio: 0, minutesLeft: 90 });
    expect(weekGoal(w, 0, new Date(2026, 11, 16)).ratio).toBe(0);
  });
  it('fills quiet weeks with zeros', () => {
    const ws = lastWeeks([{ week_start: '2026-12-14', minutes: 10, lessons: 1, problems: 0, points: 10 }], new Date(2026, 11, 16), 3);
    expect(ws.map((w) => [w.week_start, w.minutes])).toEqual([['2026-11-30', 0], ['2026-12-07', 0], ['2026-12-14', 10]]);
  });
  it('shows the weekly card from Saturday evening to Sunday', () => {
    expect(isSummaryTime(new Date(2026, 11, 19, 19))).toBe(true); // Saturday 19:00
    expect(isSummaryTime(new Date(2026, 11, 19, 12))).toBe(false);
    expect(isSummaryTime(new Date(2026, 11, 20, 9))).toBe(true); // Sunday
    expect(isSummaryTime(new Date(2026, 11, 21, 9))).toBe(false);
  });
});
