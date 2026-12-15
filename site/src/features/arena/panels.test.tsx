import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatClock, HintsPanel, SolutionPanel, useCountdown } from './panels';

describe('formatClock', () => {
  it('formats minutes and seconds', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(75.9)).toBe('01:15');
    expect(formatClock(-3)).toBe('00:00');
  });
});

describe('HintsPanel', () => {
  const hints = ['אחד', 'שניים', 'שלושה'];
  it('opens hints one at a time', () => {
    const onOpen = vi.fn();
    const { rerender } = render(<HintsPanel hints={hints} opened={0} onOpen={onOpen} locked={false} />);
    expect(screen.queryByText('אחד')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'הצג רמז ראשון' }));
    expect(onOpen).toHaveBeenCalledWith(1);
    rerender(<HintsPanel hints={hints} opened={1} onOpen={onOpen} locked={false} />);
    expect(screen.getByText('אחד')).toBeInTheDocument();
    expect(screen.queryByText('שניים')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'הצג רמז 2' }));
    expect(onOpen).toHaveBeenCalledWith(2);
  });

  it('says there is nothing more after the last hint', () => {
    render(<HintsPanel hints={hints} opened={3} onOpen={() => {}} locked={false} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/הרמז האחרון/)).toBeInTheDocument();
  });

  it('has no hints at all in interview mode', () => {
    render(<HintsPanel hints={hints} opened={0} onOpen={() => {}} locked />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/אין רמזים/)).toBeInTheDocument();
  });
});

describe('SolutionPanel', () => {
  const base = { solution: 'SELECT 1', explanation: 'כי כך', interviewerChecks: 'בדיקות', sparkNote: 'ב-Spark אותו דבר', onCopy: () => {} };

  it('hides the solution until the learner confirms', () => {
    const onReveal = vi.fn();
    render(<SolutionPanel {...base} revealed={false} solved={false} locked={false} onReveal={onReveal} />);
    expect(screen.queryByText('כי כך')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'הצג פתרון' }));
    expect(onReveal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'כן, הצג את הפתרון' }));
    expect(onReveal).toHaveBeenCalledOnce();
  });

  it('lets the learner back out of the confirmation', () => {
    render(<SolutionPanel {...base} revealed={false} solved={false} locked={false} onReveal={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'הצג פתרון' }));
    fireEvent.click(screen.getByRole('button', { name: 'עוד ניסיון' }));
    expect(screen.getByRole('button', { name: 'הצג פתרון' })).toBeInTheDocument();
  });

  it('shows everything once solved, with no confirmation', () => {
    render(<SolutionPanel {...base} revealed={false} solved locked={false} onReveal={() => {}} />);
    expect(screen.getByText('כי כך')).toBeInTheDocument();
    expect(screen.getByText('בדיקות')).toBeInTheDocument();
    expect(screen.getByText(/אותו דבר/)).toBeInTheDocument();
  });

  it('is locked in interview mode even when the learner has solved it before', () => {
    render(<SolutionPanel {...base} revealed solved locked onReveal={() => {}} />);
    expect(screen.queryByText('כי כך')).toBeNull();
  });

  it('copies the solution to the editor', () => {
    const onCopy = vi.fn();
    render(<SolutionPanel {...base} onCopy={onCopy} revealed solved={false} locked={false} onReveal={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /העתק לעורך/ }));
    expect(onCopy).toHaveBeenCalledWith('SELECT 1');
  });
});

describe('useCountdown', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('counts down from the start time and calls onExpire once at zero', () => {
    const onExpire = vi.fn();
    const start = Date.now();
    const { result } = renderHook(() => useCountdown(10, start, onExpire));
    expect(result.current).toBe(10);
    act(() => void vi.advanceTimersByTime(4000));
    expect(result.current).toBeCloseTo(6, 0);
    expect(onExpire).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(7000));
    expect(result.current).toBe(0);
    expect(onExpire).toHaveBeenCalledOnce();
  });

  it('stays at the full time while no interview is running', () => {
    const { result } = renderHook(() => useCountdown(600, null, () => {}));
    expect(result.current).toBe(600);
  });
});
