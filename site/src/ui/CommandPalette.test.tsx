import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CommandPalette } from './CommandPalette';
import type { SearchProvider } from './search';

/** a provider that answers a typed query only after a delay, like one that has to fetch an index first */
function slowProvider(delayMs: number): SearchProvider {
  return {
    id: 'slow',
    group: 'בדיקה',
    search: (q) =>
      new Promise((resolve) =>
        setTimeout(() => resolve(q ? [{ id: `r-${q}`, title: `תוצאה ${q}`, to: `/${q}` }] : [{ id: 'home', title: 'בית', to: '/' }]), delayMs),
      ),
  };
}

describe('CommandPalette', () => {
  it('Enter pressed right after typing opens the result of that query, not the one still shown', async () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    render(<CommandPalette open onOpenChange={() => {}} providers={[slowProvider(30)]} onSelect={onSelect} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40); // the empty-query results are in
    });
    const box = screen.getByRole('combobox');
    fireEvent.change(box, { target: { value: 'python' } });
    fireEvent.keyDown(box, { key: 'Enter' }); // the results for "python" have not arrived yet
    expect(onSelect).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40);
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]![0]).toMatchObject({ to: '/python' });
    vi.useRealTimers();
  });

  it('Enter with settled results opens the selected one at once', async () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    render(<CommandPalette open onOpenChange={() => {}} providers={[slowProvider(10)]} onSelect={onSelect} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20);
    });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ to: '/' }));
    vi.useRealTimers();
  });
});
