import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('lets the later class win', () => {
    expect(cn('px-4', 'px-2')).toBe('px-2');
    expect(cn('text-base', 'text-sm')).toBe('text-sm');
    expect(cn('h-ctl', 'h-touch')).toBe('h-touch');
  });
  it('keeps independent classes and drops falsy values', () => {
    const off = Math.random() > 2;
    expect(cn('p-2', off && 'x', undefined, 'rounded-md')).toBe('p-2 rounded-md');
  });
  it('does not merge a text colour with a text size', () => {
    expect(cn('text-sm', 'text-t2')).toBe('text-sm text-t2');
  });
});
